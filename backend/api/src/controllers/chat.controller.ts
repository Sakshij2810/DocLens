// backend/api/src/controllers/chat.controller.ts	-> Handles user questions, document retrieval and answer generation workflows.

import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool } from "../config/db.js";
import { embedQuery } from "../services/query-embeddings.js";
import {
  generateGroundedAnswer,
  type ConversationTurn,
} from "../services/gemini-chat.js";

const bodySchema = z.object({
  question: z.string().trim().min(3).max(4000),
  conversationId: z.string().uuid().optional(),
});

const configuredThreshold = Number(process.env.RAG_MIN_SIMILARITY ?? "0.35");

const MIN_SIMILARITY =
  Number.isFinite(configuredThreshold) &&
  configuredThreshold >= 0 &&
  configuredThreshold <= 1
    ? configuredThreshold
    : 0.35;

const MAX_EVIDENCE_CHUNKS = 8;

export async function askQuestion(request: Request, response: Response) {
  const userId = request.userId;

  if (!userId) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const parsed = bodySchema.safeParse(request.body);

  if (!parsed.success) {
    return response.status(400).json({
      error: "Enter a question between 3 and 4000 characters.",
    });
  }

  const { question } = parsed.data;
  const conversationId = parsed.data.conversationId ?? randomUUID();
  const client = await pool.connect();
  let userMessageId: string | null = null;

  try {
    // Create or validate the conversation and persist the user message.
    await client.query("BEGIN");

    let conversationHistory: ConversationTurn[] = [];

    if (parsed.data.conversationId) {
      const existing = await client.query(
        `SELECT id
         FROM conversations
         WHERE id = $1 AND user_id = $2
         FOR UPDATE`,
        [conversationId, userId],
      );

      if (!existing.rows[0]) {
        await client.query("ROLLBACK");
        return response.status(404).json({
          error: "Conversation not found.",
        });
      }

      const historyResult = await client.query<ConversationTurn>(
        `SELECT role, content
         FROM messages
         WHERE conversation_id = $1
           AND user_id = $2
           AND status IN ('complete', 'abstained')
         ORDER BY created_at DESC
         LIMIT 6`,
        [conversationId, userId],
      );

      conversationHistory = historyResult.rows.reverse().map((turn) => ({
        role: turn.role,
        content: turn.content.slice(0, 1800),
      }));
    } else {
      await client.query(
        `INSERT INTO conversations (id, user_id, title)
         VALUES ($1, $2, $3)`,
        [conversationId, userId, question.slice(0, 80)],
      );
    }

    const userMessage = await client.query<{ id: string }>(
      `INSERT INTO messages (conversation_id, user_id, role, content, status)
       VALUES ($1, $2, 'user', $3, 'pending')
       RETURNING id`,
      [conversationId, userId, question],
    );

    if (!userMessage.rows[0]) {
      throw new Error("USER_MESSAGE_PERSISTENCE_FAILED");
    }
    userMessageId = userMessage.rows[0].id;

    await client.query("COMMIT");

    // History helps resolve references such as "that clause".
    // It is a retrieval hint only; it is never used as answer evidence.
    const retrievalQuery = [
      ...conversationHistory.map((turn) => `${turn.role}: ${turn.content}`),
      `user: ${question}`,
    ]
      .join("\n")
      .slice(-8000);

    // Generate the query vector and retrieve only the user's active versions.
    const queryVector = await embedQuery(retrievalQuery);

    const retrieved = await client.query<{
      id: string;
      document_id: string;
      filename: string;
      page_start: number;
      page_end: number;
      content: string;
      similarity: number;
    }>(
      `SELECT
         chunk.id,
         document.id AS document_id,
         document.filename,
         chunk.page_start,
         chunk.page_end,
         chunk.content,
         1 - (chunk.embedding <=> $2::vector) AS similarity
       FROM document_chunks AS chunk
       JOIN document_versions AS version
         ON version.id = chunk.document_version_id
        AND version.user_id = chunk.user_id
       JOIN documents AS document
         ON document.id = version.document_id
        AND document.user_id = version.user_id
        AND document.active_version_id = version.id
       WHERE chunk.user_id = $1
         AND chunk.embedding IS NOT NULL
         AND document.deleted_at IS NULL
         AND document.status = 'ready'
         AND version.status = 'ready'
         AND 1 - (chunk.embedding <=> $2::vector) >= $3
       ORDER BY chunk.embedding <=> $2::vector
       LIMIT $4`,
      [
        userId,
        `[${queryVector.join(",")}]`,
        MIN_SIMILARITY,
        MAX_EVIDENCE_CHUNKS,
      ],
    );

    const evidence = retrieved.rows.map((row) => ({
      chunkId: row.id,
      filename: row.filename,
      pageStart: row.page_start,
      pageEnd: row.page_end,
      content: row.content,
    }));

    const grounded = evidence.length
      ? await generateGroundedAnswer(question, evidence, conversationHistory)
      : {
          answer:
            "I couldn't find sufficiently relevant indexed document passages to answer this question. Try rephrasing it or uploading a relevant document.",
          abstained: true,
          evidenceChunkIds: [],
        };

    const selectedSources = grounded.abstained
      ? []
      : retrieved.rows.filter((row) =>
          grounded.evidenceChunkIds.includes(row.id),
        );

    const sourceByChunkId = new Map(retrieved.rows.map((row) => [row.id, row]));

    // Persist the answer and its citations atomically.
    await client.query("BEGIN");

    // Hold shared locks on source documents until citations are committed.
    // Concurrent version swaps and deletions must wait for this transaction.
    if (selectedSources.length > 0) {
      const documentIds = [
        ...new Set(selectedSources.map((source) => source.document_id)),
      ].sort();

      await client.query(
        `SELECT id
         FROM documents
         WHERE id = ANY($1::uuid[]) AND user_id = $2
         ORDER BY id
         FOR SHARE`,
        [documentIds, userId],
      );
    }

    const assistant = await client.query<{ id: string }>(
      `INSERT INTO messages
         (conversation_id, user_id, role, content, status)
       VALUES ($1, $2, 'assistant', $3, $4)
       RETURNING id`,
      [
        conversationId,
        userId,
        grounded.answer,
        grounded.abstained ? "abstained" : "complete",
      ],
    );

    if (!assistant.rows[0]) {
      throw new Error("ASSISTANT_MESSAGE_PERSISTENCE_FAILED");
    }

    const citations: Array<{
      documentId: string;
      filename: string;
      pageStart: number;
      pageEnd: number;
      quote: string;
      similarity: number;
    }> = [];

    for (const source of selectedSources) {
      // INSERT ... SELECT revalidates ownership, version activation,
      // readiness and deletion state at the time the citation is saved.
      const inserted = await client.query<{
        chunk_id: string;
        document_id: string;
        filename: string;
        page_start: number;
        page_end: number;
        quote: string;
      }>(
        `WITH inserted AS (
           INSERT INTO citations (
             message_id,
             user_id,
             document_version_id,
             chunk_id,
             quote,
             page_start,
             page_end
           )
           SELECT
             $1,
             $2,
             chunk.document_version_id,
             chunk.id,
             LEFT(chunk.content, 1200),
             chunk.page_start,
             chunk.page_end
           FROM document_chunks AS chunk
           JOIN document_versions AS version
             ON version.id = chunk.document_version_id
            AND version.user_id = chunk.user_id
           JOIN documents AS document
             ON document.id = version.document_id
            AND document.user_id = version.user_id
            AND document.active_version_id = version.id
           WHERE chunk.id = $3
             AND chunk.user_id = $2
             AND document.deleted_at IS NULL
             AND document.status = 'ready'
             AND version.status = 'ready'
           RETURNING
             chunk_id,
             document_version_id,
             quote,
             page_start,
             page_end
         )
         SELECT
           inserted.chunk_id,
           document.id AS document_id,
           document.filename,
           inserted.page_start,
           inserted.page_end,
           inserted.quote
         FROM inserted
         JOIN document_versions AS version
           ON version.id = inserted.document_version_id
          AND version.user_id = $2
         JOIN documents AS document
           ON document.id = version.document_id
          AND document.user_id = $2`,
        [assistant.rows[0].id, userId, source.id],
      );

      for (const citation of inserted.rows) {
        const original = sourceByChunkId.get(citation.chunk_id);

        if (!original) {
          throw new Error("CITATION_SOURCE_VALIDATION_FAILED");
        }

        citations.push({
          documentId: citation.document_id,
          filename: citation.filename,
          pageStart: citation.page_start,
          pageEnd: citation.page_end,
          quote: citation.quote,
          similarity: Number(original.similarity),
        });
      }
    }

    // Never return a completed answer without a persisted source.
    let finalAnswer = grounded.answer;
    let finalAbstained = grounded.abstained;

    if (!finalAbstained && citations.length === 0) {
      finalAbstained = true;
      finalAnswer =
        "I couldn't verify this answer against the currently active document sources. Please try again.";

      await client.query(
        `UPDATE messages
         SET content = $1, status = 'abstained'
         WHERE id = $2 AND user_id = $3`,
        [finalAnswer, assistant.rows[0].id, userId],
      );
    }

    await client.query(
      `UPDATE messages
       SET status = 'complete'
       WHERE id = $1 AND user_id = $2 AND role = 'user'`,
      [userMessageId, userId],
    );

    await client.query(
      `UPDATE conversations
       SET updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [conversationId, userId],
    );

    await client.query("COMMIT");

    return response.status(200).json({
      conversationId,
      userMessageId,
      message: {
        id: assistant.rows[0].id,
        role: "assistant",
        content: finalAnswer,
        status: finalAbstained ? "abstained" : "complete",
        citations,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);

    if (userMessageId) {
      await pool
        .query(
          `UPDATE messages
         SET status = 'failed'
         WHERE id = $1
           AND user_id = $2
           AND role = 'user'
           AND status = 'pending'`,
          [userMessageId, userId],
        )
        .catch((statusError) => {
          console.error("Could not mark failed chat message:", statusError);
        });
    }

    console.error("Chat request failed:", error);

    return response.status(500).json({
      error: "Your question could not be answered. Please try again.",
    });
  } finally {
    client.release();
  }
}

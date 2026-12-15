// backend/api/src/controllers/conversations.controller.ts -> 	Handles conversation-related operations, such as retrieving or managing chat history.

import type { Request, Response } from "express";
import { pool } from "../config/db.js";

export async function listConversations(request: Request, response: Response) {
  const userId = request.userId;
  if (!userId)
    return response.status(401).json({ error: "Authentication required." });

  const result = await pool.query(
    `SELECT conversation.id, conversation.title, conversation.created_at,
            conversation.updated_at,
            (SELECT message.content FROM messages AS message
             WHERE message.conversation_id = conversation.id
               AND message.user_id = conversation.user_id
             ORDER BY message.created_at DESC LIMIT 1) AS last_message
     FROM conversations AS conversation
     WHERE conversation.user_id = $1
     ORDER BY conversation.updated_at DESC
     LIMIT 100`,
    [userId],
  );

  return response.json({ conversations: result.rows });
}

export async function getConversation(request: Request, response: Response) {
  const userId = request.userId;
  if (!userId)
    return response.status(401).json({ error: "Authentication required." });

  const conversation = await pool.query(
    `SELECT id, title, created_at, updated_at
     FROM conversations WHERE id = $1 AND user_id = $2`,
    [request.params.id, userId],
  );

  if (!conversation.rows[0]) {
    return response.status(404).json({ error: "Conversation not found." });
  }

  const messages = await pool.query(
    `SELECT message.id, message.role, message.content, message.status,
            message.created_at,
            COALESCE(
              json_agg(
                json_build_object(
                  'documentId', document.id,
                  'filename', document.filename,
                  'pageStart', citation.page_start,
                  'pageEnd', citation.page_end,
                  'quote', citation.quote
                ) ORDER BY citation.created_at
              ) FILTER (WHERE citation.id IS NOT NULL AND document.id IS NOT NULL),
              '[]'::json
            ) AS citations
     FROM messages AS message
     LEFT JOIN citations AS citation
       ON citation.message_id = message.id AND citation.user_id = message.user_id
     LEFT JOIN document_versions AS version
       ON version.id = citation.document_version_id
      AND version.user_id = citation.user_id
      AND version.status = 'ready'
     LEFT JOIN documents AS document
       ON document.id = version.document_id
      AND document.user_id = version.user_id
      AND document.active_version_id = version.id
      AND document.deleted_at IS NULL
      AND document.status = 'ready'
     WHERE message.conversation_id = $1 AND message.user_id = $2
     GROUP BY message.id
     ORDER BY message.created_at`,
    [request.params.id, userId],
  );

  return response.json({
    conversation: conversation.rows[0],
    messages: messages.rows,
  });
}

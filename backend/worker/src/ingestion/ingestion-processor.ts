import { readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Job } from "bullmq";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { extractPdf } from "./pdf-extractor.js";
import { chunkPdf } from "./chunker.js";
import type { IngestionJobData } from "../queue/document-ingestion.queue.js";
import type { GeminiEmbeddings } from "../embeddings/gemini-embeddings.js";

const config = z.object({
  DOCUMENT_STORAGE_PATH: z.string().default("data/uploads"),
}).parse(process.env);

interface IngestionRecord {
  job_id: string;
  user_id: string;
  document_id: string;
  document_version_id: string;
  version_number: number;
  storage_key: string;
  worker_token: string;
}

interface ProcessingDependencies {
  pool: Pool;
  embeddings: GeminiEmbeddings;
}

async function markProcessing(
  pool: Pool,
  ingestionJobId: string,
): Promise<IngestionRecord | null> {
  const workerToken = randomUUID();

  const result = await pool.query<IngestionRecord>(
    `UPDATE ingestion_jobs AS job
     SET status = 'processing',
         attempts = attempts + 1,
         locked_at = NOW(),
         locked_by = $2,
         updated_at = NOW()
     FROM document_versions AS version
     JOIN documents AS document
       ON document.id = version.document_id
      AND document.user_id = version.user_id
     WHERE job.id = $1
       AND job.document_version_id = version.id
       AND job.user_id = version.user_id
       AND (
         job.status = 'queued'
         OR (
           job.status = 'processing'
           AND job.locked_at < NOW() - INTERVAL '2 minutes'
         )
       )
       AND document.deleted_at IS NULL
     RETURNING job.id AS job_id,
       job.user_id,
       document.id AS document_id,
       version.id AS document_version_id,
       version.version_number,
       version.storage_key,
       job.locked_by AS worker_token`,
    [ingestionJobId, workerToken],
  );

  if (!result.rows[0]) return null;

  await pool.query(
    `UPDATE document_versions
     SET status = 'processing', error_code = NULL, updated_at = NOW()
     WHERE id = $1 AND user_id = $2 AND status <> 'superseded'`,
    [result.rows[0].document_version_id, result.rows[0].user_id],
  );

  return result.rows[0];
}

async function persistExtraction(
  client: PoolClient,
  record: IngestionRecord,
  extraction: Awaited<ReturnType<typeof extractPdf>>,
  chunks: ReturnType<typeof chunkPdf>,
  vectors: number[][],
): Promise<void> {
  await client.query(
    `DELETE FROM document_pages
     WHERE document_version_id = $1 AND user_id = $2`,
    [record.document_version_id, record.user_id],
  );

  await client.query(
    `DELETE FROM document_chunks
     WHERE document_version_id = $1 AND user_id = $2`,
    [record.document_version_id, record.user_id],
  );

  for (const page of extraction.pages) {
    await client.query(
      `INSERT INTO document_pages (
         document_version_id, user_id, page_number, width, height,
         extracted_text, character_count, extraction_quality,
         contains_images, likely_scanned, table_rows
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        record.document_version_id,
        record.user_id,
        page.pageNumber,
        page.width,
        page.height,
        page.text,
        page.characterCount,
        page.quality,
        page.containsImages,
        page.likelyScanned,
        JSON.stringify(page.tableRows),
      ],
    );
  }

  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    const vector = vectors[index];

    if (!chunk || !vector || vector.length !== 768) {
      throw new Error("CHUNK_EMBEDDING_MISMATCH");
    }

    await client.query(
      `INSERT INTO document_chunks (
         document_version_id, user_id, chunk_index, content,
         page_start, page_end, section_title, token_count, embedding
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::vector)`,
      [
        record.document_version_id,
        record.user_id,
        chunk.chunkIndex,
        chunk.content,
        chunk.pageStart,
        chunk.pageEnd,
        chunk.sectionTitle,
        chunk.tokenCount,
        `[${vector.join(",")}]`,
      ],
    );
  }

  const searchablePageCount = extraction.pages.filter(
    (page) => page.characterCount >= 20,
  ).length;
  const extractionQuality =
    extraction.lowQualityPageCount > 0 ||
    extraction.emptyPageCount > 0 ||
    extraction.likelyScannedPageCount > 0
      ? "partial"
      : "good";

  await client.query(
    `UPDATE document_versions
     SET page_count = $1,
         searchable_page_count = $2,
         low_quality_page_count = $3,
         empty_page_count = $4,
         likely_scanned_page_count = $5,
         extraction_quality = $6,
         extracted_at = NOW(),
         updated_at = NOW()
     WHERE id = $7 AND user_id = $8`,
    [
      extraction.pageCount,
      searchablePageCount,
      extraction.lowQualityPageCount,
      extraction.emptyPageCount,
      extraction.likelyScannedPageCount,
      extractionQuality,
      record.document_version_id,
      record.user_id,
    ],
  );
}

async function activateVersion(
  client: PoolClient,
  record: IngestionRecord,
): Promise<void> {
  const ownership = await client.query(
    `SELECT id FROM ingestion_jobs
     WHERE id = $1 AND user_id = $2
       AND status = 'processing' AND locked_by = $3
     FOR UPDATE`,
    [record.job_id, record.user_id, record.worker_token],
  );

  if (!ownership.rows[0]) {
    throw new Error("INGESTION_LEASE_LOST");
  }

  const current = await client.query<{ active_version_id: string | null; active_version_number: number | null }>(
    `SELECT document.active_version_id,
       active.version_number AS active_version_number
     FROM documents AS document
     LEFT JOIN document_versions AS active
       ON active.id = document.active_version_id
      AND active.document_id = document.id
      AND active.user_id = document.user_id
     WHERE document.id = $1
       AND document.user_id = $2
       AND document.deleted_at IS NULL
     FOR UPDATE OF document`,
    [record.document_id, record.user_id],
  );

  if (!current.rows[0]) {
    throw new Error("DOCUMENT_NOT_AVAILABLE");
  }

  const activeVersionNumber = current.rows[0].active_version_number;

  if (
    activeVersionNumber !== null &&
    activeVersionNumber >= record.version_number
  ) {
    await client.query(
      `UPDATE document_versions
       SET status = 'superseded', updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [record.document_version_id, record.user_id],
    );
  } else {
    const previousVersionId = current.rows[0].active_version_id;

    if (previousVersionId && previousVersionId !== record.document_version_id) {
      await client.query(
        `UPDATE document_versions
         SET status = 'superseded', updated_at = NOW()
         WHERE id = $1 AND user_id = $2`,
        [previousVersionId, record.user_id],
      );
    }

    await client.query(
      `UPDATE document_versions
       SET status = 'ready', error_code = NULL, updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [record.document_version_id, record.user_id],
    );

    await client.query(
      `UPDATE documents
       SET active_version_id = $1, status = 'ready', updated_at = NOW()
       WHERE id = $2 AND user_id = $3 AND deleted_at IS NULL`,
      [record.document_version_id, record.document_id, record.user_id],
    );
  }

  const completion = await client.query(
    `UPDATE ingestion_jobs
     SET status = 'completed', locked_at = NULL, locked_by = NULL,
         last_error_code = NULL, updated_at = NOW()
     WHERE id = $1 AND user_id = $2
       AND status = 'processing' AND locked_by = $3`,
    [record.job_id, record.user_id, record.worker_token],
  );

  if (!completion.rowCount) {
    throw new Error("INGESTION_LEASE_LOST");
  }
}

async function markFailure(
  pool: Pool,
  ingestionJobId: string,
  workerToken: string,
  errorCode: string,
): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query<{
      document_version_id: string;
      user_id: string;
      document_id: string;
    }>(
      `UPDATE ingestion_jobs AS job
       SET status = 'failed',
           locked_at = NULL,
           locked_by = NULL,
           last_error_code = $2,
           updated_at = NOW()
       FROM document_versions AS version
       WHERE job.id = $1
         AND job.document_version_id = version.id
         AND job.user_id = version.user_id
         AND job.status = 'processing'
         AND job.locked_by = $3
       RETURNING version.id AS document_version_id,
         version.user_id, version.document_id`,
      [ingestionJobId, errorCode, workerToken],
    );

    const record = result.rows[0];

    if (record) {
      await client.query(
        `UPDATE document_versions
         SET status = 'failed', error_code = $1, updated_at = NOW()
         WHERE id = $2 AND user_id = $3 AND status <> 'superseded'`,
        [errorCode, record.document_version_id, record.user_id],
      );

      await client.query(
        `UPDATE documents
         SET status = CASE
           WHEN active_version_id IS NULL THEN 'failed'
           ELSE 'ready'
         END,
         updated_at = NOW()
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [record.document_id, record.user_id],
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function processIngestionJob(
  job: Job<IngestionJobData>,
  dependencies: ProcessingDependencies,
): Promise<void> {
  const record = await markProcessing(
    dependencies.pool,
    job.data.ingestionJobId,
  );

  if (!record) {
    const existing = await dependencies.pool.query<{
      status: string;
      locked_at: Date | null;
    }>(
      `SELECT status, locked_at
       FROM ingestion_jobs
       WHERE id = $1`,
      [job.data.ingestionJobId],
    );

    const state = existing.rows[0];
    if (
      !state ||
      state.status === "completed" ||
      state.status === "failed" ||
      (
        state.status === "processing" &&
        state.locked_at !== null &&
        Date.now() - new Date(state.locked_at).getTime() < 2 * 60_000
      )
    ) {
      return;
    }

    throw new Error("INGESTION_JOB_NOT_AVAILABLE");
  }

  let leaseLost = false;
  const heartbeat = setInterval(() => {
    void dependencies.pool.query(
      `UPDATE ingestion_jobs
       SET locked_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND user_id = $2
         AND status = 'processing' AND locked_by = $3`,
      [record.job_id, record.user_id, record.worker_token],
    ).then((result) => {
      if (!result.rowCount) {
        leaseLost = true;
      }
    }).catch((error) => {
      leaseLost = true;
      console.error("Ingestion lease renewal failed:", error);
    });
  }, 30_000);
  heartbeat.unref?.();

  try {
    const storageRoot = path.resolve(process.cwd(), config.DOCUMENT_STORAGE_PATH);
    const filePath = path.resolve(storageRoot, record.storage_key);
    const relativePath = path.relative(storageRoot, filePath);

    if (
      relativePath.startsWith("..") ||
      path.isAbsolute(relativePath)
    ) {
      throw new Error("DOCUMENT_STORAGE_KEY_INVALID");
    }

    const pdfBuffer = await readFile(filePath);
    const extraction = await extractPdf(pdfBuffer);

    if (extraction.totalCharacters < 20) {
      throw new Error(
        extraction.likelyScannedPageCount > 0
          ? "PDF_SCANNED_NOT_SUPPORTED"
          : "PDF_NO_EXTRACTABLE_TEXT",
      );
    }

    const chunks = chunkPdf(extraction);

    if (chunks.length === 0) {
      throw new Error("PDF_NO_SEARCHABLE_CONTENT");
    }

    const vectors = await dependencies.embeddings.embedDocuments(
      chunks.map((chunk) => chunk.content),
    );

    if (vectors.length !== chunks.length) {
      throw new Error("CHUNK_EMBEDDING_MISMATCH");
    }

    if (leaseLost) throw new Error("INGESTION_LEASE_LOST");

    const client = await dependencies.pool.connect();

    try {
      await client.query("BEGIN");
      await persistExtraction(client, record, extraction, chunks, vectors);
      await activateVersion(client, record);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    console.log(
      `Ingested document version ${record.document_version_id}: ${extraction.pageCount} pages, ${chunks.length} chunks.`,
    );
  } catch (error) {
    const errorCode =
      error instanceof Error
        ? error.message.slice(0, 120)
        : "INGESTION_FAILED";

    const attempts = Number(job.opts.attempts ?? 1);
    const finalAttempt = job.attemptsMade + 1 >= attempts;

    if (leaseLost || errorCode === "INGESTION_LEASE_LOST") {
      throw error;
    }

    if (finalAttempt) {
      await markFailure(
        dependencies.pool,
        job.data.ingestionJobId,
        record.worker_token,
        errorCode,
      );
    } else {
      const retry = await dependencies.pool.query(
        `UPDATE ingestion_jobs
         SET status = 'queued', locked_at = NULL, locked_by = NULL,
             last_error_code = $2, updated_at = NOW()
         WHERE id = $1 AND user_id = $3
           AND status = 'processing' AND locked_by = $4`,
        [
          job.data.ingestionJobId,
          errorCode,
          record.user_id,
          record.worker_token,
        ],
      );

      if (retry.rowCount) {
        await dependencies.pool.query(
          `UPDATE document_versions
           SET status = 'queued', error_code = $2, updated_at = NOW()
           WHERE id = $1 AND user_id = $3 AND status = 'processing'`,
          [record.document_version_id, errorCode, record.user_id],
        );
      }
    }

    throw error;
  } finally {
    clearInterval(heartbeat);
  }
}

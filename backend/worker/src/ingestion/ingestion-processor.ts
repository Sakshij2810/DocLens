// backend/worker/src/ingestion/ingestion-processor.ts ->	Coordinates the document-ingestion workflow, including extraction, chunking, embeddings and persistence.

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
import { failIngestionJob } from "../queue/retry-job.js";

const config = z
  .object({
    DOCUMENT_STORAGE_PATH: z.string().default("data/uploads"),
  })
  .parse(process.env);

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

// markProcessing() -> Claims the ingestion job and marks its document version as processing.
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
       AND job.status = 'queued'
       AND job.attempts < job.max_attempts
       AND document.deleted_at IS NULL
       AND document.status <> 'deleting'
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

// persistExtraction() -> Saves extracted PDF pages, chunks, embeddings and extraction statistics into PostgreSQL.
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

// activateVersion() -> Activates a successfully processed document version and marks the ingestion job completed.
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

  const current = await client.query<{
    active_version_id: string | null;
    active_version_number: number | null;
  }>(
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

/* processIngestionJob() : Role: Coordinates the complete ingestion workflow by calling all the above functions and handling errors.


Step	Pseudocode	Working and role

1	Receive BullMQ job and dependencies.	Gets the ingestion job ID, PostgreSQL pool and embedding service.
2	Call markProcessing().	Attempts to claim the job in PostgreSQL.
3	If no job is claimed, check its current database state.	Determines whether it is already completed, failed, processing or unavailable.
4	Return if the job is missing, completed or failed.	Avoids processing a job that no longer needs work.
5	Throw an error if an active lease or unavailable state exists.	Prevents acknowledging a delivery while PostgreSQL still has an active processing lease.
6	Initialize leaseLost.	Tracks whether this worker has lost ownership of the job.
7	Start a heartbeat every 30 seconds.	Updates locked_at so the system knows the worker is still alive.
8	Check heartbeat update results.	Marks the lease as lost if the update fails or no matching job is updated.
9	Resolve the storage directory.	Gets the absolute path of the PDF storage location.
10	Validate the storage path.	Prevents path traversal outside the configured upload directory.
11	Read the PDF file.	Loads the uploaded PDF into a buffer.
12	Call extractPdf().	Extracts text and page-level information from the PDF.
13	Validate extracted text.	Rejects PDFs with insufficient extractable text, including unsupported scanned PDFs.
14	Call chunkPdf().	Splits extracted content into smaller sections suitable for retrieval.
15	Check whether chunks exist.	Rejects PDFs without searchable content.
16	Call embedDocuments().	Sends chunk text to Gemini to generate vector embeddings.
17	Validate the embedding count.	Ensures every chunk has a corresponding vector.
18	Check leaseLost.	Stops processing if the worker no longer owns the job.
19	Get a PostgreSQL connection.	Prepares to persist the extracted content.
20	Begin a database transaction.	Groups the persistence and activation operations together.
21	Call persistExtraction().	Saves pages, chunks, embeddings and extraction statistics.
22	Call activateVersion().	Activates the new version and marks the job completed.
23	Commit the transaction.	Makes the database changes permanent.
24	Roll back if persistence or activation fails.	Prevents partially committed extraction and activation changes.
25	Handle ingestion errors.	Extracts an error code for logging and retry handling.
26	Check whether the lease was lost.	Avoids changing job state through the failure handler when this worker no longer owns the lease.
27	Identify permanent errors.	Recognizes errors that should not be retried, such as unsupported scanned PDFs or invalid storage paths.
28	Call failIngestionJob().	Updates job/version/document state and schedules a retry when appropriate.
29	Rethrow the error.	Lets BullMQ know that processing failed.
30	Clear the heartbeat interval.	Stops periodic lease renewal when processing ends.

*/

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
    if (!state || state.status === "completed" || state.status === "failed") {
      return;
    }

    // Never acknowledge a delivery while PostgreSQL still owns an active lease.
    // The BullMQ delivery may retry; the PostgreSQL recovery loop will create a
    // fresh delivery generation if the lease eventually expires.
    throw new Error(
      state.status === "processing"
        ? "INGESTION_LEASE_ACTIVE"
        : "INGESTION_JOB_NOT_AVAILABLE",
    );
  }

  let leaseLost = false;
  const heartbeat = setInterval(() => {
    void dependencies.pool
      .query(
        `UPDATE ingestion_jobs
       SET locked_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND user_id = $2
         AND status = 'processing' AND locked_by = $3`,
        [record.job_id, record.user_id, record.worker_token],
      )
      .then((result) => {
        if (!result.rowCount) {
          leaseLost = true;
        }
      })
      .catch((error) => {
        leaseLost = true;
        console.error("Ingestion lease renewal failed:", error);
      });
  }, 30_000);
  heartbeat.unref?.();

  try {
    const storageRoot = path.resolve(
      process.cwd(),
      config.DOCUMENT_STORAGE_PATH,
    );
    const filePath = path.resolve(storageRoot, record.storage_key);
    const relativePath = path.relative(storageRoot, filePath);

    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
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
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message.slice(0, 120) : "INGESTION_FAILED";

    if (leaseLost || errorCode === "INGESTION_LEASE_LOST") {
      throw error;
    }

    const permanentErrors = new Set([
      "DOCUMENT_STORAGE_KEY_INVALID",
      "PDF_SCANNED_NOT_SUPPORTED",
      "PDF_NO_EXTRACTABLE_TEXT",
      "PDF_NO_SEARCHABLE_CONTENT",
      "CHUNK_EMBEDDING_MISMATCH",
    ]);

    await failIngestionJob(
      dependencies.pool,
      {
        id: record.job_id,
        document_version_id: record.document_version_id,
        user_id: record.user_id,
        document_id: record.document_id,
      },
      record.worker_token,
      errorCode,
      !permanentErrors.has(errorCode),
    );

    throw error;
  } finally {
    clearInterval(heartbeat);
  }
}

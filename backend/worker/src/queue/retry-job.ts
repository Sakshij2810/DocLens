// backend/worker/src/queue/retry-job.ts ->	Contains retry-related job handling functionality.

import type { Pool } from "pg";
import type { IngestionJob } from "./ingestion-queue.js";
type FailedJob = Pick<
  IngestionJob,
  "id" | "document_version_id" | "user_id" | "document_id"
>;

const BASE_BACKOFF_SECONDS = 5;
const MAX_BACKOFF_SECONDS = 300;

export async function failIngestionJob(
  pool: Pool,
  job: FailedJob,
  workerId: string,
  errorCode: string,
  retryable = true,
): Promise<"retrying" | "failed" | "lease_lost"> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query<{
      attempts: number;
      max_attempts: number;
    }>(
      `UPDATE ingestion_jobs
       SET status = CASE
             WHEN $4::boolean AND attempts < max_attempts THEN 'queued'
             ELSE 'failed'
           END,
           available_at = CASE
             WHEN $4::boolean AND attempts < max_attempts
             THEN NOW() + ($5 * INTERVAL '1 second')
             ELSE available_at
           END,
           locked_at = NULL,
           locked_by = NULL,
           last_error_code = $3,
           updated_at = NOW()
       WHERE id = $1
         AND status = 'processing'
         AND locked_by = $2
       RETURNING attempts, max_attempts`,
      [job.id, workerId, errorCode, retryable, BASE_BACKOFF_SECONDS],
    );

    const claimed = result.rows[0];

    if (!claimed) {
      await client.query("ROLLBACK");
      return "lease_lost";
    }

    const shouldRetry = retryable && claimed.attempts < claimed.max_attempts;

    await client.query(
      `UPDATE document_versions
       SET status = $3,
           error_code = $4,
           updated_at = NOW()
       WHERE id = $1
         AND user_id = $2
         AND status <> 'superseded'`,
      [
        job.document_version_id,
        job.user_id,
        shouldRetry ? "queued" : "failed",
        errorCode,
      ],
    );

    if (shouldRetry) {
      const delaySeconds = Math.min(
        BASE_BACKOFF_SECONDS * 2 ** (claimed.attempts - 1),
        MAX_BACKOFF_SECONDS,
      );

      await client.query(
        `UPDATE ingestion_jobs
         SET available_at = NOW() + ($2 * INTERVAL '1 second')
         WHERE id = $1`,
        [job.id, delaySeconds],
      );

      // PostgreSQL owns retries. Publish a fresh delivery generation.
      await client.query(
        `UPDATE ingestion_outbox
         SET published_at = NULL,
             delivery_generation = delivery_generation + 1,
             available_at = NOW() + ($2 * INTERVAL '1 second'),
             locked_at = NULL,
             locked_by = NULL,
             last_error = NULL,
             updated_at = NOW()
         WHERE ingestion_job_id = $1`,
        [job.id, delaySeconds],
      );
    }

    await client.query(
      `UPDATE documents
       SET status = CASE
             WHEN active_version_id IS NOT NULL THEN 'ready'
             WHEN $3::boolean THEN 'processing'
             ELSE 'failed'
           END,
           updated_at = NOW()
       WHERE id = $1
         AND user_id = $2
         AND deleted_at IS NULL
         AND status <> 'deleting'`,
      [job.document_id, job.user_id, shouldRetry],
    );

    await client.query("COMMIT");
    return shouldRetry ? "retrying" : "failed";
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

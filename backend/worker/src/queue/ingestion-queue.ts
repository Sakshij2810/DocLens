// backend/worker/src/queue/ingestion-queue.ts ->	Handles ingestion job operations, such as adding or managing jobs.

import type { Pool } from "pg";

export interface IngestionJob {
  id: string;
  document_version_id: string;
  user_id: string;
  document_id: string;
  filename: string;
  storage_key: string;
  attempts: number;
  max_attempts: number;
}

const LEASE_TIMEOUT_MINUTES = 5;

export const INGESTION_BULLMQ_LOCK_DURATION_MS = 300_000;
export const INGESTION_LEASE_TIMEOUT_MINUTES =
  Math.ceil(INGESTION_BULLMQ_LOCK_DURATION_MS / 60_000) + 1;
const RECOVERY_BATCH_SIZE = 50;

export interface LeaseRecoveryResult {
  requeued: number;
  failed: number;
}

/**
 * Recover jobs whose PostgreSQL worker lease expired.
 * PostgreSQL remains authoritative; the outbox republishes recovered jobs.
 * 
 * 
 * 
 * recoverExpiredJobs()
Step	Pseudocode responsibility

1	Connect to PostgreSQL.
2	Start a transaction.
3	Find expired jobs with exhausted attempts.
4	Mark those ingestion jobs as failed.
5	Mark their document versions as failed.
6	Update parent document status while preserving an active version.
7	Find expired jobs that still have attempts remaining.
8	Change their status back to queued.
9	Reset the corresponding document versions.
10	Reset outbox records and increment delivery generation.
11	Update parent document status.
12	Commit the transaction.
13	Return failed and requeued counts.
14	Roll back on errors and release the connection.
 */
export async function recoverExpiredJobs(
  pool: Pool,
): Promise<LeaseRecoveryResult> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const failedResult = await client.query<{ count: number }>(
      `WITH expired AS (
         SELECT j.id, j.document_version_id, j.user_id, v.document_id
         FROM ingestion_jobs j
         JOIN document_versions v
           ON v.id = j.document_version_id
          AND v.user_id = j.user_id
         JOIN documents d
           ON d.id = v.document_id
          AND d.user_id = v.user_id
         WHERE j.status = 'processing'
           AND j.attempts >= j.max_attempts
           AND (
             j.locked_at IS NULL
             OR j.locked_at < NOW() - ($1 * INTERVAL '1 minute')
           )
           AND d.deleted_at IS NULL
           AND d.status <> 'deleting'
         ORDER BY j.locked_at NULLS FIRST
         LIMIT $2
         FOR UPDATE OF j SKIP LOCKED
       ),
       failed_jobs AS (
         UPDATE ingestion_jobs j
         SET status = 'failed',
             locked_at = NULL,
             locked_by = NULL,
             last_error_code = 'WORKER_LEASE_EXHAUSTED',
             updated_at = NOW()
         FROM expired e
         WHERE j.id = e.id
         RETURNING j.document_version_id, j.user_id
       ),
       failed_versions AS (
         UPDATE document_versions v
         SET status = 'failed',
             error_code = 'WORKER_LEASE_EXHAUSTED',
             updated_at = NOW()
         FROM failed_jobs f
         WHERE v.id = f.document_version_id
           AND v.user_id = f.user_id
           AND v.status = 'processing'
         RETURNING v.document_id, v.user_id
       ),
       updated_documents AS (
         UPDATE documents d
         SET status = CASE
               WHEN d.active_version_id IS NULL THEN 'failed'
               ELSE 'ready'
             END,
             updated_at = NOW()
         FROM failed_versions f
         WHERE d.id = f.document_id
           AND d.user_id = f.user_id
           AND d.deleted_at IS NULL
           AND d.status <> 'deleting'
         RETURNING d.id
       )
       SELECT COUNT(*)::int AS count FROM failed_jobs`,
      [INGESTION_LEASE_TIMEOUT_MINUTES, RECOVERY_BATCH_SIZE],
    );

    const requeuedResult = await client.query<{ count: number }>(
      `WITH expired AS (
         SELECT j.id, j.document_version_id, j.user_id, v.document_id
         FROM ingestion_jobs j
         JOIN document_versions v
           ON v.id = j.document_version_id
          AND v.user_id = j.user_id
         JOIN documents d
           ON d.id = v.document_id
          AND d.user_id = v.user_id
         WHERE j.status = 'processing'
           AND j.attempts < j.max_attempts
           AND (
             j.locked_at IS NULL
             OR j.locked_at < NOW() - ($1 * INTERVAL '1 minute')
           )
           AND d.deleted_at IS NULL
           AND d.status <> 'deleting'
         ORDER BY j.locked_at NULLS FIRST
         LIMIT $2
         FOR UPDATE OF j SKIP LOCKED
       ),
       requeued AS (
         UPDATE ingestion_jobs j
         SET status = 'queued',
             available_at = NOW(),
             locked_at = NULL,
             locked_by = NULL,
             last_error_code = 'WORKER_LEASE_EXPIRED',
             updated_at = NOW()
         FROM expired e
         WHERE j.id = e.id
         RETURNING j.id, j.document_version_id, j.user_id, e.document_id
       ),
       updated_versions AS (
         UPDATE document_versions v
         SET status = 'queued',
             error_code = 'WORKER_LEASE_EXPIRED',
             updated_at = NOW()
         FROM requeued r
         WHERE v.id = r.document_version_id
           AND v.user_id = r.user_id
           AND v.status = 'processing'
         RETURNING v.id
       ),
       reset_outbox AS (
         UPDATE ingestion_outbox o
         SET published_at = NULL,
             delivery_generation = delivery_generation + 1,
             available_at = NOW(),
             locked_at = NULL,
             locked_by = NULL,
             last_error = NULL,
             updated_at = NOW()
         FROM requeued r
         WHERE o.ingestion_job_id = r.id
         RETURNING o.id
       ),
       updated_documents AS (
         UPDATE documents d
         SET status = CASE
               WHEN d.active_version_id IS NULL THEN 'processing'
               ELSE 'ready'
             END,
             updated_at = NOW()
         FROM requeued r
         WHERE d.id = r.document_id
           AND d.user_id = r.user_id
           AND d.deleted_at IS NULL
           AND d.status <> 'deleting'
         RETURNING d.id
       )
       SELECT COUNT(*)::int AS count FROM requeued`,
      [INGESTION_LEASE_TIMEOUT_MINUTES, RECOVERY_BATCH_SIZE],
    );

    await client.query("COMMIT");

    return {
      failed: failedResult.rows[0]?.count ?? 0,
      requeued: requeuedResult.rows[0]?.count ?? 0,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/* claimNextJob()

Step	Pseudocode responsibility


1	Connect to PostgreSQL.
2	Start a transaction.
3	Mark expired jobs with exhausted attempts as failed.
4	Find one eligible queued or expired job.
5	Lock the selected row using SKIP LOCKED.
6	Change the job status to processing.
7	Increment the attempt counter.
8	Assign the worker ID and lease timestamp.
9	Update the document version status.
10	Update the parent document status if it has no active version.
11	Commit the transaction.
12	Return the claimed job, or null if none is available. 

*/

export async function claimNextJob(
  pool: Pool,
  workerId: string,
): Promise<IngestionJob | null> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Exhausted jobs whose workers disappeared become permanently failed.
    // A previously active document version remains available.
    await client.query(
      `WITH expired_jobs AS (
         UPDATE ingestion_jobs j
         SET status = 'failed',
             locked_at = NULL,
             locked_by = NULL,
             last_error_code = 'WORKER_LEASE_EXHAUSTED',
             updated_at = NOW()
         FROM document_versions v
         JOIN documents d
           ON d.id = v.document_id AND d.user_id = v.user_id
         WHERE j.document_version_id = v.id
           AND j.user_id = v.user_id
           AND j.status = 'processing'
           AND j.attempts >= j.max_attempts
           AND (
             j.locked_at IS NULL
             OR j.locked_at < NOW() - ($1 * INTERVAL '1 minute')
           )
           AND d.deleted_at IS NULL
           AND d.status <> 'deleting'
         RETURNING j.document_version_id, j.user_id
       ),
       failed_versions AS (
         UPDATE document_versions v
         SET status = 'failed',
             error_code = 'WORKER_LEASE_EXHAUSTED',
             updated_at = NOW()
         FROM expired_jobs e
         WHERE v.id = e.document_version_id
           AND v.user_id = e.user_id
           AND v.status = 'processing'
         RETURNING v.document_id, v.user_id
       )
       UPDATE documents d
       SET status = 'failed',
           updated_at = NOW()
       FROM failed_versions f
       WHERE d.id = f.document_id
         AND d.user_id = f.user_id
         AND d.active_version_id IS NULL
         AND d.deleted_at IS NULL
         AND d.status <> 'deleting'`,
      [LEASE_TIMEOUT_MINUTES],
    );

    const result = await client.query<IngestionJob>(
      `WITH candidate AS (
         SELECT j.id
         FROM ingestion_jobs j
         JOIN document_versions v
           ON v.id = j.document_version_id
          AND v.user_id = j.user_id
         JOIN documents d
           ON d.id = v.document_id
          AND d.user_id = v.user_id
         WHERE d.deleted_at IS NULL
           AND d.status <> 'deleting'
           AND j.attempts < j.max_attempts
           AND (
             (j.status = 'queued' AND j.available_at <= NOW())
             OR (
               j.status = 'processing'
               AND (
                 j.locked_at IS NULL
                 OR j.locked_at < NOW() - ($2 * INTERVAL '1 minute')
               )
             )
           )
         ORDER BY j.available_at ASC, j.created_at ASC
         FOR UPDATE OF j SKIP LOCKED
         LIMIT 1
       )
       UPDATE ingestion_jobs j
       SET status = 'processing',
           attempts = j.attempts + 1,
           locked_at = NOW(),
           locked_by = $1,
           updated_at = NOW()
       FROM candidate c,
            document_versions v,
            documents d
       WHERE j.id = c.id
         AND v.id = j.document_version_id
         AND v.user_id = j.user_id
         AND d.id = v.document_id
         AND d.user_id = v.user_id
       RETURNING
         j.id,
         j.document_version_id,
         j.user_id,
         v.document_id,
         d.filename,
         v.storage_key,
         j.attempts,
         j.max_attempts`,
      [workerId, LEASE_TIMEOUT_MINUTES],
    );

    const job = result.rows[0] ?? null;

    if (job) {
      await client.query(
        `UPDATE document_versions
         SET status = 'processing',
             error_code = NULL,
             updated_at = NOW()
         WHERE id = $1
           AND user_id = $2`,
        [job.document_version_id, job.user_id],
      );

      await client.query(
        `UPDATE documents
         SET status = 'processing',
             updated_at = NOW()
         WHERE id = $1
           AND user_id = $2
           AND active_version_id IS NULL
           AND deleted_at IS NULL`,
        [job.document_id, job.user_id],
      );
    }

    await client.query("COMMIT");
    return job;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

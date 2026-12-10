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

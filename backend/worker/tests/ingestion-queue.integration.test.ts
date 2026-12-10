import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { pool } from "../src/db.js";
import { claimNextJob } from "../src/queue/ingestion-queue.js";
import { failIngestionJob } from "../src/queue/retry-job.js";

let testDatabaseVerified = false;

interface Fixture {
  userId: string;
  documentId: string;
  versionId: string;
  jobId: string;
}

async function createFixture(
  email: string,
  options: { activeVersion?: boolean; maxAttempts?: number } = {},
): Promise<Fixture> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const user = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, 'test-hash')
       RETURNING id`,
      [email],
    );
    const userId = user.rows[0]!.id;

    const document = await client.query<{ id: string }>(
      `INSERT INTO documents (
         user_id, filename, mime_type, size_bytes,
         checksum_sha256, storage_key, status
       )
       VALUES ($1, 'fixture.pdf', 'application/pdf', 100,
               'fixture-checksum', 'fixture.pdf', 'processing')
       RETURNING id`,
      [userId],
    );
    const documentId = document.rows[0]!.id;

    const version = await client.query<{ id: string }>(
      `INSERT INTO document_versions (
         document_id, user_id, version_number,
         storage_key, checksum_sha256, status
       )
       VALUES ($1, $2, 1, 'fixture.pdf', 'fixture-checksum', 'queued')
       RETURNING id`,
      [documentId, userId],
    );
    const versionId = version.rows[0]!.id;

    if (options.activeVersion) {
      await client.query(
        `UPDATE document_versions
         SET status = 'ready'
         WHERE id = $1`,
        [versionId],
      );
      await client.query(
        `UPDATE documents
         SET active_version_id = $2, status = 'ready'
         WHERE id = $1`,
        [documentId, versionId],
      );
    }

    const job = await client.query<{ id: string }>(
      `INSERT INTO ingestion_jobs (
         document_version_id, user_id, max_attempts
       )
       VALUES ($1, $2, $3)
       RETURNING id`,
      [versionId, userId, options.maxAttempts ?? 3],
    );

    if (options.activeVersion) {
      await client.query(
        `UPDATE ingestion_jobs
         SET status = 'completed'
         WHERE id = $1`,
        [job.rows[0]!.id],
      );
    }

    await client.query("COMMIT");

    return {
      userId,
      documentId,
      versionId,
      jobId: job.rows[0]!.id,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

before(async () => {
  assert.equal(process.env.NODE_ENV, "test", "Tests require NODE_ENV=test.");

  const result = await pool.query<{ database_name: string }>(
    "SELECT current_database() AS database_name",
  );

  assert.equal(
    result.rows[0]?.database_name,
    "doclens_test",
    "Refusing to run worker integration tests outside doclens_test.",
  );

  testDatabaseVerified = true;
  await pool.query("TRUNCATE TABLE users CASCADE");
});

after(async () => {
  if (testDatabaseVerified) {
    await pool.query("TRUNCATE TABLE users CASCADE");
  }
  await pool.end();
});

test("concurrent workers cannot claim the same job", async () => {
  const fixture = await createFixture("claim@example.test");

  const results = await Promise.all([
    claimNextJob(pool, "worker-a"),
    claimNextJob(pool, "worker-b"),
  ]);

  const claimed = results.filter((job) => job !== null);

  assert.equal(claimed.length, 1);
  assert.equal(claimed[0]!.id, fixture.jobId);
  assert.equal(claimed[0]!.attempts, 1);

  const stored = await pool.query<{
    status: string;
    attempts: number;
    locked_by: string;
  }>(
    `SELECT status, attempts, locked_by
     FROM ingestion_jobs WHERE id = $1`,
    [fixture.jobId],
  );

  assert.equal(stored.rows[0]!.status, "processing");
  assert.equal(stored.rows[0]!.attempts, 1);
  assert.ok(["worker-a", "worker-b"].includes(stored.rows[0]!.locked_by));
});

test("retry releases the lease and schedules another attempt", async () => {
  const fixture = await createFixture("retry@example.test");
  const job = await claimNextJob(pool, "retry-worker");

  assert.ok(job);

  const outcome = await failIngestionJob(
    pool,
    job,
    "retry-worker",
    "EMBEDDING_PROVIDER_TEMPORARY",
    true,
  );

  assert.equal(outcome, "retrying");

  const stored = await pool.query<{
    status: string;
    attempts: number;
    locked_by: string | null;
    available_at: Date;
  }>(
    `SELECT status, attempts, locked_by, available_at
     FROM ingestion_jobs WHERE id = $1`,
    [fixture.jobId],
  );

  assert.equal(stored.rows[0]!.status, "queued");
  assert.equal(stored.rows[0]!.attempts, 1);
  assert.equal(stored.rows[0]!.locked_by, null);
  assert.ok(stored.rows[0]!.available_at.getTime() > Date.now());

  const version = await pool.query<{ status: string }>(
    "SELECT status FROM document_versions WHERE id = $1",
    [fixture.versionId],
  );
  assert.equal(version.rows[0]!.status, "queued");
});

test("permanent failure does not replace an active ready version", async () => {
  const fixture = await createFixture("active@example.test", {
    activeVersion: true,
  });

  // Create a second version to simulate a replacement upload.
  const replacement = await pool.query<{ id: string }>(
    `INSERT INTO document_versions (
       document_id, user_id, version_number,
       storage_key, checksum_sha256, status
     )
     VALUES ($1, $2, 2, 'replacement.pdf', 'replacement-checksum', 'queued')
     RETURNING id`,
    [fixture.documentId, fixture.userId],
  );

  const replacementVersionId = replacement.rows[0]!.id;

  const replacementJob = await pool.query<{ id: string }>(
    `INSERT INTO ingestion_jobs (
       document_version_id, user_id, max_attempts
     )
     VALUES ($1, $2, 1)
     RETURNING id`,
    [replacementVersionId, fixture.userId],
  );

  const job = await claimNextJob(pool, "failure-worker");
  assert.ok(job);
  assert.equal(job.id, replacementJob.rows[0]!.id);

  const outcome = await failIngestionJob(
    pool,
    job,
    "failure-worker",
    "PDF_NO_EXTRACTABLE_TEXT",
    false,
  );

  assert.equal(outcome, "failed");

  const document = await pool.query<{
    status: string;
    active_version_id: string;
  }>(
    `SELECT status, active_version_id
     FROM documents WHERE id = $1`,
    [fixture.documentId],
  );

  assert.equal(document.rows[0]!.status, "ready");
  assert.equal(document.rows[0]!.active_version_id, fixture.versionId);

  const failedVersion = await pool.query<{ status: string }>(
    "SELECT status FROM document_versions WHERE id = $1",
    [replacementVersionId],
  );
  assert.equal(failedVersion.rows[0]!.status, "failed");
});

test("a worker that lost its lease cannot fail another worker's job", async () => {
  await createFixture("lease@example.test");

  const job = await claimNextJob(pool, "owner-worker");
  assert.ok(job);

  const outcome = await failIngestionJob(
    pool,
    job,
    "different-worker",
    "SOME_ERROR",
    true,
  );

  assert.equal(outcome, "lease_lost");
});

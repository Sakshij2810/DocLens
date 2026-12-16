// backend/worker/src/queue/outbox-dispatcher.ts

import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { Pool } from "pg";
import type { Queue } from "bullmq";
import type { IngestionJobData } from "./document-ingestion.queue.js";

// STEP 1: Configure how many outbox events to claim in one batch.
const BATCH_SIZE = 20;

// STEP 2: Set how long a dispatcher can hold an event lock.
const LOCK_TIMEOUT_SECONDS = 60;

// STEP 3: Define the structure of an outbox event.
interface OutboxEvent {
  id: string;
  ingestion_job_id: string;
  delivery_generation: number;
}

// STEP 4: Define the dependencies required by the dispatcher.
interface DispatcherOptions {
  pool: Pool;
  queue: Queue<IngestionJobData>;
  pollIntervalMs?: number;
}

export class OutboxDispatcher {
  // STEP 5: Generate a unique ID to identify this dispatcher instance.
  private readonly workerId = randomUUID();

  // STEP 6: Set the polling interval, defaulting to 2 seconds.
  private readonly pollIntervalMs: number;

  // STEP 7: Track whether the dispatcher should stop running.
  private stopped = false;

  constructor(private readonly options: DispatcherOptions) {
    this.pollIntervalMs = options.pollIntervalMs ?? 2_000;
  }

  async dispatchBatch(): Promise<number> {
    // STEP 8: Acquire a PostgreSQL connection.
    const client = await this.options.pool.connect();
    let events: OutboxEvent[];

    try {
      // STEP 9: Start a transaction to safely claim pending events.
      await client.query("BEGIN");

      // STEP 10: Find and lock eligible unpublished outbox events.
      const result = await client.query<OutboxEvent>(
        `WITH pending AS (
           SELECT outbox.id
           FROM ingestion_outbox outbox
           JOIN ingestion_jobs job
             ON job.id = outbox.ingestion_job_id
           WHERE outbox.published_at IS NULL
             AND outbox.available_at <= NOW()
             AND job.status = 'queued'
             AND (
               outbox.locked_at IS NULL
               OR outbox.locked_at < NOW() - ($2 * INTERVAL '1 second')
             )
           ORDER BY outbox.available_at, outbox.created_at
           LIMIT $1
           FOR UPDATE OF outbox SKIP LOCKED
         )
         UPDATE ingestion_outbox AS outbox
         SET locked_at = NOW(),
             locked_by = $3,
             updated_at = NOW()
         FROM pending, ingestion_jobs AS job
         WHERE outbox.id = pending.id
           AND job.id = outbox.ingestion_job_id
           AND job.status = 'queued'
         RETURNING outbox.id, outbox.ingestion_job_id,
           outbox.delivery_generation`,
        [BATCH_SIZE, LOCK_TIMEOUT_SECONDS, this.workerId],
      );

      // STEP 11: Store the events claimed by this dispatcher.
      events = result.rows;

      // STEP 12: Commit the transaction to release database row locks.
      await client.query("COMMIT");
    } catch (error) {
      // STEP 13: Roll back if claiming events fails.
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      // STEP 14: Release the PostgreSQL connection.
      client.release();
    }

    // STEP 15: Publish each claimed event to BullMQ.
    for (const event of events) {
      await this.publishEvent(event);
    }

    // STEP 16: Return the number of events claimed in this batch.
    return events.length;
  }

  private async publishEvent(event: OutboxEvent): Promise<void> {
    try {
      // STEP 17: Add an ingestion job to the BullMQ queue in Redis.
      await this.options.queue.add(
        "ingest-document",
        { ingestionJobId: event.ingestion_job_id },
        {
          // Use a deterministic ID to avoid duplicate jobs for the same delivery generation.
          jobId: `${event.ingestion_job_id}-${event.delivery_generation}`,
        },
      );

      // STEP 18: Mark the outbox event as published after queue insertion succeeds.
      await this.options.pool.query(
        `UPDATE ingestion_outbox
         SET published_at = NOW(),
             locked_at = NULL,
             locked_by = NULL,
             last_error = NULL,
             updated_at = NOW()
         WHERE id = $1 AND locked_by = $2 AND published_at IS NULL
           AND locked_at > NOW() - ($3 * INTERVAL '1 second')`,
        [event.id, this.workerId, LOCK_TIMEOUT_SECONDS],
      );
    } catch (error) {
      // STEP 19: Capture a short error message for debugging.
      const message =
        error instanceof Error ? error.message.slice(0, 500) : "PUBLISH_FAILED";

      // STEP 20: Record the failure and schedule a retry using exponential backoff.
      await this.options.pool.query(
        `UPDATE ingestion_outbox
         SET attempts = attempts + 1,
             available_at = NOW() + (
               LEAST(300, 5 * POWER(2, LEAST(attempts, 6))) * INTERVAL '1 second'
             ),
             locked_at = NULL,
             locked_by = NULL,
             last_error = $3,
             updated_at = NOW()
         WHERE id = $1 AND locked_by = $2 AND published_at IS NULL
           AND locked_at > NOW() - ($4 * INTERVAL '1 second')`,
        [event.id, this.workerId, message, LOCK_TIMEOUT_SECONDS],
      );

      // STEP 21: Log the publication failure.
      console.error("Outbox event publication failed:", event.id, message);
    }
  }

  async start(): Promise<void> {
    // STEP 22: Log that the dispatcher has started.
    console.log("DocLens outbox dispatcher started.");

    // STEP 23: Continuously poll PostgreSQL until shutdown is requested.
    while (!this.stopped) {
      try {
        // STEP 24: Claim and publish a batch of pending events.
        const dispatched = await this.dispatchBatch();

        // STEP 25: Wait before polling again if no events were found.
        if (dispatched === 0) {
          await sleep(this.pollIntervalMs);
        }
      } catch (error) {
        // STEP 26: Log polling errors and wait before retrying.
        console.error("Outbox dispatcher error:", error);
        await sleep(this.pollIntervalMs);
      }
    }
  }

  // STEP 27: Signal the polling loop to stop.
  stop(): void {
    this.stopped = true;
  }
}

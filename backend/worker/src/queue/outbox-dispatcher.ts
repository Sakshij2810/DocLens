// backend/worker/src/queue/outbox-dispatcher.ts ->	Dispatches pending ingestion events from the PostgreSQL outbox to the Redis/BullMQ queue. The outbox dispatcher is particularly important because it helps prevent a situation where a database transaction succeeds but the corresponding queue job is never dispatched.

import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { Pool } from "pg";
import type { Queue } from "bullmq";
import type { IngestionJobData } from "./document-ingestion.queue.js";

const BATCH_SIZE = 20;
const LOCK_TIMEOUT_SECONDS = 60;

interface OutboxEvent {
  id: string;
  ingestion_job_id: string;
  delivery_generation: number;
}

interface DispatcherOptions {
  pool: Pool;
  queue: Queue<IngestionJobData>;
  pollIntervalMs?: number;
}

export class OutboxDispatcher {
  private readonly workerId = randomUUID();
  private readonly pollIntervalMs: number;
  private stopped = false;

  constructor(private readonly options: DispatcherOptions) {
    this.pollIntervalMs = options.pollIntervalMs ?? 2_000;
  }

  async dispatchBatch(): Promise<number> {
    const client = await this.options.pool.connect();
    let events: OutboxEvent[];

    try {
      await client.query("BEGIN");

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

      events = result.rows;
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    for (const event of events) {
      await this.publishEvent(event);
    }

    return events.length;
  }

  private async publishEvent(event: OutboxEvent): Promise<void> {
    try {
      await this.options.queue.add(
        "ingest-document",
        { ingestionJobId: event.ingestion_job_id },
        {
          jobId: `${event.ingestion_job_id}-${event.delivery_generation}`,
        },
      );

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
      const message =
        error instanceof Error ? error.message.slice(0, 500) : "PUBLISH_FAILED";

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

      console.error("Outbox event publication failed:", event.id, message);
    }
  }

  async start(): Promise<void> {
    console.log("DocLens outbox dispatcher started.");

    while (!this.stopped) {
      try {
        const dispatched = await this.dispatchBatch();

        if (dispatched === 0) {
          await sleep(this.pollIntervalMs);
        }
      } catch (error) {
        console.error("Outbox dispatcher error:", error);
        await sleep(this.pollIntervalMs);
      }
    }
  }

  stop(): void {
    this.stopped = true;
  }
}

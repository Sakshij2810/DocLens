// backend/worker/src/index.ts	-> Starts the background worker, configures Redis/BullMQ and manages worker lifecycle.

import "dotenv/config";
import { Worker } from "bullmq";
import Redis from "ioredis";
import { z } from "zod";
import { pool } from "./db.js";
import { createGeminiEmbeddings } from "./embeddings/gemini-embeddings.js";
import {
  INGESTION_QUEUE_NAME,
  ingestionQueue,
  redisConnection,
  type IngestionJobData,
} from "./queue/document-ingestion.queue.js";
import { OutboxDispatcher } from "./queue/outbox-dispatcher.js";
import {
  INGESTION_BULLMQ_LOCK_DURATION_MS,
  recoverExpiredJobs,
} from "./queue/ingestion-queue.js";
import { processIngestionJob } from "./ingestion/ingestion-processor.js";

// STEP 1: Set how frequently abandoned ingestion jobs are checked.
const RECOVERY_INTERVAL_MS = 30_000;

// STEP 2: Validate Gemini configuration before starting the worker.
const config = z
  .object({
    GEMINI_API_KEY: z.string().min(1),
    GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-2"),
    GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().default(768),
  })
  .parse(process.env);

async function run(): Promise<void> {
  // STEP 3: Initialize Gemini embeddings for document processing.
  const embeddings = createGeminiEmbeddings(config.GEMINI_API_KEY, {
    model: config.GEMINI_EMBEDDING_MODEL,
    dimensions: config.GEMINI_EMBEDDING_DIMENSIONS,
  });

  // STEP 4: Create a dedicated Redis connection for the BullMQ worker.
  const workerConnection = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });

  // STEP 5: Log Redis connection errors.
  workerConnection.on("error", (error) => {
    console.error("BullMQ worker Redis error:", error.message);
  });

  // STEP 6: Recover expired PostgreSQL ingestion leases.
  const runLeaseRecovery = async (): Promise<void> => {
    try {
      const result = await recoverExpiredJobs(pool);

      if (result.requeued > 0 || result.failed > 0) {
        console.log(
          `Ingestion lease recovery: ${result.requeued} requeued, ${result.failed} failed.`,
        );
      }
    } catch (error) {
      console.error("Ingestion lease recovery failed:", error);
    }
  };

  await runLeaseRecovery(); // STEP 7: Run recovery once before accepting new queue deliveries.

  let recoveryInFlight: Promise<void> | null = null;

  // STEP 8: Repeat recovery every 30 seconds without overlapping runs.
  const recoveryTimer = setInterval(() => {
    if (recoveryInFlight) return;

    recoveryInFlight = runLeaseRecovery().finally(() => {
      recoveryInFlight = null;
    });
  }, RECOVERY_INTERVAL_MS);

  recoveryTimer.unref?.(); // STEP 9: Allow the timer not to keep the Node.js process alive by itself.

  // STEP 10: Start the BullMQ worker to consume ingestion jobs from Redis.
  const worker = new Worker<IngestionJobData>(
    INGESTION_QUEUE_NAME,

    (job) => processIngestionJob(job, { pool, embeddings }), // STEP 11: Pass each received job to the ingestion processor.

    {
      connection: workerConnection,
      concurrency: 2, // STEP 12: Process at most two jobs concurrently.
      lockDuration: INGESTION_BULLMQ_LOCK_DURATION_MS, // STEP 13: Configure how long BullMQ holds a job lock.
      stalledInterval: 30_000, // STEP 14: Configure how frequently BullMQ checks for stalled jobs.
    },
  );

  // STEP 15: Log successfully completed ingestion jobs.
  worker.on("completed", (job) => {
    console.log(`Ingestion job completed: ${job.id}`);
  });

  // STEP 16: Log failed ingestion jobs.
  worker.on("failed", (job, error) => {
    console.error(`Ingestion job failed: ${job?.id}`, error.message);
  });

  // STEP 17: Initialize the PostgreSQL outbox-to-BullMQ dispatcher.
  const dispatcher = new OutboxDispatcher({
    pool,
    queue: ingestionQueue,
  });

  const dispatcherPromise = dispatcher.start(); // STEP 18: Start polling PostgreSQL and publishing pending events to BullMQ.

  console.log("DocLens BullMQ ingestion worker started.");

  let shuttingDown = false;

  // STEP 19: Gracefully stop the worker when the process receives a shutdown signal.
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down ingestion worker.`);

    // STEP 20: Stop new outbox polling and scheduled recovery.
    dispatcher.stop();
    clearInterval(recoveryTimer);

    // STEP 21: Wait for dispatcher and any active recovery operation to finish.
    await Promise.all([
      dispatcherPromise,
      recoveryInFlight ?? Promise.resolve(),
    ]);

    // STEP 22: Close workers, queues, Redis connections and PostgreSQL pool.
    await Promise.allSettled([
      worker.close(),
      ingestionQueue.close(),
      workerConnection.quit(),
      redisConnection.quit(),
      pool.end(),
    ]);

    process.exit(0); // STEP 23: Exit after cleanup.
  };

  // STEP 24: Handle terminal interrupt and deployment termination signals.
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

// STEP 25: Start the worker and clean up resources if startup fails.
run().catch(async (error: unknown) => {
  console.error("Worker startup failed:", error);
  await Promise.allSettled([
    ingestionQueue.close(),
    redisConnection.quit(),
    pool.end(),
  ]);
  process.exitCode = 1;
});

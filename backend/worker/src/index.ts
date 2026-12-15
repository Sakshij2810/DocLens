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

const RECOVERY_INTERVAL_MS = 30_000;

const config = z
  .object({
    GEMINI_API_KEY: z.string().min(1),
    GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-2"),
    GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().default(768),
  })
  .parse(process.env);

async function run(): Promise<void> {
  const embeddings = createGeminiEmbeddings(config.GEMINI_API_KEY, {
    model: config.GEMINI_EMBEDDING_MODEL,
    dimensions: config.GEMINI_EMBEDDING_DIMENSIONS,
  });

  const workerConnection = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });

  workerConnection.on("error", (error) => {
    console.error("BullMQ worker Redis error:", error.message);
  });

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

  // Recover abandoned PostgreSQL leases before dispatching queued work.
  await runLeaseRecovery();

  let recoveryInFlight: Promise<void> | null = null;

  const recoveryTimer = setInterval(() => {
    if (recoveryInFlight) return;

    recoveryInFlight = runLeaseRecovery().finally(() => {
      recoveryInFlight = null;
    });
  }, RECOVERY_INTERVAL_MS);

  recoveryTimer.unref?.();

  // Start consuming deliveries only after initial PostgreSQL recovery.
  const worker = new Worker<IngestionJobData>(
    INGESTION_QUEUE_NAME,
    (job) => processIngestionJob(job, { pool, embeddings }),
    {
      connection: workerConnection,
      concurrency: 2,
      lockDuration: INGESTION_BULLMQ_LOCK_DURATION_MS,
      stalledInterval: 30_000,
    },
  );

  worker.on("completed", (job) => {
    console.log(`Ingestion job completed: ${job.id}`);
  });

  worker.on("failed", (job, error) => {
    console.error(`Ingestion job failed: ${job?.id}`, error.message);
  });

  const dispatcher = new OutboxDispatcher({
    pool,
    queue: ingestionQueue,
  });

  const dispatcherPromise = dispatcher.start();

  console.log("DocLens BullMQ ingestion worker started.");

  let shuttingDown = false;

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down ingestion worker.`);

    dispatcher.stop();
    clearInterval(recoveryTimer);

    await Promise.all([
      dispatcherPromise,
      recoveryInFlight ?? Promise.resolve(),
    ]);

    await Promise.allSettled([
      worker.close(),
      ingestionQueue.close(),
      workerConnection.quit(),
      redisConnection.quit(),
      pool.end(),
    ]);

    process.exit(0);
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

run().catch(async (error: unknown) => {
  console.error("Worker startup failed:", error);
  await Promise.allSettled([
    ingestionQueue.close(),
    redisConnection.quit(),
    pool.end(),
  ]);
  process.exitCode = 1;
});

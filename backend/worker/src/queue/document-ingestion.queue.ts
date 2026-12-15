// backend/worker/src/queue/document-ingestion.queue.ts	-> Defines the document-ingestion queue and its configuration.

import { Queue } from "bullmq";
import Redis from "ioredis";
import { z } from "zod";

const config = z
  .object({
    REDIS_URL: z.string().url(),
  })
  .parse(process.env);

const redisUrl = new URL(config.REDIS_URL);

if (!["redis:", "rediss:"].includes(redisUrl.protocol)) {
  throw new Error("REDIS_URL must use redis:// or rediss://.");
}

export const redisConnection = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

redisConnection.on("error", (error) => {
  console.error("DocLens Redis connection error:", error.message);
});

export const INGESTION_QUEUE_NAME = "document-ingestion";

export interface IngestionJobData {
  ingestionJobId: string;
}

export const ingestionQueue = new Queue<IngestionJobData>(
  INGESTION_QUEUE_NAME,
  {
    connection: redisConnection,
    defaultJobOptions: {
      // PostgreSQL and the transactional outbox own retry policy.
      attempts: 1,
      removeOnComplete: {
        age: 24 * 60 * 60,
        count: 1_000,
      },
      removeOnFail: {
        age: 7 * 24 * 60 * 60,
        count: 5_000,
      },
    },
  },
);

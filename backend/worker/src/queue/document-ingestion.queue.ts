// backend/worker/src/queue/document-ingestion.queue.ts	-> Defines the document-ingestion queue and its configuration.

import { Queue } from "bullmq";
import Redis from "ioredis";
import { z } from "zod";

/* Pseudocode

1. Import BullMQ, Redis and Zod.
2. Validate REDIS_URL.
3. Check that the URL uses redis:// or rediss://.
4. Create a Redis connection.
5. Listen for Redis errors.
6. Define the ingestion queue name.
7. Define the ingestion job data structure.
8. Create the BullMQ queue.
9. Configure BullMQ to make only one attempt.
10. Retain completed and failed jobs for limited periods.

*/

// Step 1: Validate that REDIS_URL exists and is a valid URL.
const config = z
  .object({
    REDIS_URL: z.string().url(),
  })
  .parse(process.env);

const redisUrl = new URL(config.REDIS_URL); // Step 2: Parse the Redis URL so we can validate its protocol.

// Step 3: Allow only standard Redis or secure Redis connections.
if (!["redis:", "rediss:"].includes(redisUrl.protocol)) {
  throw new Error("REDIS_URL must use redis:// or rediss://.");
}

/* Step 4: Create a Redis connection for BullMQ.
- maxRetriesPerRequest: null is required by BullMQ for reliable blocking operations.
- enableReadyCheck: true makes Redis check that it is ready before accepting commands
*/
export const redisConnection = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

// Step 5: Log Redis connection errors for debugging and monitoring.
redisConnection.on("error", (error) => {
  console.error("DocLens Redis connection error:", error.message);
});

export const INGESTION_QUEUE_NAME = "document-ingestion"; // Step 6: Define a shared queue name. -> The dispatcher and worker must use the same name to communicate through this queue.

// Step 7: Define the data structure carried by each ingestion job. -> The queue only needs the PostgreSQL ingestion job ID.
export interface IngestionJobData {
  ingestionJobId: string;
}

// Step 8: Create the BullMQ ingestion queue using the Redis connection.
export const ingestionQueue = new Queue<IngestionJobData>(
  INGESTION_QUEUE_NAME,
  {
    connection: redisConnection,

    // Step 9: Configure default options for every job added to this queue.
    defaultJobOptions: {
      // PostgreSQL and the transactional outbox own retry policy.
      // BullMQ itself should not retry failed jobs.
      attempts: 1,

      // Step 10: Keep completed jobs for up to 24 hours,
      // with a maximum of 1,000 completed jobs.
      removeOnComplete: {
        age: 24 * 60 * 60,
        count: 1_000,
      },

      // Step 11: Keep failed jobs for up to 7 days,
      // with a maximum of 5,000 failed jobs.
      removeOnFail: {
        age: 7 * 24 * 60 * 60,
        count: 5_000,
      },
    },
  },
);

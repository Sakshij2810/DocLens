// backend/worker/src/db.ts ->	Configures the worker's PostgreSQL database connection.

import "dotenv/config";
import pg from "pg";
import { z } from "zod";

const config = z
  .object({
    DATABASE_URL: z.string().url(),
  })
  .parse(process.env);

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (error) => {
  console.error("Unexpected worker database error:", error.message);
});

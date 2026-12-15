// backend/api/src/config/db.ts	-> Configures the PostgreSQL database connection and connection pool.
import pg from "pg";
import { z } from "zod";

const config = z
  .object({
    DATABASE_URL: z.string().url(),
  })
  .parse(process.env);

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (error) => {
  console.error("Unexpected idle PostgreSQL client error:", error.message);
});

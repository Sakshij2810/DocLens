// backend/scripts/migrate.ts ->	Executes database migrations.

import "dotenv/config";
import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { Client } = pg;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDirectory = join(root, "migrations");

const config = process.env.DATABASE_URL;
if (!config) {
  throw new Error("DATABASE_URL is required to run migrations.");
}

const client = new Client({ connectionString: config });

async function run() {
  await client.connect();

  try {
    await client.query("SELECT pg_advisory_lock($1)", [72419031]);

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const files = (await readdir(migrationsDirectory))
      .filter((file) => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
      .sort();

    if (files.length === 0) {
      console.log("No SQL migrations found.");
      return;
    }

    for (const file of files) {
      const existing = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [file],
      );

      if (existing.rowCount) {
        console.log(`Already applied: ${file}`);
        continue;
      }

      if (file === "001_initial_schema.sql") {
        const baseline = await client.query<{
          table_count: string;
          vector_exists: boolean;
          pgcrypto_exists: boolean;
        }>(
          `
          SELECT
            (
              SELECT COUNT(*)::text
              FROM information_schema.tables
              WHERE table_schema = 'public'
                AND table_name = ANY($1::text[])
            ) AS table_count,
            EXISTS (
              SELECT 1 FROM pg_extension WHERE extname = 'vector'
            ) AS vector_exists,
            EXISTS (
              SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto'
            ) AS pgcrypto_exists
        `,
          [
            [
              "users",
              "sessions",
              "documents",
              "document_versions",
              "ingestion_jobs",
              "document_chunks",
              "conversations",
              "messages",
              "citations",
            ],
          ],
        );

        const state = baseline.rows[0];

        if (
          state?.table_count === "9" &&
          state.vector_exists &&
          state.pgcrypto_exists
        ) {
          await client.query(
            "INSERT INTO schema_migrations(name) VALUES ($1)",
            [file],
          );
          console.log(`Recorded existing complete schema: ${file}`);
          continue;
        }

        if (Number(state?.table_count ?? 0) > 0) {
          throw new Error(
            `Database has a partial schema; refusing to baseline ${file}.`,
          );
        }
      }

      const sql = await readFile(join(migrationsDirectory, file), "utf8");

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [
          file,
        ]);
        await client.query("COMMIT");
        console.log(`Applied: ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [72419031]);
    } finally {
      await client.end();
    }
  }
}

run().catch((error: unknown) => {
  console.error("Database migration failed:", error);
  process.exitCode = 1;
});

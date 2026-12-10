import { setTimeout as sleep } from "node:timers/promises";

async function run() {
  console.log(
    "DocLens ingestion worker ready; queue consumer is scheduled for Phase 03.",
  );
  while (true) await sleep(60_000);
}

run().catch((error: unknown) => {
  console.error("Worker stopped", error);
  process.exitCode = 1;
});

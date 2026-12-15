// backend/scripts/start-production.mjs ->	Handles production startup orchestration.

import { spawn } from "node:child_process";

const processes = [
  ["API", "api/dist/index.js"],
  ["Worker", "worker/dist/index.js"],
];

let shuttingDown = false;
const children = [];

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
    }
  }

  const forceKill = setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    }
  }, 10000);

  forceKill.unref();

  Promise.all(
    children.map(
      (child) =>
        new Promise((resolve) => {
          if (child.exitCode !== null || child.signalCode !== null) {
            resolve();
          } else {
            child.once("exit", resolve);
          }
        }),
    ),
  ).then(() => {
    clearTimeout(forceKill);
    process.exitCode = exitCode;
  });
}

for (const [name, entry] of processes) {
  const child = spawn(process.execPath, [entry], {
    stdio: "inherit",
    env: process.env,
  });

  children.push(child);

  child.on("error", (error) => {
    console.error(`${name} failed to start:`, error);
    shutdown(1);
  });

  child.on("exit", (code, signal) => {
    console.log(`${name} exited: code=${code}, signal=${signal}`);

    if (!shuttingDown) {
      shutdown(code ?? 1);
    }
  });
}

process.once("SIGTERM", () => shutdown(0));
process.once("SIGINT", () => shutdown(0));

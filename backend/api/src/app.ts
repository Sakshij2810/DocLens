// backend/api/src/app.ts -> Creates and configures the Express application. Typically registers middleware and API routes.

import "dotenv/config";
import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pool } from "./config/db.js";
import authRouter from "./routes/auth.routes.js";
import documentsRouter from "./routes/documents.routes.js";
import chatRouter from "./routes/chat.routes.js";
import conversationsRouter from "./routes/conversations.routes.js";
import { z } from "zod";

const config = z
  .object({
    WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  })
  .parse(process.env);

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cookieParser());
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "1mb" }));

  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );

  app.use("/api/auth", authRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/conversations", conversationsRouter);

  app.get("/health", async (_request, response) => {
    try {
      await pool.query("SELECT 1");
      return response.json({
        status: "ok",
        service: "doclens-api",
        database: "connected",
      });
    } catch {
      return response.status(503).json({
        status: "error",
        service: "doclens-api",
        database: "unavailable",
      });
    }
  });

  app.get("/api/status", (_request, response) =>
    response.json({
      status: "operational",
      message:
        "Authenticated document, ingestion, conversation, and chat services are available.",
    }),
  );

  return app;
}

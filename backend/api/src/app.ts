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

  app.disable("x-powered-by"); // We disable the X-Powered-By header so our API doesn't unnecessarily disclose that it's running on Express.

  // middlewares
  app.use(helmet()); // We use Helmet to set HTTP security headers and apply common security hardening at the Express application level.
  app.use(cookieParser()); // We use cookie-parser to extract cookies from incoming HTTP requests. Our authentication middleware reads the DocLens session cookie to identify and authenticate the user.
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true })); // We configure CORS to allow requests from our trusted frontend origin. The credentials option is enabled because DocLens uses cookie-based sessions and needs cookies to work across the frontend and backend origins.
  app.use(express.json({ limit: "1mb" })); // We use express.json() to parse incoming JSON payloads and set a 1 MB body-size limit to prevent excessively large JSON requests.

  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  ); // We use express-rate-limit to restrict request frequency. Our global configuration allows 120 requests per IP within a 60-second window and returns HTTP 429 when the limit is exceeded.

  app.use("/api/auth", authRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/conversations", conversationsRouter);

  app.get("/health", async (_request, response) => {
    try {
      await pool.query("SELECT 1"); // I use SELECT 1 as a lightweight database connectivity check in the health endpoint. It doesn't access or modify any application tables. If PostgreSQL successfully executes the query, the API returns HTTP 200. If the query fails, it returns HTTP 503, indicating that the service cannot currently access its database.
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

  return app;
}

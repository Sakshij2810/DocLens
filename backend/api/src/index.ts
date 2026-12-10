import "dotenv/config";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";

const config = z.object({
  API_PORT: z.coerce.number().default(process.env.PORT ? Number(process.env.PORT) : 4000),
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
}).parse(process.env);

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false }));

app.get("/health", (_request, response) => response.json({ status: "ok", service: "doclens-api" }));
app.get("/api/status", (_request, response) => response.json({ status: "foundation", message: "Document routes are being added by project phase." }));

app.listen(config.API_PORT, () => {
  console.log(`DocLens API listening on http://localhost:${config.API_PORT}`);
});

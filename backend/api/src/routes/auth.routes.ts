import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { pool } from "../db.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import {
  generateSessionToken,
  getSessionExpiry,
  hashSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "../auth/session.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
}).strict();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Try again later." },
});

function setSessionCookie(response: import("express").Response, token: string) {
  response.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_MS,
  });
}

function clearSessionCookie(response: import("express").Response) {
  response.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

router.post("/register", authLimiter, async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);

  if (!parsed.success) {
    response.status(400).json({
      error: "Enter a valid email and a password of 8–128 characters.",
    });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const passwordHash = await hashPassword(parsed.data.password);
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = getSessionExpiry();

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const userResult = await client.query<{ id: string; email: string }>(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email`,
      [email, passwordHash],
    );

    const user = userResult.rows[0];

    if (!user) {
      throw new Error("User creation failed.");
    }

    await client.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt],
    );

    await client.query("COMMIT");

    setSessionCookie(response, token);
    response.status(201).json({
      user: { id: user.id, email: user.email },
    });
  } catch (error) {
    await client.query("ROLLBACK");

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      response.status(409).json({ error: "An account with this email already exists." });
      return;
    }

    response.status(500).json({ error: "Account creation failed." });
  } finally {
    client.release();
  }
});

router.post("/login", authLimiter, async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);

  if (!parsed.success) {
    response.status(400).json({ error: "Invalid email or password." });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();

    const result = await pool.query<{
      id: string;
      email: string;
      password_hash: string;
    }>(
      `SELECT id, email, password_hash
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [email],
    );

    const user = result.rows[0];

    if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
      response.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const token = generateSessionToken();

    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, hashSessionToken(token), getSessionExpiry()],
    );

    setSessionCookie(response, token);
    response.json({ user: { id: user.id, email: user.email } });
  } catch {
    response.status(500).json({ error: "Login failed." });
  }
});

router.post("/logout", async (request, response) => {
  const token = request.cookies?.[SESSION_COOKIE_NAME];

  try {
    if (typeof token === "string" && token.length > 0) {
      await pool.query(
        "DELETE FROM sessions WHERE token_hash = $1",
        [hashSessionToken(token)],
      );
    }

    clearSessionCookie(response);
    response.status(204).end();
  } catch {
    response.status(500).json({ error: "Logout failed. Please try again." });
  }
});

router.get("/me", requireAuth, async (request, response) => {
  try {
    const result = await pool.query<{ id: string; email: string }>(
      `SELECT id, email
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [request.userId],
    );

    const user = result.rows[0];

    if (!user) {
      response.status(401).json({ error: "User account no longer exists." });
      return;
    }

    response.json({ user });
  } catch {
    response.status(500).json({ error: "Could not load account." });
  }
});

export default router;

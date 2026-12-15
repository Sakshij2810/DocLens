// backend/api/src/controllers/auth.controller.ts	 -> Handles registration, login, logout and authentication-related requests.

import type { Request, Response } from "express";
import { z } from "zod";
import { pool } from "../config/db.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import {
  generateSessionToken,
  getSessionExpiry,
  hashSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "../auth/session.js";

const credentialsSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(8).max(128),
  })
  .strict();

function setSessionCookie(response: Response, token: string): void {
  response.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_MS,
  });
}

function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export async function register(request: Request, response: Response) {
  const parsed = credentialsSchema.safeParse(request.body);

  if (!parsed.success) {
    return response.status(400).json({
      error: "Enter a valid email and a password of 8–128 characters.",
    });
  }

  let client;

  try {
    const email = parsed.data.email.toLowerCase();
    const passwordHash = await hashPassword(parsed.data.password);
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = getSessionExpiry();

    client = await pool.connect();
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
    return response.status(201).json({
      user: { id: user.id, email: user.email },
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => undefined);
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      return response.status(409).json({
        error: "An account with this email already exists.",
      });
    }

    console.error("Registration failed:", error);
    return response.status(500).json({ error: "Account creation failed." });
  } finally {
    client?.release();
  }
}

export async function login(request: Request, response: Response) {
  const parsed = credentialsSchema.safeParse(request.body);

  if (!parsed.success) {
    return response.status(400).json({ error: "Invalid email or password." });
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

    if (
      !user ||
      !(await verifyPassword(parsed.data.password, user.password_hash))
    ) {
      return response.status(401).json({ error: "Invalid email or password." });
    }

    const token = generateSessionToken();

    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, hashSessionToken(token), getSessionExpiry()],
    );

    setSessionCookie(response, token);
    return response.json({ user: { id: user.id, email: user.email } });
  } catch (error) {
    console.error("Login failed:", error);
    return response.status(500).json({ error: "Login failed." });
  }
}

export async function logout(request: Request, response: Response) {
  const token = request.cookies?.[SESSION_COOKIE_NAME];

  try {
    if (typeof token === "string" && token.length > 0) {
      await pool.query("DELETE FROM sessions WHERE token_hash = $1", [
        hashSessionToken(token),
      ]);
    }

    clearSessionCookie(response);
    return response.status(204).end();
  } catch (error) {
    console.error("Logout failed:", error);
    return response.status(500).json({
      error: "Logout failed. Please try again.",
    });
  }
}

export async function getCurrentUser(request: Request, response: Response) {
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
      return response.status(401).json({
        error: "User account no longer exists.",
      });
    }

    return response.json({ user });
  } catch (error) {
    console.error("Loading account failed:", error);
    return response.status(500).json({ error: "Could not load account." });
  }
}

// backend/api/src/middleware/auth.ts	-> Checks the user's session and protects private API endpoints.

import type { NextFunction, Request, Response } from "express";
import { pool } from "../config/db.js";
import { hashSessionToken, SESSION_COOKIE_NAME } from "../auth/session.js";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export async function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const token = request.cookies?.[SESSION_COOKIE_NAME];

  if (typeof token !== "string" || token.length === 0) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const tokenHash = hashSessionToken(token);

    const result = await pool.query<{ user_id: string }>(
      `SELECT user_id
       FROM sessions
       WHERE token_hash = $1
         AND expires_at > NOW()
       LIMIT 1`,
      [tokenHash],
    );

    const session = result.rows[0];

    if (!session) {
      response.status(401).json({ error: "Invalid or expired session." });
      return;
    }

    request.userId = session.user_id;
    next();
  } catch {
    response
      .status(500)
      .json({ error: "Authentication could not be verified." });
  }
}

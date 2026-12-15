// backend/api/src/auth/session.ts -> Handles session creation, session validation and session-related operations.

import { createHash, randomBytes } from "node:crypto";

export const SESSION_COOKIE_NAME = "doclens_session";
export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function getSessionExpiry(): Date {
  return new Date(Date.now() + SESSION_DURATION_MS);
}

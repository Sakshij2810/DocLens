// backend/api/src/middleware/auth.ts	-> Checks the user's session and protects private API endpoints.

import type { NextFunction, Request, Response } from "express";
import { pool } from "../config/db.js";
import { hashSessionToken, SESSION_COOKIE_NAME } from "../auth/session.js";

/* REQUEST TYPE EXTENSION
-------------------------

1. Extend the global Express Request interface using declare global.
2. Add an optional userId property of type string.
3. This allows authenticated user information to be attached
   to the Express request object.
4. Controllers and other middleware can access request.userId.

IMPORTANT:
userId is populated only after successful session verification. */
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/* REQUIRE AUTH MIDDLEWARE
--------------------------

1. Read the session token from the incoming request's cookies
   using SESSION_COOKIE_NAME.

2. Check whether the token is a non-empty string.
   If the token is missing or invalid:
   - Return HTTP 401 (Authentication required).
   - Stop further request processing.

3. Hash the original session token using hashSessionToken().
   This generates the SHA-256 hash of the token.

4. Query the PostgreSQL sessions table to find a matching session.

5. The SQL query checks two conditions:
   - token_hash must match the hashed session token.
   - expires_at must be greater than the current database time (NOW()).

6. Retrieve the user_id associated with the matching session.

7. Check whether a matching valid session exists.
   If no session is found:
   - Return HTTP 401 (Invalid or expired session).
   - Stop further request processing.

8. If a valid session is found:
   - Attach the associated user ID to request.userId.

9. Call next() to pass control to the next middleware
   or the protected route controller.

ERROR HANDLING:
- If hashing or the database query fails, return HTTP 500.
- Send an error message indicating that authentication
  could not be verified.


=========================================================
OVERALL AUTHENTICATION FLOW
=========================================================

Incoming API request
        |
        v
Read session token from cookie
        |
        v
Is the token present and valid in format?
        |
    NO  |  YES
        | 
   HTTP 401
           |
           v
   Hash session token
           |
           v
   Query PostgreSQL sessions table
           |
           v
   Check token hash and expiry
           |
           v
   Is a valid session found?
        |
    NO  |  YES
        |
   HTTP 401
           |
           v
   Attach session's user_id to request.userId
           |
           v
   Call next()
           |
           v
   Protected controller executes

 */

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

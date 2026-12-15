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

/* SET SESSION COOKIE HELPER
----------------------------

1. Receive the Express response object and original session token.
2. Set the session token in a cookie named SESSION_COOKIE_NAME.
3. Set httpOnly: true so JavaScript running in the browser
   cannot directly read the cookie.
4. Set secure: true in production so the cookie is sent only
   over HTTPS.
5. Set sameSite: "lax" to provide a level of CSRF protection.
6. Set path: "/" so the cookie is available across application routes.
7. Set maxAge to SESSION_DURATION_MS to define cookie lifetime.

*/
function setSessionCookie(response: Response, token: string): void {
  response.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_MS,
  });
}

/* CLEAR SESSION COOKIE HELPER
------------------------------

1. Receive the Express response object.
2. Clear the cookie identified by SESSION_COOKIE_NAME.
3. Use matching cookie options (httpOnly, secure, sameSite and path)
   so the browser can correctly remove the existing cookie.
   
   */
function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

/* REGISTER:

Validate input -> Hash password -> Generate session token ->
Hash token -> Begin transaction -> Insert user -> Insert session ->
Commit transaction -> Set cookie -> Return user.



 REGISTER CONTROLLER
----------------------

1. Validate the incoming email and password using credentialsSchema.
2. If validation fails, return HTTP 400 with a validation error.
3. Convert the email to lowercase to maintain consistent email storage.
4. Hash the user's password using hashPassword() before storing it.
5. Generate a cryptographically random session token.
6. Hash the session token using hashSessionToken().
7. Calculate the session expiry using getSessionExpiry().
8. Get a database client from the PostgreSQL connection pool.
9. Start a database transaction using BEGIN.
10. Insert the new user into the users table with their email and password hash.
11. Retrieve the newly created user's ID and email.
12. If the user was not created, throw an error.
13. Insert a new session into the sessions table using the user ID,
    hashed session token and expiry date.
14. Commit the transaction using COMMIT.
15. Set the original session token in the browser cookie using setSessionCookie().
16. Return HTTP 201 with the newly created user's ID and email.

ERROR HANDLING:
- If an error occurs, roll back the transaction using ROLLBACK.
- If PostgreSQL returns error code 23505 (unique constraint violation),
  return HTTP 409 because the email already exists.
- For other errors, log the error and return HTTP 500.
- Always release the database client using client.release() in finally.

IMPORTANT:
User creation and session creation happen in one transaction.
If either database operation fails, both changes are rolled back.
*/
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

/* LOGIN:

Validate input -> Find user -> Verify password ->
Generate session token -> Hash token -> Insert session ->
Set cookie -> Return user. 


 LOGIN CONTROLLER
-------------------

1. Validate the incoming email and password using credentialsSchema.
2. If validation fails, return HTTP 400.
3. Convert the email to lowercase.
4. Query the users table to find the account matching the email.
5. Retrieve the user's ID, email and stored password hash.
6. If the user does not exist, return HTTP 401.
7. Verify the entered password against the stored password hash
   using verifyPassword().
8. If password verification fails, return HTTP 401 with a generic
   invalid email or password message.
9. Generate a new random session token.
10. Hash the session token using hashSessionToken().
11. Calculate the session expiry using getSessionExpiry().
12. Insert the user ID, hashed session token and expiry into the
    sessions table.
13. Set the original session token in the browser cookie using
    setSessionCookie().
14. Return HTTP 200 with the authenticated user's ID and email.

ERROR HANDLING:
- Database or unexpected errors are logged.
- Return HTTP 500 if login fails due to an internal server error.

IMPORTANT:
The original session token is sent to the browser.
Only its SHA-256 hash is stored in PostgreSQL.

*/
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

/* LOGOUT:

Read cookie -> Hash token -> Delete session from database ->
Clear cookie -> Return 204. 


 LOGOUT CONTROLLER
--------------------

1. Read the session token from the browser cookie using
   request.cookies and SESSION_COOKIE_NAME.
2. Check whether the token exists and is a non-empty string.
3. If a valid token is present, hash it using hashSessionToken().
4. Delete the matching session record from the sessions table
   using the hashed token.
5. Clear the browser's session cookie using clearSessionCookie().
6. Return HTTP 204 No Content.

ERROR HANDLING:
- If database deletion or another operation fails, log the error.
- Return HTTP 500 with a logout error message.

IMPORTANT:
Logout invalidates the server-side session in PostgreSQL
and clears the corresponding cookie in the browser.

*/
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

/* GET CURRENT USER:
requireAuth middleware validates session -> Sets request.userId ->
Controller fetches user details -> Returns user.


 GET CURRENT USER CONTROLLER
------------------------------

1. Read the authenticated user's ID from request.userId.
2. Query the users table using this ID.
3. Retrieve the user's ID and email.
4. If the user does not exist, return HTTP 401.
5. If the user exists, return HTTP 200 with the user details.

ERROR HANDLING:
- Log database or unexpected errors.
- Return HTTP 500 if the account information cannot be loaded.

IMPORTANT:
request.userId is populated by the requireAuth middleware.
This controller does not independently validate the session.
The authentication middleware runs before this controller.

*/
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

// backend/api/tests/auth.test.ts ->	Tests authentication functionality.

import test from "node:test";
import assert from "node:assert/strict";
import {
  generateSessionToken,
  getSessionExpiry,
  hashSessionToken,
} from "../src/auth/session.js";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

test("password hashes can be verified", async () => {
  const password = "DocLensTest123!";
  const hash = await hashPassword(password);

  assert.notEqual(hash, password);
  assert.equal(await verifyPassword(password, hash), true);
});

test("incorrect passwords are rejected", async () => {
  const hash = await hashPassword("CorrectPassword123!");

  assert.equal(await verifyPassword("WrongPassword123!", hash), false);
});

test("identical passwords receive different salts and hashes", async () => {
  const first = await hashPassword("DocLensTest123!");
  const second = await hashPassword("DocLensTest123!");

  assert.notEqual(first, second);
  assert.equal(await verifyPassword("DocLensTest123!", first), true);
  assert.equal(await verifyPassword("DocLensTest123!", second), true);
});

test("malformed password hashes are rejected", async () => {
  assert.equal(await verifyPassword("password", "invalid-hash"), false);
  assert.equal(await verifyPassword("password", "scrypt$1$1$1$x$y"), false);
});

test("session tokens are random and have 256 bits of entropy", () => {
  const first = generateSessionToken();
  const second = generateSessionToken();

  assert.equal(Buffer.from(first, "base64url").length, 32);
  assert.equal(Buffer.from(second, "base64url").length, 32);
  assert.notEqual(first, second);
});

test("session token hashes are deterministic SHA-256 hex digests", () => {
  const token = generateSessionToken();
  const firstHash = hashSessionToken(token);
  const secondHash = hashSessionToken(token);

  assert.equal(firstHash, secondHash);
  assert.match(firstHash, /^[a-f0-9]{64}$/);
  assert.notEqual(firstHash, token);
});

test("session expiry is seven days in the future", () => {
  const before = Date.now();
  const expiry = getSessionExpiry();
  const after = Date.now();

  const sevenDays = 7 * 24 * 60 * 60 * 1000;

  assert.ok(expiry.getTime() >= before + sevenDays);
  assert.ok(expiry.getTime() <= after + sevenDays);
});

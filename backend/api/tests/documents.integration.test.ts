// backend/api/tests/documents.integration.test.ts ->	Tests document-related API integration workflows.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { access, rm } from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { pool } from "../src/config/db.js";
import { MAX_PDF_SIZE } from "../src/middleware/upload-pdf.js";

const app = createApp();
const storageRoot = path.resolve(
  process.cwd(),
  process.env.DOCUMENT_STORAGE_PATH ?? "data/uploads",
);

let testDatabaseVerified = false;

before(async () => {
  assert.equal(process.env.NODE_ENV, "test", "Tests require NODE_ENV=test.");

  const result = await pool.query<{ database_name: string }>(
    "SELECT current_database() AS database_name",
  );

  assert.equal(
    result.rows[0]?.database_name,
    "doclens_test",
    "Refusing to run integration tests outside doclens_test.",
  );

  testDatabaseVerified = true;
  await pool.query("TRUNCATE TABLE users CASCADE");
  await rm(storageRoot, { recursive: true, force: true });
});

after(async () => {
  if (testDatabaseVerified) {
    await pool.query("TRUNCATE TABLE users CASCADE");
    await rm(storageRoot, { recursive: true, force: true });
  }

  await pool.end();
});

async function register(email: string) {
  const response = await request(app)
    .post("/api/auth/register")
    .send({ email, password: "TestPassword123!" })
    .expect(201);

  const cookies = response.headers["set-cookie"];
  assert.ok(cookies?.length, "Registration should set a session cookie.");

  return cookies[0].split(";")[0];
}

test("PDF upload is private to its owner and validates uploaded files", async () => {
  const userACookie = await register("owner@example.test");
  const userBCookie = await register("other@example.test");

  const pdf = Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF",
  );

  // Authentication is required for every document endpoint.
  await request(app).get("/api/documents").expect(401);

  // User A uploads a PDF.
  const upload = await request(app)
    .post("/api/documents")
    .set("Cookie", userACookie)
    .attach("file", pdf, {
      filename: "private-contract.pdf",
      contentType: "application/pdf",
    })
    .expect(202);

  assert.equal(upload.body.document.filename, "private-contract.pdf");
  assert.equal(upload.body.document.status, "processing");
  assert.equal(upload.body.document.latestVersion.status, "queued");

  const documentId = upload.body.document.id as string;
  assert.ok(documentId);

  // User A can list, view, and download their document.
  const ownerList = await request(app)
    .get("/api/documents")
    .set("Cookie", userACookie)
    .expect(200);

  assert.equal(
    ownerList.body.documents.some(
      (document: { id: string }) => document.id === documentId,
    ),
    true,
  );

  await request(app)
    .get(`/api/documents/${documentId}`)
    .set("Cookie", userACookie)
    .expect(200);

  await request(app)
    .get(`/api/documents/${documentId}/file`)
    .set("Cookie", userACookie)
    .expect(200);

  // User B cannot discover or access User A's document.
  const otherList = await request(app)
    .get("/api/documents")
    .set("Cookie", userBCookie)
    .expect(200);

  assert.equal(otherList.body.documents.length, 0);

  await request(app)
    .get(`/api/documents/${documentId}`)
    .set("Cookie", userBCookie)
    .expect(404);

  await request(app)
    .get(`/api/documents/${documentId}/file`)
    .set("Cookie", userBCookie)
    .expect(404);

  // Unsupported MIME types are rejected by the upload middleware.
  await request(app)
    .post("/api/documents")
    .set("Cookie", userACookie)
    .attach("file", Buffer.from("not a PDF"), {
      filename: "not-a-pdf.txt",
      contentType: "text/plain",
    })
    .expect(415);

  // A PDF MIME type alone is insufficient: the file signature is checked.
  await request(app)
    .post("/api/documents")
    .set("Cookie", userACookie)
    .attach("file", Buffer.from("not really a PDF"), {
      filename: "fake.pdf",
      contentType: "application/pdf",
    })
    .expect(415);

  // A missing file is rejected with a clear validation response.
  await request(app)
    .post("/api/documents")
    .set("Cookie", userACookie)
    .expect(400);

  // Uploads larger than the configured 20 MB limit are rejected.
  await request(app)
    .post("/api/documents")
    .set("Cookie", userACookie)
    .attach("file", Buffer.alloc(MAX_PDF_SIZE + 1), {
      filename: "oversized.pdf",
      contentType: "application/pdf",
    })
    .expect(413);

  // A different user cannot delete this document.
  await request(app)
    .delete(`/api/documents/${documentId}`)
    .set("Cookie", userBCookie)
    .expect(404);

  // The owner can permanently delete it.
  const versionId = upload.body.document.latestVersion.id as string;
  const storedPdf = path.join(storageRoot, `${versionId}.pdf`);

  await access(storedPdf);

  await request(app)
    .delete(`/api/documents/${documentId}`)
    .set("Cookie", userACookie)
    .expect(204);

  // The original PDF and database records are gone.
  await assert.rejects(access(storedPdf));

  const remaining = await pool.query("SELECT id FROM documents WHERE id = $1", [
    documentId,
  ]);
  assert.equal(remaining.rows.length, 0);

  const remainingVersions = await pool.query(
    "SELECT id FROM document_versions WHERE document_id = $1",
    [documentId],
  );
  assert.equal(remainingVersions.rows.length, 0);

  await request(app)
    .get(`/api/documents/${documentId}`)
    .set("Cookie", userACookie)
    .expect(404);

  await request(app)
    .get(`/api/documents/${documentId}/file`)
    .set("Cookie", userACookie)
    .expect(404);

  await request(app)
    .delete(`/api/documents/${documentId}`)
    .set("Cookie", userACookie)
    .expect(404);
});

// backend/api/src/controllers/documents.controller.ts ->	Handles document operations such as uploading, listing, replacing and deleting documents.

import type { Request, Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pool } from "../config/db.js";

const storageRoot = path.resolve(
  process.cwd(),
  process.env.DOCUMENT_STORAGE_PATH ?? "data/uploads",
);

function getUserId(request: Request): string | null {
  return request.userId ?? null;
}

function getSafeFilename(originalName: string): string | null {
  const filename = path.basename(originalName.replace(/\\/g, "/")).trim();

  if (
    !filename ||
    filename.length > 255 ||
    /[\u0000-\u001f\u007f]/.test(filename) ||
    !filename.toLowerCase().endsWith(".pdf")
  ) {
    return null;
  }

  return filename;
}

/* FUNCTION uploadDocument(request, response): Accept a PDF, save it, create its database records, and enqueue background processing.

    1. Get userId from authenticated request.

    2. IF userId does not exist:
           Return 401 - Authentication required.

    3. Get uploaded file from request.

    4. IF no file exists:
           Return 400 - Choose a PDF.

    5. Validate the uploaded file:
           - File must not be empty.
           - File must have a PDF signature (%PDF-).

       IF validation fails:
           Return 415 - Invalid PDF.

    6. Sanitize the original filename.

       IF filename is invalid:
           Return 400 - Invalid filename.

    7. Generate unique documentId and versionId.

    8. Generate a unique storage key using versionId.

    9. Calculate SHA-256 checksum of the PDF.

    10. TRY:

           Create the storage directory if it does not exist.

           Save the PDF to disk using a unique filename.
           Track that the file was successfully written.

           Connect to PostgreSQL.

           BEGIN TRANSACTION.

           Insert document record:
               - documentId
               - userId
               - filename
               - file size
               - checksum
               - storage key
               - status = processing

           Insert document version:
               - versionId
               - documentId
               - userId
               - version number = 1
               - status = queued

           Create an ingestion job:
               - versionId
               - userId
               - status = queued

           Insert an outbox record for that job.

           COMMIT TRANSACTION.

           Return 202 Accepted:
               - Document details
               - Version details
               - Processing status

    11. CATCH error:

           ROLLBACK database transaction.

           IF PDF was already saved:
               Attempt to delete the saved PDF.

           Log the error.

           Return 500 - Upload failed.

    12. FINALLY:
           Release database connection.
           
           */
export async function uploadDocument(request: Request, response: Response) {
  const userId = getUserId(request);
  if (!userId) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const file = request.file;

  if (!file) {
    return response.status(400).json({ error: "Choose a PDF file to upload." });
  }

  if (
    file.size === 0 ||
    file.buffer.length < 5 ||
    file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
  ) {
    return response
      .status(415)
      .json({ error: "The uploaded file is not a valid PDF." });
  }

  const filename = getSafeFilename(file.originalname);

  if (!filename) {
    return response.status(400).json({
      error: "Use a valid PDF filename of 255 characters or fewer.",
    });
  }

  const documentId = randomUUID();
  const versionId = randomUUID();
  const storageKey = `${versionId}.pdf`;
  const filePath = path.join(storageRoot, storageKey);
  const checksum = createHash("sha256").update(file.buffer).digest("hex");

  let fileWritten = false;
  let client;

  try {
    await mkdir(storageRoot, { recursive: true });
    await writeFile(filePath, file.buffer, { flag: "wx", mode: 0o600 });
    fileWritten = true;

    client = await pool.connect();
    await client.query("BEGIN");

    await client.query(
      `INSERT INTO documents
        (id, user_id, filename, mime_type, size_bytes, checksum_sha256, storage_key, status)
       VALUES ($1, $2, $3, 'application/pdf', $4, $5, $6, 'processing')`,
      [documentId, userId, filename, file.size, checksum, storageKey],
    );

    await client.query(
      `INSERT INTO document_versions
        (id, document_id, user_id, version_number, storage_key, checksum_sha256, status)
       VALUES ($1, $2, $3, 1, $4, $5, 'queued')`,
      [versionId, documentId, userId, storageKey, checksum],
    );

    const ingestionJob = await client.query<{ id: string }>(
      `INSERT INTO ingestion_jobs (document_version_id, user_id, status)
       VALUES ($1, $2, 'queued')
       RETURNING id`,
      [versionId, userId],
    );

    if (!ingestionJob.rows[0]) throw new Error("INGESTION_JOB_CREATE_FAILED");

    await client.query(
      `INSERT INTO ingestion_outbox (ingestion_job_id)
       VALUES ($1)`,
      [ingestionJob.rows[0].id],
    );

    await client.query("COMMIT");

    return response.status(202).json({
      document: {
        id: documentId,
        filename,
        mimeType: "application/pdf",
        sizeBytes: file.size,
        status: "processing",
        latestVersion: {
          id: versionId,
          versionNumber: 1,
          status: "queued",
        },
        createdAt: new Date().toISOString(),
      },
      message:
        "PDF uploaded successfully. Processing has started and the document will become searchable when indexing completes.",
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => undefined);
    }

    if (fileWritten) {
      await unlink(filePath).catch(() => undefined);
    }

    console.error("Document upload failed:", error);
    return response.status(500).json({
      error: "The PDF could not be saved. Please try again.",
    });
  } finally {
    client?.release();
  }
}

/* FUNCTION listDocuments(request, response): Fetch all documents belonging to the authenticated user.

    1. Get userId from authenticated request.

    2. IF userId does not exist:
           Return 401 - Authentication required.

    3. TRY:

           Query the documents table.

           Retrieve:
               - Document ID
               - Filename
               - MIME type
               - File size
               - Document status
               - Creation and update timestamps

           For each document:
               Find its latest version using a subquery.

               Retrieve latest version information:
                   - Version number
                   - Version status
                   - Extraction quality
                   - Searchable page count
                   - Low-quality page count
                   - Empty page count
                   - Likely scanned page count
                   - Total page count

           Filter documents:
               - user_id must match authenticated user.
               - deleted_at must be NULL.

           Sort documents by newest creation date first.

           Return 200 OK with document list.

    4. CATCH error:

           Log the error.

           Return 500 - Could not load documents.
           
           */
export async function listDocuments(request: Request, response: Response) {
  const userId = getUserId(request);
  if (!userId) {
    return response.status(401).json({ error: "Authentication required." });
  }

  try {
    const result = await pool.query(
      `SELECT
         d.id, d.filename, d.mime_type, d.size_bytes, d.status,
         d.created_at, d.updated_at,
         latest.version_number, latest.version_status,
         latest.extraction_quality, latest.searchable_page_count,
         latest.low_quality_page_count, latest.empty_page_count,
         latest.likely_scanned_page_count, latest.page_count
       FROM documents d
       LEFT JOIN LATERAL (
         SELECT version_number, status AS version_status,
                extraction_quality, searchable_page_count,
                low_quality_page_count, empty_page_count,
                likely_scanned_page_count, page_count
         FROM document_versions
         WHERE document_id = d.id AND user_id = d.user_id
         ORDER BY version_number DESC
         LIMIT 1
       ) latest ON true
       WHERE d.user_id = $1 AND d.deleted_at IS NULL
       ORDER BY d.created_at DESC`,
      [userId],
    );

    return response.json({ documents: result.rows });
  } catch (error) {
    console.error("Document listing failed:", error);
    return response
      .status(500)
      .json({ error: "Could not load your documents." });
  }
}

/* FUNCTION getDocument(request, response): Fetch details of one particular document.

    1. Get userId from authenticated request.

    2. IF userId does not exist:
           Return 401 - Authentication required.

    3. Get documentId from request parameters.

    4. TRY:

           Query the documents table.

           Find the document where:
               - Document ID matches requested ID.
               - User ID matches authenticated user.
               - deleted_at is NULL.

           Also retrieve its latest version information:
               - Version ID
               - Version number
               - Version status
               - Extraction quality
               - Page statistics

           IF document does not exist:
               Return 404 - Document not found.

           Return 200 OK with document details.

    5. CATCH error:

           Log the error.

           Return 500 - Could not load document.
           
           */
export async function getDocument(request: Request, response: Response) {
  const userId = getUserId(request);
  if (!userId) {
    return response.status(401).json({ error: "Authentication required." });
  }

  try {
    const result = await pool.query(
      `SELECT
         d.id, d.filename, d.mime_type, d.size_bytes, d.status,
         d.created_at, d.updated_at,
         latest.id AS version_id,
         latest.version_number,
         latest.status AS version_status,
         latest.extraction_quality, latest.searchable_page_count,
         latest.low_quality_page_count, latest.empty_page_count,
         latest.likely_scanned_page_count, latest.page_count
       FROM documents d
       LEFT JOIN LATERAL (
         SELECT id, version_number, status, extraction_quality,
                searchable_page_count, low_quality_page_count,
                empty_page_count, likely_scanned_page_count, page_count
         FROM document_versions
         WHERE document_id = d.id AND user_id = d.user_id
         ORDER BY version_number DESC
         LIMIT 1
       ) latest ON true
       WHERE d.id = $1 AND d.user_id = $2 AND d.deleted_at IS NULL
       LIMIT 1`,
      [request.params.id, userId],
    );

    const document = result.rows[0];

    if (!document) {
      return response.status(404).json({ error: "Document not found." });
    }

    return response.json({ document });
  } catch (error) {
    console.error("Document detail lookup failed:", error);
    return response
      .status(500)
      .json({ error: "Could not load this document." });
  }
}

/* FUNCTION downloadDocument(request, response): Download or preview the original PDF.

    1. Get userId from authenticated request.

    2. IF userId does not exist:
           Return 401 - Authentication required.

    3. Get documentId from request parameters.

    4. TRY:

           Query the document using:
               - Document ID
               - Authenticated user ID
               - deleted_at must be NULL.

           Find the latest document version.

           Retrieve its storage key and original filename.

           IF document does not exist:
               Return 404 - Document not found.

           Construct the absolute PDF file path
           using the storage directory and storage key.

           Validate that the resolved path remains
           inside the storage directory.

           IF path is unsafe:
               Return 404 - Document file not found.

           IF request contains inline = 1:

               Set response content type to application/pdf.

               Set Content-Disposition to inline.

               Send the PDF for browser preview.

           ELSE:

               Send the PDF as a file download
               using the original filename.

           IF file cannot be found:
               Return 404 - Document file not found.

    5. CATCH error:

           Log the error.

           Return 500 - Could not download document.
           
           */
export async function downloadDocument(request: Request, response: Response) {
  const userId = getUserId(request);
  if (!userId) {
    return response.status(401).json({ error: "Authentication required." });
  }

  try {
    const result = await pool.query<{ filename: string; storage_key: string }>(
      `SELECT d.filename, latest.storage_key
       FROM documents d
       JOIN LATERAL (
         SELECT storage_key
         FROM document_versions
         WHERE document_id = d.id AND user_id = d.user_id
         ORDER BY version_number DESC
         LIMIT 1
       ) latest ON true
       WHERE d.id = $1 AND d.user_id = $2 AND d.deleted_at IS NULL
       LIMIT 1`,
      [request.params.id, userId],
    );

    const document = result.rows[0];

    if (!document) {
      return response.status(404).json({ error: "Document not found." });
    }

    const filePath = path.resolve(storageRoot, document.storage_key);
    const relativePath = path.relative(storageRoot, filePath);

    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
      return response.status(404).json({ error: "Document file not found." });
    }

    // preview
    if (request.query.inline === "1") {
      response
        .type("application/pdf")
        .setHeader(
          "Content-Disposition",
          `inline; filename*=UTF-8''${encodeURIComponent(document.filename)}`,
        );

      return response.sendFile(filePath, (error) => {
        if (error && !response.headersSent) {
          response.status(404).json({ error: "Document file not found." });
        }
      });
    }

    // download
    return response.download(filePath, document.filename, (error) => {
      if (error && !response.headersSent) {
        response.status(404).json({ error: "Document file not found." });
      }
    });
  } catch (error) {
    console.error("Document download failed:", error);
    return response
      .status(500)
      .json({ error: "Could not download this document." });
  }
}

/* FUNCTION deleteDocument(request, response): Permanently remove a document and its associated database records and original PDF files.

    1. Get userId from authenticated request.

    2. IF userId does not exist:
           Return 401 - Authentication required.

    3. Get documentId from request parameters.

    4. Connect to PostgreSQL.

    5. BEGIN TRANSACTION.

    6. Find the document using:
           - Document ID
           - Authenticated user ID
           - deleted_at must be NULL.

       Lock the document row using FOR UPDATE.

    7. IF document does not exist:
           ROLLBACK.
           Return 404 - Document not found.

    8. Retrieve storage keys of all document versions.

    9. Collect all unique storage keys:
           - Document's storage key.
           - Every version's storage key.

   10. Delete the document record from the database.

       Database cascade rules remove related records:
           - Document versions
           - Pages
           - Chunks
           - Ingestion jobs
           - Citations

   11. COMMIT TRANSACTION.

   12. After successful database commit:

           FOR EACH storage key:

               Construct the absolute file path.

               Validate that the path remains
               inside the storage directory.

               IF path is unsafe:
                   Log and skip the file.

               ELSE:
                   Attempt to delete the PDF.

                   IF file does not exist:
                       Ignore the error.

                   IF another deletion error occurs:
                       Log the error.

   13. Return 204 No Content.

   14. CATCH error:

           Attempt ROLLBACK.

           Log the error.

           Return 500 - Document deletion failed.

   15. FINALLY:

           Release database connection.
           
           */
export async function deleteDocument(request: Request, response: Response) {
  const userId = getUserId(request);

  if (!userId) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const client = await pool.connect();
  let storageKeys: string[] = [];

  try {
    await client.query("BEGIN");

    const document = await client.query<{
      storage_key: string;
    }>(
      `SELECT d.storage_key
       FROM documents d
       WHERE d.id = $1
         AND d.user_id = $2
         AND d.deleted_at IS NULL
       FOR UPDATE`,
      [request.params.id, userId],
    );

    if (!document.rows.length) {
      await client.query("ROLLBACK");
      return response.status(404).json({ error: "Document not found." });
    }

    const versions = await client.query<{ storage_key: string }>(
      `SELECT storage_key
       FROM document_versions
       WHERE document_id = $1 AND user_id = $2`,
      [request.params.id, userId],
    );

    const documentStorageKey = document.rows[0]?.storage_key;

    if (!documentStorageKey) {
      throw new Error("DOCUMENT_STORAGE_KEY_MISSING");
    }

    storageKeys = [
      ...new Set([
        documentStorageKey,
        ...versions.rows.map((row) => row.storage_key),
      ]),
    ];

    const deleted = await client.query(
      `DELETE FROM documents
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [request.params.id, userId],
    );

    if (!deleted.rowCount) {
      throw new Error("DOCUMENT_DELETE_FAILED");
    }

    await client.query("COMMIT");

    // Database cascades remove versions, chunks, pages, jobs and citations.
    // Remove every original PDF only after the database transaction commits.
    for (const storageKey of storageKeys) {
      const filePath = path.resolve(storageRoot, storageKey);
      const relativePath = path.relative(storageRoot, filePath);

      if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
        console.error("Skipped unsafe document storage key during deletion.");
        continue;
      }

      await unlink(filePath).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") {
          console.error("Document file cleanup failed:", error);
        }
      });
    }

    return response.status(204).end();
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Document deletion failed:", error);
    return response.status(500).json({
      error: "The document could not be deleted. Please try again.",
    });
  } finally {
    client.release();
  }
}

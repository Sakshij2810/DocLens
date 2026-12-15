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

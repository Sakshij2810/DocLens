// backend/api/src/middleware/upload-pdf.ts	-> Handles and validates PDF uploads before they reach the document controller.

import multer from "multer";
import type { NextFunction, Request, Response } from "express";

export const MAX_PDF_SIZE = 20 * 1024 * 1024;

// Multer is Express middleware that handles multipart/form-data, which is commonly used for file uploads. It makes the uploaded file available through request.file.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_SIZE,
    files: 1,
    fields: 0,
  },
  fileFilter: (_request, file, callback) => {
    if (file.mimetype !== "application/pdf") {
      callback(new Error("Only PDF files are accepted."));
      return;
    }

    callback(null, true);
  },
});

// This middleware validates the upload format and size; it does not authenticate the user, save the PDF permanently, extract its text, or create ingestion jobs. Those responsibilities belong elsewhere in the application.
export function receivePdf(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  upload.single("file")(request, response, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      response.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        error:
          error.code === "LIMIT_FILE_SIZE"
            ? "PDF must be 20 MB or smaller."
            : "Upload must contain exactly one PDF file.",
      });
      return;
    }

    if (error) {
      response.status(415).json({
        error:
          error instanceof Error ? error.message : "Could not receive the PDF.",
      });
      return;
    }

    next();
  });
}

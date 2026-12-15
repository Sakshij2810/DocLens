// backend/api/src/routes/documents.routes.ts ->	Defines document upload and management endpoints.

import { Router } from "express";
import {
  downloadDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  uploadDocument,
} from "../controllers/documents.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { receivePdf } from "../middleware/upload-pdf.js";

const router = Router();

router.use(requireAuth);

router.post("/", receivePdf, uploadDocument);
router.get("/", listDocuments);
router.get("/:id/file", downloadDocument);
router.delete("/:id", deleteDocument);
router.get("/:id", getDocument);

export default router;

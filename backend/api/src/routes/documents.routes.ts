import { Router } from "express";
import {
  downloadDocument,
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
router.get("/:id", getDocument);

export default router;

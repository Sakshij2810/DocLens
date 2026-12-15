// backend/api/src/routes/chat.routes.ts ->	Defines chat and question-answering endpoints.

import { Router } from "express";
import { askQuestion } from "../controllers/chat.controller.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);
router.post("/ask", askQuestion);

export default router;

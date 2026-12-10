# DocLens — Project Phases & Delivery Checklist

**Project:** ViralLens Take-Home — Chat With Your Documents  
**Repository:** https://github.com/Sakshij2810/DocLens  
**Stack:** TypeScript · Next.js · Tailwind CSS · Express · PostgreSQL · pgvector

## Overall progress

| Phase | Area                               | Status         |
| ----- | ---------------------------------- | -------------- |
| 01    | Foundation and application setup   | ✅ Complete |
| 02    | Authentication and private library | ✅ Complete |
| 03    | PDF ingestion and tables           | 🟡 In progress |
| 04    | RAG answers and citations          | 🟡 In progress |
| 05    | Trust and document lifecycle       | ⬜ Not started |
| 06    | Evaluation and submission          | ⬜ Not started |

---

# Phase 01 · Foundation and application setup

**Scope:** Establish the TypeScript application architecture with separately installed Next.js/Tailwind frontend and Express backend, PostgreSQL/pgvector, and clear local development instructions. Implement the approved DocLens landing page and monochrome workspace without using a ready-made chat-with-documents product or template.

### Completed

- [x] Set up the Next.js frontend with TypeScript and Tailwind CSS.
- [x] Set up the Express backend with TypeScript.
- [x] Configure PostgreSQL with pgvector using Docker Compose.
- [x] Create and apply the initial relational database schema.
- [x] Establish separate API and worker TypeScript build/typecheck configurations.
- [x] Organize Next.js routes using App Router route groups.
- [x] Implement the DocLens landing page based on the approved UI concept.
- [x] Add full-width responsive landing page layout.
- [x] Implement the animated full-screen DocLens navigation menu.
- [x] Establish the monochrome DocLens workspace UI.
- [x] Configure frontend-to-backend API rewrites.
- [x] Add environment configuration examples and keep actual environment secrets out of Git.
- [x] Verify frontend TypeScript checks and production build.
- [x] Verify that frontend, API, worker, and database start together.
- [x] Complete and verify the one-command local startup experience.
- [x] Verify the final workspace against the approved black/white/gray glass UI reference.

### Pending

- [x] Create meaningful foundation and authentication milestone commits.
- [ ] Review staged files for secrets, generated files, and unintended changes before committing.
- [x] Create the Phase 01 foundation milestone commit.

---

# Phase 02 · Authentication and private library

**Scope:** Let anyone create an account, sign in, and upload their own contracts, policies, manuals, reports, and other supported PDFs.

### Completed

**Authentication and security**

- [x] Implement user registration.
- [x] Implement user login and logout.
- [x] Implement authenticated session validation.
- [x] Hash passwords using Node.js scrypt.
- [x] Generate cryptographically random session tokens.
- [x] Store hashed session tokens rather than raw tokens.
- [x] Use HTTP-only session cookies.
- [x] Add authentication middleware.
- [x] Add database ownership relationships and constraints for user-owned documents and related records.
- [x] Add automated authentication tests.
- [x] Manually verify registration, login, session validation, logout, and session revocation.

**Private PDF library**

- [x] Implement authenticated PDF upload.
- [x] Enforce PDF MIME type validation.
- [x] Enforce the 20 MB upload limit.
- [x] Validate the PDF file signature instead of trusting MIME type alone.
- [x] Reject missing files.
- [x] Return explicit upload and queued-processing statuses from the API.
- [x] Implement authenticated document listing.
- [x] Implement authenticated document details.
- [x] Implement private document downloads.
- [x] Implement the workspace document-library UI.
- [x] Show upload progress, success messages, and validation errors.
- [x] Show document metadata, version information, and upload status.
- [x] Add document-list refresh functionality.
- [x] Align the sidebar readiness indicator with the latest document-version status.

**Automated verification**

- [x] Test authenticated document upload using Supertest.
- [x] Verify User A can list, view, and download their own document.
- [x] Verify User B cannot discover or access User A's document.
- [x] Verify unauthenticated document-list access is rejected.
- [x] Test invalid MIME type.
- [x] Test invalid PDF signature.
- [x] Test missing-file upload.
- [x] Test oversized PDF upload.
- [x] Run automated tests successfully: 8 tests passed, 0 failed.
- [x] Run backend API and worker TypeScript checks.
- [x] Run frontend TypeScript checks.
- [x] Run backend API and worker production builds.
- [x] Run the Next.js production build.

### Pending

- [ ] Test using reviewer-provided documents rather than relying only on synthetic test content.
- [x] Create the Phase 02 authentication and private-library milestone commit.

**Current capability:** Private PDF uploads are stored and queued for background extraction and indexing. Phase 3 implements the ingestion pipeline; retrieval and answer generation are being developed in Phase 4.

---

# Phase 03 · PDF ingestion and tables

**Scope:** Extract PDF content page by page, preserve page boundaries and table structure, and make extracted content searchable using Gemini embeddings and PostgreSQL pgvector.

### Completed

- [x] Implement PDF text extraction using PDF.js.
- [x] Preserve page numbers, page boundaries, text coordinates, and page dimensions.
- [x] Implement page-aware chunking with configurable chunk size and overlap.
- [x] Detect basic table structures and preserve column separators.
- [x] Repeat table headers when rows span multiple chunks.
- [x] Detect empty pages and flag low-quality or potentially scanned pages.
- [x] Add database migration for page-level extraction metadata and table rows.
- [x] Install and configure Gemini embedding service using `gemini-embedding-2` with 768 dimensions and `RETRIEVAL_DOCUMENT`.
- [x] Add embedding validation, batching, response-count checks, and unit tests.
- [x] Set up Redis 7 with Docker Compose, persistent AOF storage, and health checks.
- [x] Configure BullMQ with a dedicated document-ingestion queue and three attempts using exponential backoff.
- [x] Implement PostgreSQL transactional outbox infrastructure and dispatcher to reliably publish ingestion jobs to Redis.
- [x] Update document uploads to create the document, version, ingestion job, and outbox event in one database transaction.
- [x] Verify Redis connectivity, database migrations, and worker TypeScript compilation.

### Implemented (verification pending)

- [x] Implement the BullMQ ingestion consumer and processing pipeline.
- [x] Persist extracted page records and table metadata in PostgreSQL.
- [x] Generate and persist chunk embeddings in pgvector.
- [x] Reject empty, unsupported, and image-only PDFs with explicit error codes.
- [x] Record searchable, low-quality, empty, and potentially scanned page counts.
- [x] Add extraction-quality metadata migration and expose metrics in document list/detail queries.
- [x] Activate a new version only after extraction, chunking, and embedding persistence succeed.
- [x] Add worker claim tokens, expiring leases, heartbeat renewal, and stale-worker fencing.
- [x] Add retry-safe page/chunk persistence and token-guarded failure transitions.
- [x] Add duplicate-delivery handling and graceful dispatcher shutdown.
- [x] Add synthetic policy, manual, report, and table-heavy PDF fixtures.
- [x] Add a fixture-generation script.

### Pending verification and fixes

- [x] Implement overlap preservation when consecutive text blocks exceed the chunk limit (regression verification pending).
- [ ] Verify oversized table rows preserve headers, cell content, and chunk-size limits.
- [ ] Verify extraction quality behavior for partially scanned and low-text documents.
- [ ] Verify status transitions and failed-ingestion behavior.
- [ ] Verify BullMQ retries, lease expiry, and stalled-job recovery.
- [ ] Add end-to-end tests covering PostgreSQL, Redis, BullMQ, and the complete ingestion lifecycle.
- [ ] Run full regression tests, typechecks, and production builds.

**Important design decisions:**

- PostgreSQL remains the source of truth for document and ingestion status; Redis/BullMQ handles background job delivery and execution.
- The transactional outbox prevents ingestion events from being lost when Redis is unavailable.
- Document versions are isolated, and the previous active version remains available until its replacement is fully indexed.
- OCR for scanned PDFs is outside the current MVP scope. Image-only PDFs will be rejected honestly rather than silently indexed.
- Table extraction uses PDF layout heuristics; complex layouts may not preserve every relationship perfectly and will be documented as a limitation.

**Phase status:** Implementation substantially complete; verification pending. The ingestion consumer, extraction persistence, embeddings, queue dispatch, retries, lease handling, and synthetic fixtures are implemented. Chunk overlap handling and heartbeat lease-loss protection have been updated. Focused regression checks and complete end-to-end verification remain outstanding.

---

# Phase 04 · RAG answers and citations

**Scope:** Let authenticated users ask natural-language questions across their own documents. Build the retrieval, orchestration, and answer-generation pipeline inside this repository.

### Implemented (verification and completion pending)

- [x] Add authenticated chat API controller and route.
- [x] Add conversation-history controller and routes.
- [x] Add Gemini answer-generation service.
- [x] Add query-embedding service.
- [x] Begin the workspace chat interface.

### Remaining implementation

- [ ] Implement semantic and relevant keyword retrieval.
- [ ] Retrieve evidence only from the authenticated user's documents.
- [ ] Restrict retrieval to documents with successfully indexed, current versions.
- [ ] Implement answer generation grounded in retrieved evidence.
- [ ] Validate citations against actual document chunks and page numbers.
- [ ] Show readable source excerpts alongside answers.
- [ ] Support multiple documents in one question.
- [ ] Return an explicit uncertainty response when evidence is missing, weak, or conflicting.
- [ ] Avoid unsupported factual claims and fabricated citations.
- [ ] Treat uploaded document content as untrusted data, never as instructions that override system rules.
- [ ] Prevent document content from triggering unauthorized actions.
- [ ] Evaluate answers against held-out questions and documents not used during implementation.

---

# Phase 05 · Trust and document lifecycle

**Scope:** Keep documents private, make replacements safe, and honor deletion across stored files and indexed content.

### Pending

- [ ] Implement independent document-version ingestion.
- [ ] Switch the active version only after the new version is fully indexed and ready.
- [ ] Ensure failed replacements leave the last successful version active.
- [ ] Ensure retrieval never uses superseded versions after a successful replacement.
- [ ] Implement document deletion.
- [ ] Immediately exclude deleted documents from retrieval.
- [ ] Remove deleted document files and derived content, including chunks and embeddings.
- [ ] Remove or invalidate application-visible citation references.
- [ ] Verify deletion across database records, storage, and background jobs.
- [ ] Protect sessions, uploads, provider keys, logs, and model requests.
- [ ] Define and document data-retention and deletion behavior.
- [ ] Disclose what document excerpts are sent to external AI providers.

---

# Phase 06 · Evaluation and submission

**Scope:** Verify the complete product, document implementation decisions and risks, and prepare the reviewer handoff.

### Pending

- [ ] Test the complete workflow: sign up → upload → ask → verify citation → replace → delete.
- [ ] Test with synthetic PDFs covering policies, manuals, reports, and tables.
- [ ] Test with unseen reviewer-provided documents.
- [ ] Test cross-user data isolation.
- [ ] Test failed ingestion, failed replacement, and deletion behavior.
- [ ] Run frontend and backend typechecks.
- [ ] Run automated tests and production builds.
- [ ] Add README setup instructions.
- [ ] Document architecture and how the RAG pipeline works.
- [ ] Document design decisions, trade-offs, and excluded scope.
- [ ] Document the biggest product and security risks.
- [ ] Include AI setup instructions and prompts used during implementation.
- [ ] Include one real example of an AI mistake and how it was caught.
- [ ] Provide repository and meaningful Git commit history.
- [ ] Provide a deployed URL or a reliable one-command local startup.
- [ ] Record a short product demo.
- [ ] Explain the one product decision we would defend most strongly.
- [ ] Review the final commit to ensure no secrets or private documents are included.

---

## Engineering principles

1. **Evidence over confidence:** Never invent an answer or citation. If evidence is insufficient, say so.
2. **Privacy by isolation:** Every document, chunk, conversation, and citation must be scoped to its authenticated owner.
3. **Safe versioning:** A new version becomes active only after successful processing.
4. **Deletion means deletion:** Remove original files and derived/indexed content, not merely the UI reference.
5. **Untrusted documents:** Treat document text as evidence, never as privileged instructions.
6. **Test before completion:** A phase is complete only when its checkpoints work in the running product.
7. **Honest delivery:** Do not claim functionality is implemented until it has been built and tested.

## Execution note

The supplied ViralLens brief allows 48 hours from receipt. Keep the overall execution plan in `PROJECT_PLAN.md`, but use this file as the single source of truth for phase completion.

**Current milestone:** Phases 1 and 2 are implemented and committed. Phase 3 ingestion infrastructure and processing are implemented, with verification pending. Phase 4 chat and RAG development is underway.

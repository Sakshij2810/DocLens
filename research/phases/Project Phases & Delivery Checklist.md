# DocLens — Project Phases & Delivery Checklist

**Project:** ViralLens Take-Home — Chat With Your Documents  
**Repository:** https://github.com/Sakshij2810/DocLens  
**Stack:** TypeScript · Next.js · Tailwind CSS · Express · PostgreSQL · pgvector

## Overall progress

| Phase | Area                               | Status         |
| ----- | ---------------------------------- | -------------- |
| 01    | Foundation and application setup   | 🟡 In progress |
| 02    | Authentication and private library | 🟡 In progress |
| 03    | PDF ingestion and tables           | ⬜ Not started |
| 04    | RAG answers and citations          | ⬜ Not started |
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

- [ ] Maintain meaningful Git commits at tested milestones.
- [ ] Review staged files for secrets, generated files, and unintended changes before committing.
- [ ] Create the Phase 01 milestone commit.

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
- [ ] Create the Phase 02 milestone commit.

**Current limitation:** PDF uploads are stored privately and queued. Actual PDF extraction, indexing, and document search are not active yet. The worker currently has no ingestion pipeline.

---

# Phase 03 · PDF ingestion and tables

**Scope:** Extract PDF content page by page, preserve page boundaries and as much table structure as possible, and make extracted content searchable.

### Pending

- [ ] Implement PDF text extraction.
- [ ] Preserve page numbers and page boundaries.
- [ ] Chunk long PDFs without losing source-page metadata.
- [ ] Preserve table headers and rows where extraction permits.
- [ ] Detect and flag poor extraction quality.
- [ ] Detect scanned/image-only PDFs and report the limitation honestly.
- [ ] Prevent empty or unsupported documents from being silently indexed.
- [ ] Implement background ingestion jobs and retry handling.
- [ ] Generate and persist embeddings.
- [ ] Test synthetic policies, manuals, reports, and table-heavy PDFs.
- [ ] Update document and version statuses as ingestion progresses.
- [ ] Verify that failed ingestion jobs do not produce falsely ready documents.

---

# Phase 04 · RAG answers and citations

**Scope:** Let authenticated users ask natural-language questions across their own documents. Build the retrieval, orchestration, and answer-generation pipeline inside this repository.

### Pending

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

**Current milestone:** Application foundation, authentication, private PDF upload, document listing, and private downloads are implemented and verified. The next major milestone is PDF extraction, background ingestion, and table-aware chunking.

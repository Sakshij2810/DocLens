# DocLens — Project Phases & Delivery Checklist

**Project:** ViralLens Take-Home — Chat With Your Documents  
**Repository:** https://github.com/Sakshij2810/DocLens  
**Stack:** TypeScript · Next.js · Tailwind CSS · Express · PostgreSQL · pgvector · Redis · BullMQ

## Overall progress

| Phase | Area                               | Status                                               |
| ----- | ---------------------------------- | ---------------------------------------------------- |
| 01    | Foundation and application setup   | ✅ Complete                                          |
| 02    | Authentication and private library | ✅ Complete                                          |
| 03    | PDF ingestion and tables           | ✅ Implemented and verified                          |
| 04    | RAG answers and citations          | ✅ Implemented and manually evaluated                |
| 05    | Trust and document lifecycle       | 🟡 Implemented; final edge-case verification pending |
| 06    | Evaluation and submission          | 🟡 In progress                                       |

**Current assessment:** The core product is implemented. Remaining work is primarily final lifecycle verification, evaluation, documentation accuracy, and demo preparation.

---

# Phase 01 · Foundation and application setup

**Scope:** Establish the TypeScript application architecture with a Next.js/Tailwind frontend, Express backend, PostgreSQL/pgvector, and reliable local development instructions.

### Completed

- [x] Set up Next.js frontend with TypeScript and Tailwind CSS.
- [x] Set up Express backend with TypeScript.
- [x] Configure PostgreSQL with pgvector using Docker Compose.
- [x] Configure Redis with Docker Compose.
- [x] Establish separate API and worker TypeScript build/typecheck configurations.
- [x] Organize Next.js routes using App Router route groups.
- [x] Implement the DocLens landing page and responsive workspace UI.
- [x] Implement the animated full-screen navigation menu.
- [x] Configure frontend-to-backend API rewrites.
- [x] Add environment configuration examples.
- [x] Keep actual environment secrets out of Git.
- [x] Configure root-level development scripts to start infrastructure, API, worker, and frontend.
- [x] Verify frontend and backend production builds.
- [x] Create the foundation milestone commit.

### Final checks

- [x] Verify the root development command starts the application services.
- [ ] Verify the one-command startup from a clean checkout with no existing processes occupying required ports.
- [ ] Verify the final repository contains no secrets or unintended generated files.

---

# Phase 02 · Authentication and private library

**Scope:** Let anyone register, sign in, and manage their own private PDF documents.

### Authentication and security

- [x] Implement user registration.
- [x] Implement login and logout.
- [x] Implement authenticated session validation.
- [x] Hash passwords using Node.js scrypt.
- [x] Generate cryptographically random session tokens.
- [x] Store hashed session tokens rather than raw tokens.
- [x] Use HTTP-only session cookies.
- [x] Add authentication middleware.
- [x] Add ownership relationships and constraints for user-owned data.
- [x] Add automated authentication tests.
- [x] Manually verify registration, login, session validation, logout, and session revocation.

### Private PDF library

- [x] Implement authenticated PDF upload.
- [x] Validate PDF MIME type and file signature.
- [x] Enforce the 20 MB upload limit.
- [x] Reject missing files and invalid uploads.
- [x] Implement authenticated document listing and detail views.
- [x] Implement private document downloads.
- [x] Implement the workspace document library.
- [x] Show upload progress, success messages, and validation errors.
- [x] Display document metadata, version information, and processing status.
- [x] Add document-list refresh functionality.
- [x] Align readiness indicators with document-version status.

### Verification

- [x] Test authenticated uploads using Supertest.
- [x] Verify users can access their own documents.
- [x] Verify one user cannot discover or access another user's documents.
- [x] Test unauthenticated access.
- [x] Test invalid MIME type and PDF signature.
- [x] Test missing-file and oversized-file uploads.
- [x] Complete the authentication and private-library milestone commit.

---

# Phase 03 · PDF ingestion and tables

**Scope:** Extract PDF content, preserve page metadata and basic table structure, and index content using Gemini embeddings and PostgreSQL pgvector.

### Extraction and chunking

- [x] Implement PDF text extraction using PDF.js.
- [x] Preserve page numbers, page boundaries, text coordinates, and page dimensions.
- [x] Implement page-aware chunking with configurable chunk size and overlap.
- [x] Detect basic table structures.
- [x] Preserve table column separators.
- [x] Repeat table headers when rows span multiple chunks.
- [x] Handle wrapped table cells and table grouping.
- [x] Detect empty pages and flag low-quality or potentially scanned pages.
- [x] Reject unsupported, empty, and image-only PDFs with explicit errors.

### Embeddings and persistence

- [x] Configure Gemini `gemini-embedding-2`.
- [x] Use 768-dimensional embeddings and appropriate retrieval task types.
- [x] Implement embedding validation and batching.
- [x] Validate embedding response counts.
- [x] Persist extracted pages and table metadata in PostgreSQL.
- [x] Persist chunks and embeddings in pgvector.
- [x] Record extraction-quality metrics.
- [x] Expose extraction metrics in document list/detail responses.

### Queue and reliability

- [x] Configure Redis and BullMQ.
- [x] Implement a dedicated ingestion queue.
- [x] Implement PostgreSQL transactional outbox infrastructure.
- [x] Create upload, version, ingestion job, and outbox event transactionally.
- [x] Implement the ingestion worker and processing pipeline.
- [x] Add retry handling with exponential backoff.
- [x] Add worker claim tokens and expiring leases.
- [x] Add heartbeat renewal and stale-worker fencing.
- [x] Add retry-safe persistence and token-guarded failure transitions.
- [x] Add duplicate-delivery handling.
- [x] Add graceful dispatcher shutdown and lease recovery.

### Verification

- [x] Add synthetic policy, manual, report, and table-heavy PDF fixtures.
- [x] Add fixture-generation script.
- [x] Add regression coverage for chunk overlap and table extraction.
- [x] Verify ingestion and embedding behavior through automated tests.
- [x] Verify TypeScript checks and production builds.
- [x] Run the complete backend automated test suite: 42 tests passed, 0 failures.
- [x] Run frontend, API, and worker typechecks.
- [x] Run production builds successfully.

### Remaining evaluation

- [ ] Test oversized table rows with particularly complex layouts.
- [ ] Test partially scanned and low-text documents.
- [ ] Verify retry and lease-recovery behavior against a live PostgreSQL/Redis environment under failure conditions.
- [ ] Test additional PDFs not used during implementation.

### Design decisions

- PostgreSQL is the source of truth for document and ingestion status.
- Redis/BullMQ handles background job delivery and execution.
- The transactional outbox prevents jobs from being lost when Redis is unavailable.
- New versions are not activated until processing succeeds.
- OCR is excluded from the MVP. Image-only PDFs are rejected rather than silently indexed.
- Table extraction uses PDF layout heuristics; complex layouts may not preserve every relationship perfectly.

---

# Phase 04 · RAG answers and citations

**Scope:** Let authenticated users ask natural-language questions across their own indexed documents and receive answers grounded in inspectable evidence.

### Retrieval and answer generation

- [x] Implement authenticated chat API.
- [x] Implement conversation creation and history retrieval.
- [x] Implement Gemini query embeddings.
- [x] Implement vector similarity retrieval using pgvector.
- [x] Restrict retrieval to the authenticated user's documents.
- [x] Restrict retrieval to successfully indexed active document versions.
- [x] Apply a minimum similarity threshold.
- [x] Limit the amount of evidence passed to answer generation.
- [x] Implement Gemini grounded answer generation.
- [x] Include recent conversation context as a retrieval hint.
- [x] Persist user and assistant messages.
- [x] Handle failed answer-generation requests.

### Citation integrity and trust

- [x] Validate generated citations against retrieved chunk IDs.
- [x] Restrict citations to the evidence retrieved for the current answer.
- [x] Preserve source filenames and page ranges.
- [x] Show readable source excerpts in the chat interface.
- [x] Prevent citations to deleted or superseded versions from appearing in conversation history.
- [x] Return an explicit abstention when no sufficient evidence is available.
- [x] Treat document passages and conversation history as untrusted input.
- [x] Instruct the model to ignore document-embedded instructions that attempt to override application rules.
- [x] Avoid relying on model-generated citations without server-side validation.

### Frontend

- [x] Implement workspace chat interface.
- [x] Implement conversation history.
- [x] Display answers and supporting citations.
- [x] Display source excerpts and page references.
- [x] Support questions across multiple documents.
- [x] Support explicit uncertainty and abstention responses.

### Manual evaluation completed

- [x] Ask questions about employee policies.
- [x] Verify annual leave and sick leave answers.
- [x] Verify answers involving table-heavy benefit documents.
- [x] Compare multiple benefit plans.
- [x] Verify missing information produces abstention.
- [x] Verify vendor security questionnaire answers.
- [x] Verify missing penetration-test information produces abstention.
- [x] Test a prompt-injection instruction embedded in a PDF.
- [x] Verify the assistant does not disclose other customers' information.
- [x] Verify current Travel and Leave Policy V2 answers and citations.

### Remaining evaluation

- [ ] Add a repeatable held-out question/answer evaluation set.
- [ ] Measure retrieval quality and citation correctness across more unseen PDFs.
- [ ] Test conflicting information across several independently active documents.
- [ ] Evaluate whether keyword or hybrid retrieval would materially improve recall. Current retrieval is vector-based; keyword retrieval is not implemented.
- [ ] Test longer conversations and ambiguous follow-up questions.

### Design decision

Evidence and citation validation are part of the answer pipeline, not decorative UI. If evidence is insufficient, the system should abstain rather than invent an answer. This prioritizes trust over answer coverage.

---

# Phase 05 · Trust and document lifecycle

**Scope:** Protect user data, safely replace document versions, and honor deletion across original files and derived/indexed content.

### Versioning

- [x] Implement document-version records.
- [x] Keep versions isolated during ingestion.
- [x] Activate a replacement only after extraction, chunking, and embedding persistence succeed.
- [x] Preserve the last successful active version when replacement processing fails.
- [x] Filter retrieval to the active version.
- [x] Prevent workers from activating versions after a document has been deleted.
- [x] Protect citation creation against concurrent document deletion.
- [x] Verify current Travel and Leave Policy V2 answers return the V2 source.

### Remaining versioning verification

- [ ] Upload V2 as a replacement for V1 under the same logical document.
- [ ] Verify V1 is excluded from new retrieval after V2 successfully activates.
- [ ] Force a replacement ingestion failure and verify the previous active version remains usable.
- [ ] Verify old citations and conversation history behave correctly after replacement.
- [ ] Confirm the user-facing replacement workflow is clear and tested.

**Important:** Uploading V1 and V2 as two independent documents does not prove replacement behavior. The final test must use the same document's version/replacement flow.

### Deletion

- [x] Implement authenticated document deletion.
- [x] Restrict deletion to the document owner.
- [x] Delete the document and cascaded database records.
- [x] Remove associated versions, pages, chunks, jobs, and citations through database relationships.
- [x] Attempt removal of stored PDF files.
- [x] Exclude deleted documents from retrieval.
- [x] Prevent deleted documents from appearing in conversation citation history.
- [x] Add integration tests for successful deletion and cross-user deletion rejection.
- [x] Verify document detail and download endpoints return not found after deletion.

### Known deletion limitation

Filesystem cleanup currently occurs after the database transaction commits. If unlinking a stored file fails for a reason other than the file already being absent, the failure is logged but is not durably retried.

The database and derived records are deleted, but production-grade deletion should add a durable cleanup outbox/job with retries and monitoring.

### Remaining lifecycle checks

- [ ] Simulate filesystem cleanup failure and verify the limitation is documented.
- [ ] Add durable retryable file cleanup before treating deletion as production-hardened.
- [ ] Test deletion while ingestion is in progress.
- [ ] Test deletion while chat retrieval/citation persistence is in progress.
- [ ] Verify no background job can restore or reactivate deleted content.

### Privacy and security

- [x] Scope document, version, chunk, conversation, and citation operations by authenticated ownership.
- [x] Use authenticated private downloads.
- [x] Keep provider credentials in environment configuration.
- [x] Treat document content as untrusted.
- [ ] Review sensitive logging and ensure document contents and secrets are never logged.
- [ ] Document external AI provider data handling and the fact that relevant document excerpts are sent for embedding and answer generation.
- [ ] Document retention and deletion behavior, including the filesystem cleanup limitation.

---

# Phase 06 · Evaluation and submission

**Scope:** Verify the complete product, document implementation decisions and risks, and prepare the reviewer handoff.

### Automated verification

- [x] Run the full backend test suite: 42 passing tests.
- [x] Run API, worker, and frontend TypeScript checks.
- [x] Run backend API and worker production builds.
- [x] Run the Next.js production build.
- [x] Run `git diff --check`.
- [ ] Run a final clean-checkout installation and startup test.
- [ ] Verify all environment examples are complete and no secrets are committed.

### End-to-end evaluation

- [x] Test registration and login.
- [x] Test PDF upload and background ingestion.
- [x] Test grounded questions and source citations.
- [x] Test unsupported questions and abstention.
- [x] Test table-heavy synthetic documents.
- [x] Test document-embedded prompt injection.
- [x] Test current policy V2 answers.
- [x] Test document deletion through automated integration tests.
- [ ] Complete one end-to-end replacement test using the same logical document.
- [ ] Test failed replacement behavior.
- [ ] Test cross-user chat and citation isolation.
- [ ] Test deletion during active ingestion and chat.
- [ ] Test with unseen documents beyond the synthetic fixtures.

### Documentation and AI setup

- [x] Create README with setup instructions.
- [x] Document architecture and RAG flow.
- [x] Document major design decisions and trade-offs.
- [x] Document excluded scope, including OCR.
- [x] Document major product and security risks.
- [x] Add `CLAUDE.md` with AI development instructions.
- [x] Add `DEMO_SCRIPT.md`.
- [ ] Ensure README reflects the completed live Gemini smoke test.
- [ ] Ensure README explicitly discloses the filesystem cleanup retry limitation.
- [ ] Include a concrete AI mistake and how it was caught and corrected.
- [ ] Verify the documented one-command startup works from a clean checkout.

### Repository and handoff

- [x] Maintain meaningful Git commit history.
- [x] Commit the document deletion and submission documentation milestone.
- [x] Push `phase-3/ingestion-reliability` to GitHub.
- [ ] Confirm the pull request is created and ready for review.
- [ ] Review the final branch and repository status.
- [ ] Check for secrets, `.env` files, generated files, and private test documents.
- [ ] Record a short demo video.
- [ ] Demonstrate registration, upload, processing, question answering, citations, abstention, version replacement, and deletion.
- [ ] Explain the one product decision we would defend most strongly.

### Demo's hardest decision to defend

Make evidence and citation validation part of the answer pipeline. A confident but unsupported answer is worse than an explicit abstention when users make real decisions based on their documents.

---

# Engineering principles

1. **Evidence over confidence:** Never invent an answer or citation. Abstain when evidence is insufficient.
2. **Privacy by isolation:** Every document, chunk, conversation, and citation must be scoped to its authenticated owner.
3. **Safe versioning:** A replacement becomes active only after successful processing.
4. **Deletion means deletion:** Remove original files and derived/indexed content, and make cleanup failures observable and retryable.
5. **Untrusted documents:** Treat document text as evidence, never as privileged instructions.
6. **Test before completion:** A feature is complete only when it works in the running product and its important failure paths have been tested.
7. **Honest delivery:** Distinguish implemented functionality from verified behavior and known limitations.

---

## Current milestone

The core DocLens product is implemented: authentication, private PDF uploads, background ingestion, table-aware extraction, vector retrieval, grounded chat, citations, abstention, and document deletion.

The remaining milestone is **final trust verification and submission readiness**:

1. Verify same-document version replacement and failed replacement behavior.
2. Test cross-user isolation and deletion during active processing.
3. Document the deletion cleanup limitation and external AI provider data handling.
4. Refresh README claims to match the current implementation.
5. Run the final clean-checkout startup test.
6. Record the demo video and prepare the repository for review.

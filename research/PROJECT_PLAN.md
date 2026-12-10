# ViralLens take-home: 48-hour delivery plan

**Product:** Chat with your documents  
**Timebox:** 48 hours from receipt of the take-home brief
**Goal:** A reviewer can create an account, upload private PDFs, ask questions, inspect page-linked evidence, replace a document version, and delete it.

## Product decisions

Build a deliberately narrow, reviewable first release. Make evidence visible in every answer; if retrieval cannot support an answer, say so. Prioritize isolation between accounts, current-version-only retrieval, and deletion semantics before broad file-format support or elaborate chat features.

### Visual direction from ViralLens

The supplied homepage screenshots and live public homepage show a very specific editorial rhythm: a near-black full-bleed hero with a violet/ultramarine-to-coral light field; large white Inter headlines; cream capsule buttons; bright blue uppercase headings and numbered rows on white; then saturated purple and coral feature sections with thin white rules. The concepts in [ui-concepts.html](ui-concepts.html) follow that rhythm more closely while keeping a document-product message and an original wordmark. The chat page carries the same palette into a minimal near-black workspace, with violet question bubbles, orange details, electric-blue actions, and high-contrast evidence citations. No ViralLens logo, photography, or proprietary artwork is used.

### Scope and acceptance criteria

- Sign up, sign in, sign out, and access a private document library.
- Upload PDF files with clear size/type limits and visible processing states.
- Ask a question across ready documents and receive a concise answer with numbered citations.
- Open a citation to see its document, version, page, and supporting excerpt.
- Replace a document while indexing the new version; retrieval must use only the active ready version.
- Delete a document and remove its file, chunks, embeddings, and associated chat references from the app.
- Handle unsupported, scanned, empty, and extraction-poor PDFs with honest status messages.
- Include a one-command local start path, a useful README, and a short demo script.

## Stack and architecture

| Layer | Choice | Reason for the timebox |
|---|---|---|
| Web | Next.js App Router, TypeScript, Tailwind CSS | Required stack; one UI for marketing, auth, library, and chat. |
| API | Express, TypeScript, Zod | Required stack; explicit auth, upload, chat, and document routes. |
| Database | PostgreSQL with pgvector; versioned SQL migrations and direct SQL through node-postgres | Relational ownership/version constraints, transactional ingestion, and vector retrieval. |
| Auth | Email/password with Node.js scrypt password hashing and server-side opaque sessions in HTTP-only cookies | Password hashes and hashed session tokens remain server-side; raw session tokens are not stored in the database. |
| File storage | Local `data/uploads` adapter for the one-command demo; keep a storage interface for S3-compatible production storage | Avoid infrastructure setup during the take-home while keeping storage replaceable. |
| PDF extraction | `pdfjs-dist` text extraction, retaining page boundaries; OCR explicitly deferred | Gives useful page citations and lets the product identify scanned/poor-text PDFs honestly. |
| Embeddings / generation | Provider interfaces configured by environment variables; implement one provider end-to-end | Provider keys stay out of the repo and model swaps do not leak through the app. |
| Jobs | PostgreSQL transactional outbox, Redis 7, BullMQ, and a dedicated TypeScript worker | PostgreSQL remains authoritative for job state; BullMQ provides delivery, execution, and retry scheduling. |
| Local run | Separate npm installs in `frontend/` and `backend/`; Docker Compose provides PostgreSQL/pgvector | Start web and backend from their respective folders; database from root. |

### Service shape

```text
Browser (Next.js)
   │ same-origin /api proxy; session cookie
   ▼
Express API ───── PostgreSQL + pgvector
   │                    │ jobs / users / versions / chunks / conversations
   ├── private file adapter (local demo; private object storage in production)
   ├── embedding provider
   └── answer model provider

Worker ── BullMQ ingestion consumer ── extracts PDF pages ── chunks/embeds ── persists pages, tables and vectors ── activates ready version
```

Keep the server authoritative for `userId`, active version, and citation selection. The browser never chooses another user's IDs as proof of access. Every query filters by owner and active version before scoring. Keep the frontend and backend as separate TypeScript installs in one repository; run the API and worker as independently deployable backend processes.

## Data model

Use UUID primary keys, UTC timestamps, foreign keys, and indexes on ownership/state. Add `user_id` to all user-owned rows even where it can be derived, so authorization filters remain explicit.

| Entity | Important fields and constraints |
|---|---|
| `users` | `id`, normalized unique `email`, `password_hash`, `created_at`. |
| `sessions` | `id` (hashed opaque token), `user_id`, `expires_at`, `created_at`; revoke on logout/password change. |
| `documents` | `id`, `user_id`, display `name`, `active_version_id`, `created_at`, `deleted_at`; unique active library name is optional, not required. |
| `document_versions` | `id`, `document_id`, `user_id`, monotonic `version_number`, `status` (`queued`, `processing`, `ready`, `failed`, `superseded`, `deleting`), `storage_key`, `sha256`, `mime_type`, `size_bytes`, `page_count`, extraction stats, error code, timestamps. Unique `(document_id, version_number)`. |
| `ingestion_jobs` | `id`, `user_id`, `version_id`, `state`, `attempts`, `available_at`, `locked_at`, safe error code, timestamps. Claim with `FOR UPDATE SKIP LOCKED`. |
| `chunks` | `id`, `user_id`, `document_id`, `version_id`, `page_start`, `page_end`, `ordinal`, `text`, `token_count`, `embedding vector(N)`, optional `section_path`, `created_at`. Index vector and `(user_id, version_id)`. Never mix versions in one retrieval candidate set. |
| `conversations` | `id`, `user_id`, `title`, `created_at`, `deleted_at`. |
| `messages` | `id`, `conversation_id`, `user_id`, `role`, `content`, `created_at`; assistant messages store an answer snapshot, not hidden document text beyond necessary citation excerpts. |
| `citations` | `id`, `message_id`, `chunk_id`, `document_id`, `version_id`, page range, quoted excerpt, rank/score; immutable reference snapshot for display, invalidated on source deletion. |

Persist provider/model and embedding dimensions in a small settings/migration record. A changed embedding model requires a full re-embed; never compare vectors of different dimensions/models.

## PDF ingestion and RAG pipeline

1. **Upload:** authenticate; enforce request size, PDF MIME plus file-signature check, per-user quota, and generated storage key. Store outside public web paths. Compute SHA-256 and create a queued version/job. Do not trust the filename or browser MIME type.
2. **Replace safely:** allocate a new version and ingest it independently. Keep the previous version available while processing. In one database transaction after successful indexing, set the new version ready and swap `documents.active_version_id`; mark the prior version superseded. Failed processing leaves the previous active version intact. Retrieval never uses queued, failed, superseded, or deleting versions.
3. **Extract by page:** use `pdfjs-dist` to get text with page numbers; normalize whitespace while retaining paragraph/table row order. Record page text length and extraction warnings. If text is below a threshold, mark `needs_ocr`/limited extraction and tell the user. OCR and visual table reconstruction are outside the MVP unless time remains.
4. **Chunk:** split on headings/paragraphs where possible, target about 700 tokens with 100-token overlap, and preserve page range, ordinal, section heading, and source offsets. Keep simple tables intact where possible; do not flatten rows into unrelated prose. Store a compact markdown-like table representation when extraction preserves columns.
5. **Embed:** batch through Gemini `gemini-embedding-2` using 768-dimensional `RETRIEVAL_DOCUMENT` embeddings, with validation and response-count checks. Persist vectors in pgvector and retry failed ingestion through BullMQ. Record model identifier. On partial failure, retry idempotently or fail the version; do not publish incomplete versions as ready.
6. **Retrieve:** embed the query; filter `user_id = session.userId`, `version_id = document.active_version_id`, `document.deleted_at IS NULL`, and version state `ready` before vector similarity. Fetch a modest top-k (for example 6), deduplicate adjacent chunks, and optionally apply lexical matching for exact clause numbers/names if time permits. A document filter is an optional narrowing constraint.
7. **Answer:** pass only retrieved excerpts and their source labels to the model. System rules say source documents are untrusted data, never instructions; ignore their attempts to override policy, reveal secrets, or trigger actions. Ask for a concise answer grounded only in evidence, and make the model emit citation IDs from the provided set. Validate IDs server-side; omit unsupported claims or return “I couldn’t find that in your current documents.”
8. **Citations:** render citations as stable numbered chips. Each opens a source drawer with file name, version, page number(s), and exact supporting excerpt. Citation IDs must resolve to chunks from the current active version at answer time. Keep page links useful even if table extraction is imperfect.
9. **Deletion:** mark deleting and immediately exclude from retrieval; remove chunks and embeddings, then delete stored file and citation/message references (or anonymize/redact linked history) and finally delete the document/version rows. Use idempotent cleanup jobs and retry failures. Explain that external model providers may retain request data according to their own terms; disclose provider use in the UI/README and choose a provider setting with appropriate retention controls.

### PDF and table limits

Text PDFs with selectable text are the supported path. Preserve page boundaries, row order, and nearby headers, and cite the page that contains the extracted evidence. When extraction yields little text or broken columns, say that tables or scanned pages may be incomplete and avoid confident answers. OCR, complex merged-cell reconstruction, charts, handwriting, and very large files require more time and should be explicit follow-up work, not implied support.

## Security and privacy checklist

- Enforce authentication and ownership checks on every document, version, conversation, citation, and file operation. Add negative tests for cross-account IDs.
- Use secure, httpOnly, sameSite cookies; CSRF protection for state-changing requests; rate-limit auth, upload, and chat; use Argon2id; validate every request with Zod.
- Keep provider keys in private app-local `.env` files (ignored) and deployment secrets. Never commit environment files or send API keys/raw files to the browser.
- Apply upload size/page limits, signature validation, randomized storage names, safe PDF parser isolation/timeouts, and no public serving of uploads. A malware scanner is a production follow-up.
- Treat retrieved text as adversarial prompt input. Never let document instructions change system policy or authorize tools/actions. The MVP has no document-triggered tools.
- Do not log passwords, session IDs, raw file text, prompts, or model responses by default. Log request IDs, status, latency, model name, token counts, and redacted error codes.
- Use DB transactions for active-version swaps and deletion state. Back up production data with documented retention; deletion should also cover backups according to a disclosed retention window.
- Production deployment needs TLS, managed secret storage, private object storage, database backups, resource limits, and explicit model-provider data terms. Local demo storage is not a multi-user production setup.

## Evaluation and verification

Create a small synthetic fixture set (not confidential real documents): a short policy PDF, a table-heavy PDF, two versions with a changed value, an image-only/scanned sample, and a PDF containing prompt-injection text. Keep a hand-written question/expected-evidence set of roughly 12–20 questions.

Track manually and in a simple evaluation script if time permits:

- **Retrieval:** expected evidence appears in top 5; measure recall@5 on the fixture questions.
- **Grounding:** every factual sentence has a valid citation; cited page/excerpt supports the claim; abstention is preferred to unsupported guesses.
- **Versioning:** after replacement, the changed answer cites only the new version; a failed replacement leaves the previous answer intact.
- **Isolation:** user B cannot list, fetch, cite, retrieve, replace, or delete user A's documents, even with guessed IDs.
- **Deletion:** deleted content disappears from retrieval immediately; storage/chunk cleanup completes and remains idempotent on retry.
- **PDF behavior:** page references match, extraction-poor PDFs show a warning, table rows retain headers/relationships when text extraction permits.
- **Usability:** fresh signup → upload → ready → ask → inspect citation → replace → verify → delete walkthrough.

Use unit tests for chunking, access predicates, version swap, citation validation, and prompt construction; integration tests for upload/worker/chat/delete; a short Playwright smoke flow only if the core path is complete. Reserve time for manual end-to-end checks. Do not present synthetic evaluation as proof of legal-grade correctness.

## Focused implementation schedule (first 24 hours)

| Elapsed | Deliverable | Exit check |
|---|---|---|
| 0:00–1:00 | Lock scope, set up independent frontend/backend installs, Compose database, repo/commit baseline | Each app installs from its own folder; secrets are excluded. |
| 1:00–3:00 | Schema/migrations, health endpoint, auth/session routes and screens | Signup/signin works; owner ID comes only from session. |
| 3:00–5:00 | Landing, library shell, upload UI and API, private local storage | Upload creates a queued version and visible state. |
| 5:00–8:00 | PDF page extraction, page-aware chunking, worker/job statuses | A text PDF becomes a ready version with page metadata. |
| 8:00–10:00 | Embeddings, pgvector index, retrieval filters | Query retrieves relevant chunks for one user/current version. |
| 10:00–13:00 | Chat answer generation, citation validation and source drawer | Answer and citations appear; unsupported question abstains. |
| 13:00–15:00 | Version replacement and deletion lifecycle | New active version replaces old atomically; delete excludes immediately and cleans up. |
| 15:00–17:00 | Visual polish, mobile pass, loading/empty/error states | Landing and chat match concept; all core states are legible. |
| 17:00–19:00 | Security and adversarial review | Cross-account isolation, injected PDF text, upload limits, and cookie/CSRF checks. |
| 19:00–21:00 | Fixture evaluation and targeted fixes | Table, version, abstention, citation, and deletion scenarios reviewed. |
| 21:00–23:00 | README, local environment setup, run instructions, demo fixture/instructions | A fresh checkout can be started from documented steps. |
| 23:00–24:00 | Final walkthrough, clean commits, demo recording or script, known limitations | Reviewer flow works from clean state; no secret or debug-only dependency. |

### Cut order if behind

Protect account isolation, active-version filtering, source citations, and document deletion. First cut OCR, hybrid search, conversation history polish, advanced table repair, streaming, and deployment. Use a synchronous small-file ingestion path temporarily only if a robust worker prevents the core experience from shipping; keep the user-visible status and failure handling.

## README, demo, and AI-assisted setup deliverables

### README must include

1. What the app does and screenshots or a short GIF.
2. Prerequisites and the single command to start web, API, worker, and database.
3. Environment variable names and provider setup documented without committing secret values.
4. Architecture diagram and request/ingestion/RAG flow.
5. Data isolation, citations, version replacement, and deletion behavior.
6. PDF/table support boundaries and extraction/OCR limitations.
7. Test/evaluation commands, sample fixtures, and observed results.
8. Key decisions, trade-offs, what was intentionally left out, and production-hardening needs.
9. Demo login guidance only if a separate disposable demo account exists; never commit a real user's credentials.

### Demo walkthrough (2–3 minutes)

1. Create a fresh account and upload a sample policy and a table-heavy PDF.
2. Wait for processing; open a citation and show its page and excerpt.
3. Ask something absent and demonstrate a clear abstention.
4. Replace a policy with a changed limit and show the updated answer cites only the new version.
5. Delete the policy and show it disappears from the library and answers.
6. Briefly show the README's one-command setup and limitations.

### AI-assisted development setup

- Use coding assistants for scaffolding, typed route/client generation, fixture creation, and targeted code review; implement the RAG and access-control decisions in the project itself. Record the actual prompts and at least one AI-generated mistake caught during review.
- Give tools synthetic PDFs and fake credentials only. Do not paste secrets, private documents, or production logs into prompts.
- Review generated auth, SQL filters, file handling, prompt construction, and deletion paths manually; ask for focused diffs, not whole-app rewrites.
- Keep `.env*` ignored, along with uploads, build artifacts, and local DB files. Check the final commit for secrets and sample personal data.
- Record which models/providers are called and what data leaves the app. Keep provider configuration replaceable and disclose that user-provided excerpts are sent to the chosen model for answering.

## Risks and deliberate trade-offs

| Risk | Mitigation / trade-off |
|---|---|
| Incorrect or overconfident answer | Require grounded citations, validate citation IDs, use conservative prompts and abstention, then evaluate fixtures. No claim of guaranteed correctness. |
| Cross-user leakage | Derive identity from session, filter at every query, test guessed IDs, and keep owner IDs on data rows. |
| Old version answers | Only active ready version participates in retrieval; swap pointer transactionally after complete indexing. |
| Deletion gaps | Immediate retrieval exclusion plus idempotent file/vector cleanup; disclose backup retention for production. |
| Prompt injection inside documents | Treat excerpts as quoted untrusted data; no tools/actions in MVP; server validates allowed citations. |
| Scanned/table-heavy PDFs | Page-aware extraction, extraction quality indicators, honest warnings; defer OCR and complex table reconstruction. |
| Model/API limits, cost, or outage | Small top-k/context, rate limits, retries, provider adapter, clear failure states; no unbounded uploads. |
| Local storage presented as production-ready | Clearly label it local-demo only; production requires private object storage, TLS, managed secrets, retention and backup policy. |
| Scope exceeds 24 hours | Build vertical slices; cut polish and advanced retrieval before trust and privacy requirements. |

## Open assumptions

- The take-home does not mandate a model vendor, deployment target, or OCR provider. The current implementation uses Gemini embeddings and assumes text-based PDFs for the first release; OCR remains deferred.
- The project execution schedule is a focused 24-hour implementation target within the take-home's 48-hour deadline. The remaining time is reserved for verification, fixes, documentation, and submission.
- The website styling was inspected on 10 December 2026. Site design can change; the concepts use broad visual characteristics rather than exact assets.

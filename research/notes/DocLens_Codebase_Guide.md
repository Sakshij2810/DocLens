# DocLens --- Codebase File & Folder Guide

A quick reference to what each important file and folder is responsible
for.

command: tree -a -L 5 -I 'node_modules|.next|.git|dist|build|coverage|.turbo'

```text
DocLens/
├── .gitignore                         — Files and folders Git should not track.
├── AGENTS.md                          — Instructions for AI coding agents working in the repository.
├── AI_SETUP.md                        — AI tools, prompts, workflow, and an example of an AI mistake caught.
├── backend/                           — Express API, background worker, database migrations, and backend scripts.
│   ├── .env                           — Local environment variables and secrets; never commit or share its contents.
│   ├── .env.example                   — Template showing the environment variables needed to run the backend.
│   ├── .env.test                      — Environment variables used by backend tests; do not share secret values.
│   ├── api/                           — HTTP API that handles authentication, documents, conversations, and chat.
│   │   ├── src/
│   │   │   ├── app.ts                 — Creates and configures the Express application.
│   │   │   ├── index.ts               — Starts the API server and listens on its configured port.
│   │   │   ├── auth/                  — Password and session-authentication utilities.
│   │   │   │   ├── password.ts        — Hashes passwords and verifies login passwords.
│   │   │   │   └── session.ts         — Creates, validates, and manages user sessions.
│   │   │   ├── config/                — API configuration modules.
│   │   │   │   └── db.ts              — Configures the API's PostgreSQL connection/pool.
│   │   │   ├── controllers/           — Request handlers containing API endpoint logic.
│   │   │   │   ├── auth.controller.ts — Handles registration, login, and logout requests.
│   │   │   │   ├── chat.controller.ts — Coordinates question answering and document-grounded chat.
│   │   │   │   ├── conversations.controller.ts — Handles conversation and chat-history operations.
│   │   │   │   └── documents.controller.ts — Handles document upload and document-management operations.
│   │   │   ├── middleware/            — Reusable functions that run during the HTTP request lifecycle.
│   │   │   │   ├── auth.ts            — Authenticates requests and protects private endpoints.
│   │   │   │   └── upload-pdf.ts      — Handles and validates incoming PDF uploads.
│   │   │   ├── routes/                — Maps HTTP methods and URL paths to middleware and controllers.
│   │   │   │   ├── auth.routes.ts     — Defines authentication endpoints.
│   │   │   │   ├── chat.routes.ts     — Defines chat/question-answering endpoints.
│   │   │   │   ├── conversations.routes.ts — Defines conversation-management endpoints.
│   │   │   │   └── documents.routes.ts — Defines document-management endpoints.
│   │   │   ├── services/               — Reusable business/integration logic called by controllers.
│   │   │   │   ├── gemini-chat.ts     — Calls Gemini to generate answers from retrieved evidence.
│   │   │   │   └── query-embeddings.ts — Generates embeddings for users' questions.
│   │   │   └── storage/               — Storage-related module directory; no files currently shown.
│   │   ├── tests/                     — Automated tests for API behaviour.
│   │   │   ├── auth.test.ts           — Tests authentication behaviour.
│   │   │   └── documents.integration.test.ts — Tests document API integration behaviour.
│   │   └── tsconfig.json              — TypeScript compiler settings for the API.
│   ├── data/                          — Local backend data directory.
│   │   └── uploads/                  — Locally stored uploaded PDF files (UUID filenames).
│   ├── migrations/                    — Versioned SQL changes used to create and evolve the database schema.
│   │   ├── 001_initial_schema.sql    — Creates the initial database schema.
│   │   ├── 002_pdf_ingestion.sql     — Adds database structures for PDF ingestion.
│   │   ├── 003_ingestion_outbox.sql  — Adds the transactional outbox structures.
│   │   ├── 004_extraction_quality_metrics.sql — Adds PDF extraction-quality metrics.
│   │   └── 005_outbox_delivery_generation.sql — Adds outbox delivery-generation support.
│   ├── scripts/                       — Backend maintenance and startup scripts.
│   │   ├── generate-synthetic-pdfs.ts — Generates synthetic PDFs for testing.
│   │   ├── migrate.ts                 — Runs database migrations.
│   │   └── start-production.mjs      — Orchestrates backend production startup.
│   ├── worker/                        — Background job processor for document ingestion.
│   │   ├── src/
│   │   │   ├── index.ts              — Starts the worker and manages its lifecycle.
│   │   │   ├── db.ts                 — Configures the worker's PostgreSQL connection.
│   │   │   ├── embeddings/           — Document-embedding generation modules.
│   │   │   │   └── gemini-embeddings.ts — Generates embeddings for document text/chunks using Gemini.
│   │   │   ├── ingestion/             — PDF-to-searchable-document processing pipeline.
│   │   │   │   ├── pdf-extractor.ts  — Extracts text and page information from PDFs using PDF.js.
│   │   │   │   ├── chunker.ts        — Splits extracted content into smaller chunks for retrieval.
│   │   │   │   └── ingestion-processor.ts — Coordinates extraction, chunking, embedding, and persistence.
│   │   │   └── queue/                 — BullMQ queue and job-delivery logic.
│   │   │       ├── document-ingestion.queue.ts — Defines/configures the document-ingestion queue.
│   │   │       ├── ingestion-queue.ts — Provides operations for adding/managing ingestion jobs.
│   │   │       ├── outbox-dispatcher.ts — Dispatches pending database outbox events to the queue.
│   │   │       └── retry-job.ts       — Handles ingestion-job retry functionality.
│   │   ├── tests/                     — Automated tests for worker and ingestion functionality.
│   │   │   ├── chunker.test.ts       — Tests text chunking.
│   │   │   ├── fixtures/synthetic/   — Synthetic test fixtures used by worker tests.
│   │   │   ├── gemini-embeddings.test.ts — Tests embedding-generation behaviour.
│   │   │   ├── ingestion-queue.integration.test.ts — Tests queue integration.
│   │   │   └── pdf-extractor.test.ts — Tests PDF text extraction.
│   │   └── tsconfig.json             — TypeScript compiler settings for the worker.
│   ├── package.json                   — Backend dependencies and npm scripts.
│   ├── package-lock.json              — Locks the backend dependency versions.
│   └── tsconfig.base.json             — Shared TypeScript compiler settings for backend packages.
├── docker-compose.yml                 — Defines local development services, including PostgreSQL and Redis.
├── DocLens_synthetic_test_pack/       — Sample PDFs and questions used to test retrieval and document-handling scenarios.
│   ├── 01_northstar_employee_handbook.pdf — Synthetic employee-handbook test document.
│   ├── 02_benefits_schedule_table_heavy.pdf — Table-heavy PDF used to test extraction and retrieval.
│   ├── 03_bluepeak_software_services_contract.pdf — Synthetic contract test document.
│   ├── 04_vendor_questionnaire_untrusted_instructions.pdf — Tests handling of untrusted instructions inside documents.
│   ├── 05_travel_leave_policy_v1.pdf — Older policy version used for versioning tests.
│   ├── 06_travel_leave_policy_v2.pdf — Replacement policy version used for versioning tests.
│   └── TEST_QUERIES.md                — Questions for testing the synthetic document pack.
├── frontend/                          — Next.js user interface.
│   ├── AGENTS.md                      — Frontend-specific instructions for AI coding agents.
│   ├── app/                           — Next.js App Router pages, layouts, and global styles.
│   │   ├── (auth)/                    — Route group for authentication pages; group name is not part of the URL.
│   │   │   ├── login/page.tsx         — Login page.
│   │   │   └── register/page.tsx      — Registration page.
│   │   ├── (marketing)/               — Route group for public/marketing pages.
│   │   │   └── page.tsx               — Public landing page.
│   │   ├── (workspace)/               — Route group for authenticated workspace pages.
│   │   │   └── chat/page.tsx          — Main document-chat workspace page.
│   │   ├── globals.css                — Global CSS and Tailwind styling.
│   │   └── layout.tsx                 — Root layout shared by the app's pages.
│   ├── features/                      — Feature-oriented reusable frontend modules.
│   │   ├── auth/components/auth-form.tsx — Reusable login/registration form component.
│   │   └── system/components/backend-wakeup-gate.tsx — Shows the backend wake-up/loading experience when the API is unavailable or starting.
│   ├── next-env.d.ts                  — Next.js TypeScript environment declarations.
│   ├── next.config.ts                 — Next.js configuration.
│   ├── package.json                   — Frontend dependencies and npm scripts.
│   ├── package-lock.json              — Locks frontend dependency versions.
│   ├── postcss.config.mjs             — PostCSS configuration used by the styling pipeline.
│   ├── tsconfig.json                  — TypeScript compiler settings for the frontend.
│   └── tsconfig.tsbuildinfo           — TypeScript incremental-build cache; generated by the compiler.
├── package.json                       — Root-level npm scripts and dependencies.
├── package-lock.json                  — Locks root dependency versions.
├── README.md                          — Main project documentation: setup, architecture, decisions, trade-offs, and limitations.
└── research/                          — Project brief, planning notes, and UI exploration.
    ├── Project Phases & Delivery Checklist.md — Project phases and implementation checklist.
    ├── rough-notes.md                 — Working notes and ideas.
    ├── ui-concepts.html               — HTML file containing UI concepts/prototypes.
    └── ViralLens_Take-Home__Chat_With_Your_Documents.pdf — Original take-home assignment brief.
```

## Notes

- The descriptions above are based on the repository tree and the
  project context. We should verify implementation details by opening
  files as we study them.
- `backend/data/uploads/` contains actual uploaded PDFs; the
  individual UUID filenames are intentionally represented as one
  folder entry.
- Never paste `.env` file contents into chat or commit secrets to Git.
- Generated folders such as `node_modules`, `.next`, `dist`, and
  `coverage` are omitted from this guide.

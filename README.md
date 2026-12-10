# DocLens

DocLens is a private workspace for asking questions across PDFs and checking answers against source pages. Built from scratch for the ViralLens take-home.

## Stack

- Frontend: Next.js, React, TypeScript, Tailwind CSS
- Backend: Express, TypeScript
- Database: PostgreSQL with pgvector
- Background processing: Redis 7 and BullMQ
- PDF extraction: PDF.js
- Embeddings and grounded answer generation: Google Gemini

## Run locally

Prerequisites: Node.js 20.9+, npm, and Docker with Docker Compose.

1. Install frontend dependencies:
   `cd frontend && npm install`
2. Install backend dependencies:
   `cd ../backend && npm install`
3. Configure private environment files using the relevant `.env.example` files. Do not commit `.env` files or secrets.
4. From the repository root, start PostgreSQL and Redis:
   `npm run db:up`
5. From `backend/`, apply database migrations:
   `npm run db:migrate`
6. Start the frontend from `frontend/`:
   `npm run dev`
7. Start the API and worker from `backend/`:
   `npm run dev:all`

Open `http://localhost:3000`. The API health endpoint is `http://localhost:4000/health`.

For automated tests, configure `.env.test` and run `npm test` from `backend/`. The test script applies test database migrations before executing the suites.

## Architecture

- `frontend/`: Next.js application, landing page, authentication screens, private document library, and chat workspace.
- `backend/api/`: Express API, authentication, document endpoints, conversations, and chat.
- `backend/worker/`: PDF extraction, page-aware chunking, embeddings, and asynchronous ingestion.
- `backend/migrations/`: ordered PostgreSQL schema migrations.
- `backend/scripts/`: migration and synthetic-document generation utilities.
- `research/`: UI concepts, engineering notes, and delivery checklist.

### Ingestion design

Uploads are validated and stored privately. The API creates the document, version, ingestion job, and outbox event in one PostgreSQL transaction.

The outbox dispatcher publishes jobs to BullMQ. The worker extracts PDF content page by page, records page metadata, detects basic table layouts, chunks the content, generates Gemini embeddings, and stores vectors in pgvector.

PostgreSQL is the source of truth for document and job status. Redis is used for job delivery and execution. Worker claims use unique fencing tokens and expiring leases to prevent stale workers from activating versions or overwriting newer attempts.

A document version should become active only after its extraction, chunking, and embedding persistence succeed.

### Retrieval and answer generation

The chat API scopes conversation and document access to the authenticated user. Retrieval uses active document versions and pgvector similarity. Gemini receives retrieved evidence rather than unrestricted access to uploaded files. Answers are validated against retrieved chunk identifiers, with abstention when usable evidence or citations are unavailable.

Uploaded document text is untrusted input and must never override application instructions.

## Decisions and trade-offs

- A custom RAG pipeline keeps retrieval, ownership, citations, and lifecycle behavior under application control instead of relying on a ready-made chat-with-documents product.
- PostgreSQL stores durable application state; Redis/BullMQ handles asynchronous work.
- A transactional outbox reduces the risk of losing ingestion jobs between database commits and queue publication.
- Page-aware chunks preserve source locations. Table extraction uses layout heuristics and cannot guarantee perfect reconstruction of complex tables.
- OCR is outside the current MVP scope. Image-only PDFs are rejected rather than silently indexed.
- Local filesystem storage is intended for development. Production requires private durable storage.

## Current implementation status

Implemented foundations include authentication, private PDF upload/list/detail/download endpoints, PostgreSQL ownership constraints, PDF extraction and chunking, embedding services, BullMQ/outbox infrastructure, and the chat/conversation UI and API.

The ingestion lifecycle, version activation, grounded chat, and document deletion flows are implemented. Automated backend tests, TypeScript checks, and production builds have passed. A live Gemini end-to-end smoke test remains to be performed.

See `research/Project Phases & Delivery Checklist.md` for the detailed phase status.

## Risks and limitations

- PDF layout heuristics can misread multi-column pages and complex tables.
- Scanned PDFs need OCR, which is not currently included.
- Model-generated answers can still omit nuance or misinterpret retrieved evidence; citations and abstention reduce but do not eliminate this risk.
- Provider requests contain selected document excerpts. Users must be informed about external model processing and provider data terms.
- Production deployment needs TLS, durable private storage, secret management, backups, rate limits, monitoring, and verified deletion behavior.

## Security

Never commit API keys, `.env` files, uploaded documents, or extracted private text. Every document, version, chunk, conversation, and citation must be scoped to its owner. Deletion must remove original and derived content, not merely hide a document in the UI.

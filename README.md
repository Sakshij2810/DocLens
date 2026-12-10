# DocLens

DocLens is a private workspace for asking questions across your PDFs and checking every answer against its source pages. This repository is the first implementation pass for the ViralLens take-home.

## Start locally

Prerequisites: Node.js 20.9+, pnpm, and Docker.

1. Run `pnpm install` once.
2. Copy `.env.example` to `.env` and add an AI provider key when AI routes are enabled.
3. Run `pnpm dev` to start PostgreSQL, the web app, API, and worker.
4. Open the web app at `http://localhost:3000`; the API health endpoint is `http://localhost:4000/health`.

## Project map

- `apps/web`: Next.js + Tailwind app (landing page and DocLens chat workspace)
- `apps/api`: Express API
- `apps/worker`: document-ingestion worker
- `packages/shared`: shared TypeScript contracts
- `docs/`: architecture and AI-assistance notes
- `phases/`: concise phases and acceptance checkpoints mapped to the supplied brief

## Build choices

TypeScript throughout. PostgreSQL with pgvector will hold account, document, version, chunk, and citation metadata. Local uploads are for development only. The ingestion pipeline keeps PDF page numbers and tables where text extraction permits. Retrieval is limited to the signed-in user's active document versions; the answer UI shows citations and should abstain when evidence is weak.

The team chose a small, custom RAG pipeline rather than a ready-made chat-with-documents product. OCR and complex table reconstruction are deferred; scanned or poorly extracted pages must be called out. See [Project phases](phases/README.md) for scope, trade-offs, risks, and submission checkpoints.

## Configuration and privacy

Never commit `.env`, API keys, uploaded PDFs, or extracted document text. `.env.example` contains placeholders only. Any deployment must use TLS, private object storage, managed secrets, backups, and a model provider whose data terms are acceptable for the documents being sent.

## Status

The workspace, app shell, API health service, and project checkpoints are being built first. Auth, ingestion, RAG, citations, version replacement, and deletion are tracked in `phases/` and are not complete until their checkpoints are met.

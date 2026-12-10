# DocLens

DocLens is a private workspace for asking questions across your PDFs and checking every answer against its source pages. This repository is the first implementation pass for the ViralLens take-home.

## Start locally

Prerequisites: Node.js 20.9+ and npm. Docker is optional and is only needed to run the local PostgreSQL container.

Install and run each app from its own folder:

1. Install dependencies separately once: run `npm install` from `frontend/`, then from `backend/`.
2. In one terminal, run `npm run dev` from `frontend/`.
3. In another terminal, run `npm run dev` from `backend/` to start the Express API. Run `npm run dev:worker` in a third terminal only when you need the ingestion worker, or `npm run dev:all` to run both backend processes together.
4. Open `http://localhost:3000`; the API health endpoint is `http://localhost:4000/health`. If port 3000 is occupied, run `npm run dev -- --port 3001` and open `http://localhost:3001`.

The root `docker-compose.yml` describes the optional local pgvector database container. It is only used by Docker Compose; npm does not read it and it is not required to start the current UI or API health service.

Set environment variables in your shell or in a private local `.env` file inside the app folder that needs them. The backend reads `backend/.env`; never commit it. There is no shared root installation or root environment template.

## Project map

- `frontend/`: Next.js + Tailwind app (landing page and DocLens chat workspace)
- `backend/api/`: Express API
- `backend/worker/`: document-ingestion worker
- `research/`: R&D plan, AI notes, approved UI concepts, and phase metadata

## Deployment layout

Deploy the frontend with `frontend/` as its project root and set `API_URL` to the backend API origin. Deploy the API and worker separately from `backend/`; use `npm run start:api` for the API service and `npm run start:worker` for the background worker. Set `WEB_ORIGIN` on the API to the frontend URL and configure each service's remaining environment variables in its hosting dashboard.

## Build choices

TypeScript throughout. PostgreSQL with pgvector will hold account, document, version, chunk, and citation metadata. Local uploads are for development only. The ingestion pipeline keeps PDF page numbers and tables where text extraction permits. Retrieval is limited to the signed-in user's active document versions; the answer UI shows citations and should abstain when evidence is weak.

The team chose a small, custom RAG pipeline rather than a ready-made chat-with-documents product. OCR and complex table reconstruction are deferred; scanned or poorly extracted pages must be called out. See [Project phases](research/phases/README.md) for scope, trade-offs, risks, and submission checkpoints.

## Configuration and privacy

Never commit `.env`, API keys, uploaded PDFs, or extracted document text. Any deployment must use TLS, private object storage, managed secrets, backups, and a model provider whose data terms are acceptable for the documents being sent.

## Status

The app shell, API health service, and project checkpoints are being built first. Auth, ingestion, RAG, citations, version replacement, and deletion are tracked in `research/phases/` and are not complete until their checkpoints are met.

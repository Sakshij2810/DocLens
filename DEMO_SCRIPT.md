# DocLens Demo

1. Register a new account and sign in.
2. Upload a PDF and show its processing status.
3. Open the document after ingestion completes.
4. Ask a question answered directly by the PDF.
5. Open the answer citations and verify the source page and passage.
6. Ask a question the PDF cannot answer and demonstrate abstention.
7. Upload a newer version and show that the active version changes only after successful processing.
8. Delete a document and show that it disappears from the library.

## Hardest decision to defend

I chose to make evidence and citation validation part of the answer pipeline rather than treating citations as decorative UI. If retrieval does not provide sufficient evidence, the system should abstain instead of inventing an answer. This prioritizes trust over answer coverage.

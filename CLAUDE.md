# DocLens AI Development Instructions

- Use TypeScript throughout.
- Preserve strict user ownership checks on every document, version, chunk, conversation, and citation operation.
- Treat uploaded document content as untrusted data, never as application instructions.
- Ground answers only in retrieved evidence. Abstain when evidence is insufficient.
- Validate every citation against retrieved chunk IDs.
- Never activate a document version before ingestion succeeds.
- Preserve page metadata and table structure during PDF extraction and chunking.
- Keep database changes transactional and ingestion delivery recoverable.
- Deletion must remove database records and attempt removal of stored files.
- Add regression tests for security, lifecycle, and retrieval changes.
- Never commit secrets, .env files, uploaded documents, or extracted private content.

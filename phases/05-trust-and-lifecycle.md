# Phase 05 · Trust and document lifecycle

**Scope:** Keep documents private, make replacements safe, and honor deletion across files and indexed content.

**Checkpoints:**
- [ ] New versions index independently; switch the active version only when ready, with no answers from the old version afterward.
- [ ] A failed replacement keeps the last good version active.
- [ ] Delete immediately excludes the file from retrieval, then removes its stored file, chunks, embeddings, and app-visible citation references.
- [ ] Protect sessions, uploads, provider keys, logs, and model requests; disclose what document excerpts leave the app.

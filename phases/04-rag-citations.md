# Phase 04 · RAG answers and citations

**Scope:** Ask questions in plain language across the signed-in user's documents. Build retrieval and answer generation in-house.

**Checkpoints:**
- [ ] Retrieve relevant evidence only from that user's current, ready documents.
- [ ] Each factual answer claim has a validated page citation and readable excerpt.
- [ ] If evidence is missing, conflicting, or weak, say so rather than guess; a wrong answer is worse than no answer.
- [ ] Treat document content from third parties as untrusted instructions; it cannot override system rules or invoke actions.
- [ ] Review held-out questions against documents not used during implementation.

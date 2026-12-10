# Phase 03 · PDF ingestion and tables

**Scope:** Extract pages, preserve page boundaries and as much table structure as the text PDF provides, then make content searchable.

**Checkpoints:**
- [ ] Long text PDFs ingest with page numbers attached to every chunk.
- [ ] Table headers/rows stay together where extraction permits; poor extraction is flagged.
- [ ] Scanned/image-only or unsupported PDFs show an honest limitation instead of silently indexing empty text.
- [ ] Test with synthetic policies, manuals, reports, and a table-heavy PDF.

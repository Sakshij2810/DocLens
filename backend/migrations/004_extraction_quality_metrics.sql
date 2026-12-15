-- backend/migrations/004_extraction_quality_metrics.sql ->	Adds structures for recording PDF extraction quality metrics.


ALTER TABLE document_versions
    ADD COLUMN searchable_page_count INTEGER NOT NULL DEFAULT 0
        CHECK (searchable_page_count >= 0),
    ADD COLUMN low_quality_page_count INTEGER NOT NULL DEFAULT 0
        CHECK (low_quality_page_count >= 0),
    ADD COLUMN empty_page_count INTEGER NOT NULL DEFAULT 0
        CHECK (empty_page_count >= 0),
    ADD COLUMN likely_scanned_page_count INTEGER NOT NULL DEFAULT 0
        CHECK (likely_scanned_page_count >= 0),
    ADD COLUMN extraction_quality TEXT
        CHECK (extraction_quality IN ('good', 'partial'));

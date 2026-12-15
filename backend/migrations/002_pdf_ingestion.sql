-- backend/migrations/002_pdf_ingestion.sql ->	Adds database structures required for PDF ingestion.

CREATE TABLE document_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_version_id UUID NOT NULL,
    user_id UUID NOT NULL,
    page_number INTEGER NOT NULL CHECK (page_number > 0),
    width REAL NOT NULL CHECK (width >= 0),
    height REAL NOT NULL CHECK (height >= 0),
    extracted_text TEXT NOT NULL DEFAULT '',
    character_count INTEGER NOT NULL CHECK (character_count >= 0),
    extraction_quality TEXT NOT NULL
        CHECK (extraction_quality IN ('good', 'low', 'empty')),
    contains_images BOOLEAN NOT NULL DEFAULT FALSE,
    likely_scanned BOOLEAN NOT NULL DEFAULT FALSE,
    table_rows JSONB NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(table_rows) = 'array'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (document_version_id, user_id)
        REFERENCES document_versions(id, user_id) ON DELETE CASCADE,
    UNIQUE (document_version_id, page_number)
);

CREATE INDEX document_pages_version_idx
    ON document_pages(document_version_id, page_number);

CREATE INDEX ingestion_jobs_processing_lock_idx
    ON ingestion_jobs(locked_at)
    WHERE status = 'processing';

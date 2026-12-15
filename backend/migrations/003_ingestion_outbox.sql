-- backend/migrations/003_ingestion_outbox.sql ->	Introduces the transactional outbox mechanism.

CREATE TABLE ingestion_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ingestion_job_id UUID NOT NULL UNIQUE
        REFERENCES ingestion_jobs(id) ON DELETE CASCADE,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_at TIMESTAMPTZ,
    locked_by TEXT,
    published_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ingestion_outbox_pending_idx
    ON ingestion_outbox(available_at, created_at)
    WHERE published_at IS NULL;

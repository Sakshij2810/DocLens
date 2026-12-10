ALTER TABLE ingestion_outbox
ADD COLUMN delivery_generation INTEGER NOT NULL DEFAULT 0
CHECK (delivery_generation >= 0);

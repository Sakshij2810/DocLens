-- backend/migrations/005_outbox_delivery_generation.sql ->	Adds delivery-generation functionality to the outbox workflow.

ALTER TABLE ingestion_outbox
ADD COLUMN delivery_generation INTEGER NOT NULL DEFAULT 0
CHECK (delivery_generation >= 0);

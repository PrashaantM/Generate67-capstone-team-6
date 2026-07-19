-- Tracks the exam's status immediately before it was archived, so
-- unarchiving can restore it without guessing.
ALTER TABLE exam ADD COLUMN IF NOT EXISTS previous_status VARCHAR(20);

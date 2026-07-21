-- Tracks the exam's status immediately before it was archived, so
-- unarchiving can restore it without guessing.
ALTER TABLE exam ADD COLUMN IF NOT EXISTS previous_status VARCHAR(20);

-- Expands the exam lifecycle from draft/finalized/archived/results_uploaded
-- to draft -> finalized -> ongoing -> completed -> analytics_available, with
-- archived reachable (and reversible) from completed/analytics_available.
-- `results_uploaded` is renamed in place to `analytics_available`.
UPDATE exam SET status = 'analytics_available' WHERE status = 'results_uploaded';
UPDATE exam SET previous_status = 'analytics_available'
    WHERE previous_status = 'results_uploaded';

ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
ALTER TABLE exam ADD CONSTRAINT exam_status_check
    CHECK (status IN ('draft', 'finalized', 'ongoing', 'completed', 'analytics_available', 'archived'));

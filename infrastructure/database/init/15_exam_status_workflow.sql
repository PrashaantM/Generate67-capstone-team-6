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


-- Guarded because backend/tests/conftest.py replays these init files against a
-- live database that may already be newer than this point in history:
-- 26_exam_ready_status.sql introduces the 'ready' status, and re-asserting this
-- older, narrower constraint over those rows fails. Skipping it there is
-- correct -- the newer constraint is already in place, and 26 re-asserts the
-- final definition regardless.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM exam
        WHERE status IS NOT NULL
          AND status NOT IN ('draft', 'finalized', 'ongoing', 'completed', 'analytics_available', 'archived')
    ) THEN
        ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
        ALTER TABLE exam ADD CONSTRAINT exam_status_check
            CHECK (status IN ('draft', 'finalized', 'ongoing', 'completed', 'analytics_available', 'archived'));
    END IF;
END $$;

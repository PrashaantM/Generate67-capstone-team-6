-- Applies the exam status workflow change (see init/15_exam_status_workflow.sql)
-- to a database volume that already existed before that change was introduced.
-- Docker only runs files under database/init/ against a brand-new volume, so an
-- existing volume needs this migration applied explicitly by the backend's
-- migration runner (app/migrations.py). Safe to run more than once.
ALTER TABLE exam ADD COLUMN IF NOT EXISTS previous_status VARCHAR(20);

UPDATE exam SET status = 'analytics_available' WHERE status = 'results_uploaded';
UPDATE exam SET previous_status = 'analytics_available'
    WHERE previous_status = 'results_uploaded';


-- Guarded because this file may also replay against a volume that Docker
-- initialised from database/init/, which is already newer than this point in
-- history: init/26_exam_ready_status.sql introduces the 'ready' status, and
-- re-asserting this older, narrower constraint over it fails on those rows.
-- Skipping the constraint there is correct -- the newer one is already in
-- place, and 0027 re-asserts the final definition regardless.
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

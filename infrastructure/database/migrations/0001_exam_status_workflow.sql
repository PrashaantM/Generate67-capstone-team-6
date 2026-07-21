-- Applies the exam status workflow change (see init/15_exam_status_workflow.sql)
-- to a database volume that already existed before that change was introduced.
-- Docker only runs files under database/init/ against a brand-new volume, so an
-- existing volume needs this migration applied explicitly by the backend's
-- migration runner (app/migrations.py). Safe to run more than once.
ALTER TABLE exam ADD COLUMN IF NOT EXISTS previous_status VARCHAR(20);

UPDATE exam SET status = 'analytics_available' WHERE status = 'results_uploaded';
UPDATE exam SET previous_status = 'analytics_available'
    WHERE previous_status = 'results_uploaded';

ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
ALTER TABLE exam ADD CONSTRAINT exam_status_check
    CHECK (status IN ('draft', 'finalized', 'ongoing', 'completed', 'analytics_available', 'archived'));

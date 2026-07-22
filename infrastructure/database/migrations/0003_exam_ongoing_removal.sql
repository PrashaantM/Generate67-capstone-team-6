-- Applies the ongoing-status removal (see init/17_exam_ongoing_removal.sql)
-- to a database volume that already existed before that change was introduced.
-- Safe to run more than once.
UPDATE exam SET status = 'completed' WHERE status = 'ongoing';
UPDATE exam SET previous_status = 'completed' WHERE previous_status = 'ongoing';

ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
ALTER TABLE exam ADD CONSTRAINT exam_status_check
    CHECK (status IN ('draft', 'finalized', 'completed', 'analytics_available', 'archived'));

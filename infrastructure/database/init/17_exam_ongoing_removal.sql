-- Removes "ongoing" from the exam lifecycle. It previously sat as a
-- pass-through step between finalized and completed (an exam had to become
-- "ongoing" before it could be marked "completed"); that intermediate step
-- is gone, so finalized exams now move straight to completed. Any exam
-- already sitting in "ongoing" is treated as completed, since reaching
-- "ongoing" already required the exam to be actively in progress.
UPDATE exam SET status = 'completed' WHERE status = 'ongoing';
UPDATE exam SET previous_status = 'completed' WHERE previous_status = 'ongoing';

ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
ALTER TABLE exam ADD CONSTRAINT exam_status_check
    CHECK (status IN ('draft', 'finalized', 'completed', 'analytics_available', 'archived'));

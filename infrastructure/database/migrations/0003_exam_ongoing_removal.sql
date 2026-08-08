-- Applies the ongoing-status removal (see init/17_exam_ongoing_removal.sql)
-- to a database volume that already existed before that change was introduced.
-- Safe to run more than once.
UPDATE exam SET status = 'completed'
    WHERE status = 'ongoing'
      AND EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);
UPDATE exam SET status = 'finalized'
    WHERE status = 'ongoing'
      AND NOT EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);

UPDATE exam SET previous_status = 'completed'
    WHERE previous_status = 'ongoing'
      AND EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);
UPDATE exam SET previous_status = 'finalized'
    WHERE previous_status = 'ongoing'
      AND NOT EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);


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
          AND status NOT IN ('draft', 'finalized', 'completed', 'analytics_available', 'archived')
    ) THEN
        ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
        ALTER TABLE exam ADD CONSTRAINT exam_status_check
            CHECK (status IN ('draft', 'finalized', 'completed', 'analytics_available', 'archived'));
    END IF;
END $$;

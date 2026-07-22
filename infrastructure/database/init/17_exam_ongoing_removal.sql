-- Removes "ongoing" from the exam lifecycle. It previously sat as a
-- pass-through step between finalized and completed (an exam had to become
-- "ongoing" before it could be marked "completed"); that intermediate step
-- is gone, so finalized exams now move straight to completed, gated on
-- having at least one generated variant (see _validate_exam_ready_for_completion).
--
-- Any exam already sitting in "ongoing" is treated as completed only if it
-- satisfies that same new gate; one with zero variants (never actually
-- enforced pre-migration, since finalized -> ongoing had no variant check)
-- instead falls back to "finalized" so it doesn't retroactively violate an
-- invariant introduced after it reached "ongoing". Same logic applies to
-- previous_status, so unarchiving one of these exams later can't restore it
-- straight into an invalid "completed" state either.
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

ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
ALTER TABLE exam ADD CONSTRAINT exam_status_check
    CHECK (status IN ('draft', 'finalized', 'completed', 'analytics_available', 'archived'));

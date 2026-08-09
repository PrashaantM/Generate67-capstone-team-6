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

-- The "ongoing" repair above only catches exams that were sitting in that
-- state at migration time. Before this change, an exam could also reach
-- "completed" directly from "ongoing" (or, further back, from "finalized")
-- with zero variants, since the >=1 variant gate did not exist yet. Those
-- exams already violate the new invariant and would still show up as
-- eligible for result uploads, so repair them the same way: fall back to
-- "finalized". This covers both the live status and previous_status (the
-- latter so an archived exam with a zero-variant completed history doesn't
-- restore straight into an invalid "completed" state on unarchive).
UPDATE exam SET status = 'finalized'
    WHERE status = 'completed'
      AND NOT EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);
UPDATE exam SET previous_status = 'finalized'
    WHERE previous_status = 'completed'
      AND NOT EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);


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
          AND status NOT IN ('draft', 'finalized', 'completed', 'analytics_available', 'archived')
    ) THEN
        ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;
        ALTER TABLE exam ADD CONSTRAINT exam_status_check
            CHECK (status IN ('draft', 'finalized', 'completed', 'analytics_available', 'archived'));
    END IF;
END $$;

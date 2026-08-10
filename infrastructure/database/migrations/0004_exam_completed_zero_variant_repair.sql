-- 0003_exam_ongoing_removal.sql only repaired exams that were sitting in
-- "ongoing" at the time it ran. Before the >=1 variant gate existed, an exam
-- could also reach "completed" directly (finalized -> ongoing -> completed,
-- or under still-older workflows finalized -> completed) with zero variants,
-- so those rows never passed through the "ongoing" repair and still violate
-- the new invariant -- they'd still show up as eligible for result uploads.
-- Fall them back to "finalized", the same way the "ongoing" repair does.
-- Safe to run more than once.
UPDATE exam SET status = 'finalized'
    WHERE status = 'completed'
      AND NOT EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);

-- Same repair for previous_status, so an archived exam with a zero-variant
-- completed history doesn't restore straight into an invalid "completed"
-- state on unarchive.
UPDATE exam SET previous_status = 'finalized'
    WHERE previous_status = 'completed'
      AND NOT EXISTS (SELECT 1 FROM exam_variant WHERE exam_variant.exam_id = exam.exam_id);

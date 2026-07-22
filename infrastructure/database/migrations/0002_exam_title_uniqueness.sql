-- Applies the exam-title uniqueness index (see init/16_exam_title_uniqueness.sql)
-- to a database volume that already existed before that change was introduced.
-- Safe to run more than once.
--
-- A pre-existing volume may already hold duplicate
-- (offering_id, created_by_user_id, LOWER(TRIM(exam_title))) titles among
-- non-archived exams -- CREATE UNIQUE INDEX would then fail at startup. Before
-- creating the index, de-dup by archiving every duplicate but the oldest
-- (lowest exam_id) in each group: archiving frees up the title without
-- deleting data, matches how a title collision is resolved everywhere else
-- in the app, and an archived exam is invisible to this partial index anyway.
WITH ranked AS (
    SELECT
        exam_id,
        status,
        ROW_NUMBER() OVER (
            PARTITION BY offering_id, created_by_user_id, LOWER(TRIM(exam_title))
            ORDER BY exam_id
        ) AS rn
    FROM exam
    WHERE status != 'archived'
)
UPDATE exam
SET previous_status = exam.status,
    status = 'archived'
FROM ranked
WHERE exam.exam_id = ranked.exam_id
  AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS exam_title_unique_per_offering_owner
    ON exam (offering_id, created_by_user_id, LOWER(TRIM(exam_title)))
    WHERE status != 'archived';

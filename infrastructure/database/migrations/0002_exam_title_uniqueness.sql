-- Applies the exam-title uniqueness index (see init/16_exam_title_uniqueness.sql)
-- to a database volume that already existed before that change was introduced.
-- Safe to run more than once.
CREATE UNIQUE INDEX IF NOT EXISTS exam_title_unique_per_offering_owner
    ON exam (offering_id, created_by_user_id, LOWER(TRIM(exam_title)))
    WHERE status != 'archived';

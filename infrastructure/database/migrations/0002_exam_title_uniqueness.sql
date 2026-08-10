-- Establish the offering-wide rule for installations that apply migrations
-- from scratch. Existing installations are upgraded non-destructively by
-- 0018_exam_title_uniqueness_per_offering.sql, which diagnoses duplicates
-- instead of changing exam lifecycle state.
CREATE UNIQUE INDEX IF NOT EXISTS exam_title_unique_per_offering
    ON exam (offering_id, LOWER(TRIM(exam_title)))
    WHERE status != 'archived';

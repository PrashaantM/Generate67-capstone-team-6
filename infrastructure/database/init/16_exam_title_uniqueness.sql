-- Enforces exam-title uniqueness per offering atomically at the
-- database level. The API already pre-checks this (for a friendly error
-- message before attempting the write), but that SELECT-then-INSERT is a
-- TOCTOU race under concurrent requests (e.g. duplicate-exam or
-- create-blank-exam fired twice at once) — this index is the actual guard.
-- Archived exams are excluded so a title can be reused once its previous
-- holder is archived, matching the existing application-level rule.
CREATE UNIQUE INDEX IF NOT EXISTS exam_title_unique_per_offering
    ON exam (offering_id, LOWER(TRIM(exam_title)))
    WHERE status != 'archived';

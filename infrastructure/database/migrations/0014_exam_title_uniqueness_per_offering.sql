-- Make active exam titles unique across an entire course offering, regardless
-- of which instructor created the exam. Keep the oldest duplicate active and
-- archive later duplicates before replacing the former owner-scoped index.
WITH ranked AS (
    SELECT exam_id, ROW_NUMBER() OVER (
        PARTITION BY offering_id, LOWER(TRIM(exam_title))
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

DROP INDEX IF EXISTS exam_title_unique_per_offering_owner;

CREATE UNIQUE INDEX IF NOT EXISTS exam_title_unique_per_offering
    ON exam (offering_id, LOWER(TRIM(exam_title)))
    WHERE status != 'archived';

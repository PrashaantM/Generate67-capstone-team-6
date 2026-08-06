-- Make active exam titles unique across an entire course offering, regardless
-- of which instructor created the exam. Existing collisions require an
-- explicit operator decision: never change an exam's lifecycle state merely
-- because this migration runs.
DO $$
DECLARE
    duplicate_summary TEXT;
BEGIN
    SELECT STRING_AGG(
        FORMAT('offering_id=%s, title="%s", exam_ids=[%s]',
            offering_id,
            normalized_title,
            exam_ids
        ),
        '; '
        ORDER BY offering_id, normalized_title
    )
    INTO duplicate_summary
    FROM (
        SELECT
            offering_id,
            LOWER(TRIM(exam_title)) AS normalized_title,
            STRING_AGG(exam_id::TEXT, ', ' ORDER BY exam_id) AS exam_ids
        FROM exam
        WHERE status != 'archived'
        GROUP BY offering_id, LOWER(TRIM(exam_title))
        HAVING COUNT(*) > 1
    ) duplicates;

    IF duplicate_summary IS NOT NULL THEN
        RAISE EXCEPTION USING
            MESSAGE = 'Cannot enforce offering-wide exam title uniqueness: duplicate active exam titles exist.',
            DETAIL = duplicate_summary,
            HINT = 'Rename or deliberately archive the listed exams, then restart the application.';
    END IF;
END
$$;

DROP INDEX IF EXISTS exam_title_unique_per_offering_owner;

CREATE UNIQUE INDEX IF NOT EXISTS exam_title_unique_per_offering
    ON exam (offering_id, LOWER(TRIM(exam_title)))
    WHERE status != 'archived';

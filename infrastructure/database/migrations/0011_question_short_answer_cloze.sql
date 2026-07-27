-- FR3.5: short-answer and cloze-style questions in the question bank.
-- Migration number 0011: 0010 is can_manage_shares (#555); earlier numbers
-- may be claimed by open PRs (question labels #550, share #555).

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS question_type VARCHAR(20) NOT NULL DEFAULT 'mc'
        CHECK (question_type IN ('mc', 'ma', 'tf', 'short_answer', 'cloze'));

ALTER TABLE answer_option
    ADD COLUMN IF NOT EXISTS is_displayed BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE answer_option
    ADD COLUMN IF NOT EXISTS blank_key VARCHAR(20);

-- Backfill MC / MA / TF from existing option shapes.
UPDATE question q
SET question_type = classified.question_type
FROM (
    SELECT
        q2.question_id,
        CASE
            WHEN COUNT(ao.answer_option_id) = 2
                 AND BOOL_AND(LOWER(TRIM(ao.option_text)) IN ('true', 'false'))
                THEN 'tf'
            WHEN COUNT(ao.answer_option_id) FILTER (WHERE ao.is_correct) > 1
                THEN 'ma'
            ELSE 'mc'
        END AS question_type
    FROM question q2
    LEFT JOIN answer_option ao ON ao.question_id = q2.question_id
    GROUP BY q2.question_id
) classified
WHERE q.question_id = classified.question_id
  AND q.question_type = 'mc';

CREATE INDEX IF NOT EXISTS idx_question_type ON question (question_type);

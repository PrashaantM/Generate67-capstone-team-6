-- FR3.5: short-answer and cloze-style questions in the question bank.
-- Migration number 0012: 0011 is question_label_history course scope (#550);
-- 0010 is can_manage_shares (#545).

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

-- Upgrade path: recreate pool availability view with MC/MA/TF-only filter now
-- that question_type exists (fresh init applies the same definition in
-- init/22_question_short_answer_cloze.sql).
CREATE OR REPLACE VIEW available_questions_by_pool AS
SELECT
    ep.pool_id,
    ep.exam_id,
    ep.bank_id,
    q.question_id,
    q.difficulty,
    q.topic,
    q.usage_count,
    q.status
FROM exam_question_pool ep
JOIN question_bank_question qbq
  ON qbq.bank_id = ep.bank_id
JOIN question q
  ON q.question_id = qbq.question_id
WHERE q.status = 'active'
  AND q.difficulty IS NOT NULL
  AND COALESCE(q.question_type, 'mc') IN ('mc', 'ma', 'tf');

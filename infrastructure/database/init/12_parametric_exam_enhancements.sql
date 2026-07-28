-- Issue 5.1: Parametric exam generation schema enhancements
-- Supports FR3.1 usage tracking, FR4.1 pool availability queries, and UR2.9 filtering.

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS usage_count INTEGER NOT NULL DEFAULT 0
        CHECK (usage_count >= 0),
    ADD COLUMN IF NOT EXISTS last_used_in_exam_id INTEGER
        REFERENCES exam(exam_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_question_difficulty_active
    ON question (difficulty)
    WHERE status = 'active' AND difficulty IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_exam_question_pool_exam_id
    ON exam_question_pool (exam_id);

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
  AND q.difficulty IS NOT NULL;
-- Note: MC/MA/TF-only filtering for FR3.5 is applied in
-- 22_question_short_answer_cloze.sql after that script adds the type column.
-- Do not reference the type column here — fresh Docker init runs this file
-- before that column is added.

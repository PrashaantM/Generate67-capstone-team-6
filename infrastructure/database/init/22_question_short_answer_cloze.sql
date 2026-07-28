-- =============================================================================
-- FR3.5 — Short-answer and cloze (fill-in-the-blank) question types
-- =============================================================================
-- Bank storage only in MVP: paper/OMR exam construction stays MC/MA/TF.
-- Accepted answers live in answer_option with is_displayed = FALSE so they
-- never render as lettered choices on exams/exports.
-- =============================================================================

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS question_type VARCHAR(20) NOT NULL DEFAULT 'mc'
        CHECK (question_type IN ('mc', 'ma', 'tf', 'short_answer', 'cloze'));

ALTER TABLE answer_option
    ADD COLUMN IF NOT EXISTS is_displayed BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE answer_option
    ADD COLUMN IF NOT EXISTS blank_key VARCHAR(20);

CREATE INDEX IF NOT EXISTS idx_question_type ON question (question_type);

-- Recreate after question_type exists (init/12 cannot reference the column).
-- Auto-generation pools stay MC/MA/TF-only until typed grading exists.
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

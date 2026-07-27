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

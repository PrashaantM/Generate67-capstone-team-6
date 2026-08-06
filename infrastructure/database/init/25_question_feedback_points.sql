-- =============================================================================
-- Respondus feedback ("~"/"@" lines) and points ("Points:" directive) storage
-- =============================================================================
-- general_feedback_correct/incorrect hold the question-level feedback shown
-- before any answer choice (Respondus "~" = correct, "@" = incorrect).
-- answer_option.feedback holds per-choice feedback ("@" placed right after
-- a specific choice). points is a bank-level suggested point value, distinct
-- from exam_question.marks (the actual per-exam point value).
-- =============================================================================

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS general_feedback_correct TEXT;

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS general_feedback_incorrect TEXT;

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS points NUMERIC(6,2);

ALTER TABLE answer_option
    ADD COLUMN IF NOT EXISTS feedback TEXT;

-- Migration number 0015: adds Respondus feedback/points storage (#519).
-- Mirrors init/24_question_feedback_points.sql for already-running databases.

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS general_feedback_correct TEXT;

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS general_feedback_incorrect TEXT;

ALTER TABLE question
    ADD COLUMN IF NOT EXISTS points NUMERIC(6,2);

ALTER TABLE answer_option
    ADD COLUMN IF NOT EXISTS feedback TEXT;

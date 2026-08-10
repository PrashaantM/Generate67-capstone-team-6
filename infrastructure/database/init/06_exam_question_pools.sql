-- Exam question bank pool selections
-- This table must be created after question_bank exists.

CREATE TABLE IF NOT EXISTS exam_question_pool (
    pool_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    bank_id INTEGER NOT NULL REFERENCES question_bank(bank_id) ON DELETE CASCADE,
    questions_to_draw INTEGER CHECK (
        questions_to_draw IS NULL OR questions_to_draw > 0
    ),
    difficulty_distribution JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (exam_id, bank_id)
);

-- Issue 10: reproducible parameter controls, history, and presets.

ALTER TABLE exam_construction_config
    ADD COLUMN IF NOT EXISTS randomization_seed VARCHAR(64),
    ADD COLUMN IF NOT EXISTS shuffle_strategy VARCHAR(20) NOT NULL DEFAULT 'both'
        CHECK (shuffle_strategy IN ('both', 'questions', 'answers'));

CREATE TABLE IF NOT EXISTS exam_parameter_change_log (
    change_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    changed_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    parameter_name VARCHAR(50) NOT NULL,
    old_value TEXT,
    new_value TEXT,
    change_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_exam_parameter_change_exam
    ON exam_parameter_change_log (exam_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS exam_parameter_preset (
    preset_id SERIAL PRIMARY KEY,
    created_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    configuration JSONB NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (created_by_user_id, name)
);

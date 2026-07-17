CREATE TABLE IF NOT EXISTS offering_question_bank (
    offering_question_bank_id SERIAL PRIMARY KEY,
    offering_id INTEGER NOT NULL REFERENCES course_offering(offering_id) ON DELETE CASCADE,
    bank_id INTEGER NOT NULL REFERENCES question_bank(bank_id) ON DELETE CASCADE,
    assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (offering_id, bank_id)
);

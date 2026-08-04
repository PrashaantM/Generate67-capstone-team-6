-- Append-only edit history for question banks: metadata changes, questions
-- added/edited/archived within a bank, and share grant/update/revoke.
-- Kept in sync with migrations/0013_question_bank_history.sql so fresh
-- Docker volumes and migrated volumes converge on the same schema.

CREATE TABLE IF NOT EXISTS question_bank_history (
    history_id SERIAL PRIMARY KEY,
    bank_id INTEGER NOT NULL REFERENCES question_bank(bank_id) ON DELETE CASCADE,
    entity_type VARCHAR(20) NOT NULL CHECK (entity_type IN ('bank', 'question', 'share')),
    entity_id INTEGER,
    entity_label_snapshot VARCHAR(255),
    action VARCHAR(30) NOT NULL CHECK (action IN (
        'bank.create', 'bank.update', 'bank.archive', 'bank.unarchive',
        'bank.duplicate', 'bank.import',
        'question.create', 'question.update', 'question.archive', 'question.import',
        'share.add', 'share.update', 'share.remove'
    )),
    field_name VARCHAR(50),
    old_value TEXT,
    new_value TEXT,
    changed_by_user_id INTEGER REFERENCES "user"(user_id) ON DELETE SET NULL,
    changed_by_email_snapshot VARCHAR(255),
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_question_bank_history_bank_id
    ON question_bank_history (bank_id, changed_at DESC);

-- Issue 16: track the source bank a duplicated question bank was copied from.

ALTER TABLE question_bank
    ADD COLUMN IF NOT EXISTS source_bank_id INTEGER
        REFERENCES question_bank(bank_id) ON DELETE SET NULL;

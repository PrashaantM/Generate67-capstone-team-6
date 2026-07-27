-- Migration counterpart of infrastructure/database/init/19_question_bank_share.sql
-- (see that file for the full rationale). Init-only scripts never run
-- against an already-initialized Docker volume, so the same DDL needs to be
-- replayed here for existing deployments. Safe to run more than once.

CREATE TABLE IF NOT EXISTS question_bank_share (
    share_id     SERIAL PRIMARY KEY,
    bank_id      INTEGER NOT NULL REFERENCES question_bank(bank_id) ON DELETE CASCADE,
    user_id      INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    permission   VARCHAR(10) NOT NULL
        CHECK (permission IN ('view', 'copy', 'edit', 'manage')),
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (bank_id, user_id)
);

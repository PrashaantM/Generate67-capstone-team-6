-- Adds the delegated can_manage_shares capability to question_bank_share.
-- A share holder with this flag can add/remove/change other shares on the
-- bank, but only the bank creator can grant or revoke the flag itself.
-- Safe to run more than once.

ALTER TABLE question_bank_share
    ADD COLUMN IF NOT EXISTS can_manage_shares BOOLEAN NOT NULL DEFAULT FALSE;

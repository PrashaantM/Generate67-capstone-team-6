-- Fresh-environment counterpart of migrations/0030_legal_notice_acceptance.sql.
-- One-time Legal & Privacy Notice acceptance (FR12.2).

ALTER TABLE "user"
    ADD COLUMN IF NOT EXISTS legal_notice_accepted_at TIMESTAMPTZ NULL;

ALTER TABLE "user"
    ADD COLUMN IF NOT EXISTS legal_notice_version VARCHAR(32) NULL;

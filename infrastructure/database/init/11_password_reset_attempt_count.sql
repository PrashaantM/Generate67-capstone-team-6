-- Feature 1 / UR2.1: track failed OTP verification attempts for lockout.
-- token_hash's UNIQUE constraint made sense for the old 256-bit random
-- token, but now that codes are 6-digit OTPs (1,000,000 possible values),
-- two different users requesting a reset around the same time can
-- legitimately hash to the same value, so it must be dropped.

ALTER TABLE password_reset_token
    ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE password_reset_token
    DROP CONSTRAINT IF EXISTS password_reset_token_token_hash_key;

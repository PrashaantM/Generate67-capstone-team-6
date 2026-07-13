-- =============================================================================
-- Account activation for admin-created instructor accounts
-- =============================================================================
--
-- Purpose:
--   Admin-created instructor accounts must be activated (self-service password
--   set via an emailed one-time code) before they can log in. This mirrors the
--   existing password_reset_token pattern with its own table, and adds
--   brute-force protection (attempt_count) to both OTP flows.
--
-- activated_at defaults to CURRENT_TIMESTAMP so existing/seeded rows (which
-- don't set the column explicitly) are treated as already activated. New
-- admin-created instructor rows explicitly insert activated_at = NULL.
-- =============================================================================

ALTER TABLE "user"
    ADD COLUMN IF NOT EXISTS activated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

-- account_activation_token.token_hash has no UNIQUE constraint: like
-- password_reset_token, it holds 6-digit OTP hashes (1,000,000 possible
-- values), so two different users can legitimately collide.
CREATE TABLE IF NOT EXISTS account_activation_token (
    token_id      SERIAL PRIMARY KEY,
    user_id       INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    token_hash    TEXT NOT NULL,
    expires_at    TIMESTAMP NOT NULL,
    used_at       TIMESTAMP,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_account_activation_token_user
    ON account_activation_token (user_id);

CREATE INDEX IF NOT EXISTS idx_account_activation_token_expires
    ON account_activation_token (expires_at);

-- Feature 1 / UR2.1: Password reset tokens for instructor accounts (Issue #283)
-- Stores hashed reset tokens with expiry; tokens are single-use.

CREATE TABLE IF NOT EXISTS password_reset_token (
    token_id    SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL,
    expires_at  TIMESTAMP NOT NULL,
    used_at     TIMESTAMP,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_password_reset_token_user
    ON password_reset_token (user_id);

CREATE INDEX IF NOT EXISTS idx_password_reset_token_expires
    ON password_reset_token (expires_at);

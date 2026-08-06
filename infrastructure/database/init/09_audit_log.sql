-- Feature 1 / UR1.1 / UR2.1: Audit logging for auth and privileged actions (Issue #284)

CREATE TABLE IF NOT EXISTS audit_log (
    audit_id        SERIAL PRIMARY KEY,
    actor_user_id   INTEGER REFERENCES "user"(user_id) ON DELETE SET NULL,
    actor_email     VARCHAR(255),
    action          VARCHAR(100) NOT NULL,
    target_type     VARCHAR(50),
    target_id       INTEGER,
    target_label    VARCHAR(255),
    success         BOOLEAN NOT NULL DEFAULT TRUE,
    details         TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
    ON audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_action
    ON audit_log (action);

CREATE INDEX IF NOT EXISTS idx_audit_log_actor_user
    ON audit_log (actor_user_id);

-- Supports admin partial actor_email filters (LEADING wildcard LIKE).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_audit_log_actor_email_trgm
    ON audit_log
    USING gin (LOWER(COALESCE(actor_email, '')) gin_trgm_ops);

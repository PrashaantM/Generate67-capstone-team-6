-- Speed up admin actor_email partial matches:
--   LOWER(COALESCE(actor_email, '')) LIKE '%value%'
-- Existing btree indexes cannot help a leading-wildcard LIKE; pg_trgm can.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_audit_log_actor_email_trgm
    ON audit_log
    USING gin (LOWER(COALESCE(actor_email, '')) gin_trgm_ops);

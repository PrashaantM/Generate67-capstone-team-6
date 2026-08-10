-- =============================================================================
-- Feature 1: User / Auth Database Schema
-- Owner: Thanmay (Issue #87)
-- =============================================================================
--
-- Scope: User entity only (ER #1). Course/question tables live in
-- 02_fk_dependencies.sql so 03_exams_results.sql can run on Docker init.
--
-- Functional requirements:
--   [F1-FR2] password_hash  |  [F1-FR3] roles  |  [F1-FR11] no plaintext
--
-- Design reference: docs/design/design.md — ER entity #1 (User)
-- =============================================================================

CREATE TABLE IF NOT EXISTS "user" (
    user_id             SERIAL PRIMARY KEY,
    first_name          VARCHAR(100) NOT NULL,
    last_name           VARCHAR(100) NOT NULL,
    email               VARCHAR(255) NOT NULL UNIQUE,
    password_hash       TEXT NOT NULL,
    role                VARCHAR(20) NOT NULL
                            CHECK (role IN ('admin', 'instructor', 'ta')),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    department          VARCHAR(200),
    last_login          TIMESTAMP,
    created_by_user_id  INTEGER REFERENCES "user"(user_id),
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

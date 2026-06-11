-- =============================================================================
-- Feature 1: User / Auth Database Schema
-- Owner: Thanmay (Issue #87)
-- =============================================================================
--
-- Purpose:
--   Creates the User entity and minimal supporting tables required for
--   authentication and for downstream init scripts to run on a fresh database.
--
-- Functional requirements supported:
--   [F1-FR2] Securely stored credentials (password_hash column)
--   [F1-FR3] Admin and Instructor roles
--   [F1-FR11] Passwords are never stored in plain text
--
-- Design reference:
--   docs/design/design.md — ER entity #1 (User)
--
-- Docker init order:
--   01_schema.sql  →  02_seed.sql  →  03_exams_results.sql
--   Files in infrastructure/database/init/ run alphabetically on first startup.
--
-- Notes:
--   - Table name is "user" (quoted) because USER is a PostgreSQL reserved word.
--   - Placeholder tables below are intentionally minimal. They exist so
--     03_exams_results.sql foreign keys succeed until Pair 1/2/3 expand them.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- User (ER entity #1)
-- Stores admin and instructor accounts for login and role-based access.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "user" (
    user_id             SERIAL PRIMARY KEY,
    first_name          VARCHAR(100) NOT NULL,
    last_name           VARCHAR(100) NOT NULL,
    email               VARCHAR(255) NOT NULL UNIQUE,   -- login identifier
    password_hash       TEXT NOT NULL,                    -- bcrypt hash only [F1-FR11]
    role                VARCHAR(20) NOT NULL
                            CHECK (role IN ('admin', 'instructor')),  -- [F1-FR3]
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,    -- false blocks login [F1-FR12]
    created_by_user_id  INTEGER REFERENCES "user"(user_id),  -- admin-created accounts (F2)
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- -----------------------------------------------------------------------------
-- Placeholder tables for 03_exams_results.sql foreign keys
-- These are NOT full Feature 3 / Feature 6 / Feature 7 implementations.
-- Other teammates will extend or replace them in their feature PRs.
-- -----------------------------------------------------------------------------

-- Required by: exam → course_offering(offering_id)
CREATE TABLE IF NOT EXISTS course (
    course_id           SERIAL PRIMARY KEY,
    course_code         VARCHAR(50) NOT NULL,
    course_name         VARCHAR(255) NOT NULL,
    created_by_user_id  INTEGER NOT NULL REFERENCES "user"(user_id)
);

-- Required by: exam → course_offering(offering_id)
CREATE TABLE IF NOT EXISTS course_offering (
    offering_id         SERIAL PRIMARY KEY,
    course_id           INTEGER NOT NULL REFERENCES course(course_id),
    term                VARCHAR(50) NOT NULL,
    section             VARCHAR(20) NOT NULL,
    instructor_user_id  INTEGER NOT NULL REFERENCES "user"(user_id)
);

-- Required by: exam_question → question(question_id)
CREATE TABLE IF NOT EXISTS question (
    question_id         SERIAL PRIMARY KEY,
    question_text       TEXT NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'active'
);

-- Required by: variant_answer_option → answer_option(answer_option_id)
CREATE TABLE IF NOT EXISTS answer_option (
    answer_option_id    SERIAL PRIMARY KEY,
    question_id         INTEGER NOT NULL REFERENCES question(question_id),
    option_text         TEXT NOT NULL,
    is_correct          BOOLEAN NOT NULL DEFAULT FALSE
);

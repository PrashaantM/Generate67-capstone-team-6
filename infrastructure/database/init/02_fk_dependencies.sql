-- =============================================================================
-- Init dependency tables for 03_exams_results.sql (not Feature 1 scope)
-- =============================================================================
--
-- 03_exams_results.sql is already on dev and references course_offering,
-- question, answer_option, and "user". These stubs match design.md ER fields
-- so Docker init succeeds. Pair 1/2 own full implementations in later PRs.
--
-- Init order: 01_schema → 02_fk_dependencies → 02_seed → 03_exams_results
-- =============================================================================

-- ER #2 Course
CREATE TABLE IF NOT EXISTS course (
    course_id           SERIAL PRIMARY KEY,
    created_by_user_id  INTEGER NOT NULL REFERENCES "user"(user_id),
    course_name         VARCHAR(255) NOT NULL,
    course_code         VARCHAR(50) NOT NULL,
    course_description  TEXT,
    status              VARCHAR(20) NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active', 'archived'))
);

-- ER #3 CourseOffering
CREATE TABLE IF NOT EXISTS course_offering (
    offering_id         SERIAL PRIMARY KEY,
    course_id           INTEGER NOT NULL REFERENCES course(course_id),
    start_date          DATE,
    end_date            DATE,
    section             VARCHAR(20) NOT NULL,
    term                VARCHAR(50) NOT NULL,
    year                INTEGER NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active', 'archived')),
    -- Kept in sync with migrations/0014_course_offering_archive_cascade.sql
    -- so fresh installs get the same schema without waiting on migrations.py.
    -- True when this offering's archived status came from its parent course
    -- being archived (a cascade), not from an explicit per-offering archive.
    archived_by_course_archive BOOLEAN NOT NULL DEFAULT FALSE
);

-- ER #6 Question
CREATE TABLE IF NOT EXISTS question (
    question_id         SERIAL PRIMARY KEY,
    question_text       TEXT NOT NULL,
    difficulty          VARCHAR(50) NOT NULL
                            CHECK (difficulty IN ('easy', 'medium', 'hard')),
    topic               VARCHAR(100),
    learning_outcome      VARCHAR(255),
    status              VARCHAR(20) NOT NULL DEFAULT 'active'
                            CHECK (status IN ('draft', 'active', 'archived'))
);

-- ER #7 AnswerOption
CREATE TABLE IF NOT EXISTS answer_option (
    answer_option_id    SERIAL PRIMARY KEY,
    question_id         INTEGER NOT NULL REFERENCES question(question_id),
    option_text         TEXT NOT NULL,
    default_label       VARCHAR(10) NOT NULL,
    is_correct          BOOLEAN NOT NULL DEFAULT FALSE
);

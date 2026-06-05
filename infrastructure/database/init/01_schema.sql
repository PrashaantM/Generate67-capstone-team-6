-- STAGE: DATABASE INITIALIZATION
-- -   Sets up the initial PostgreSQL schema for the MCQ Exam Management Platform.
-- -   This file is executed automatically the first time the database volume is created.
-- -   After initial creation, all changes must go through Alembic migrations
-- -   (backend/alembic/) to avoid breaking existing data.

-- Naming conventions:
--   Tables:  plural snake_case        (users, exam_variants)
--   Columns: singular snake_case      (created_at, owner_id)
--   Indexes: idx_<table>_<column(s)>
--   Foreign Keys: reference parent table primary key directly


\set ON_ERROR_STOP on




-- EXTENSIONS

-- Enable required PostgreSQL extensions used across the schema.
--   uuid-ossp        Provides uuid_generate_v4() for primary keys.
--   pgcrypto         Reserved for cryptographic utilities (e.g., hashing).


CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";




-- USERS TABLE

-- Stores both instructors and administrators.
-- Role-based access control is handled at the application layer.


CREATE TABLE IF NOT EXISTS users (
    id            UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    email         VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          VARCHAR(50)  NOT NULL CHECK (role IN ('instructor', 'administrator')),
    first_name    VARCHAR(100),
    last_name     VARCHAR(100),
    is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);




-- Question Banks Table
-- Logical grouping of MCQ questions owned by an instructor.


CREATE TABLE IF NOT EXISTS question_banks (
    id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    name        VARCHAR(255) NOT NULL,
    description TEXT,
    owner_id    UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);




-- Questions Table

-- Stores MCQ questions belonging to a question bank.

-- options format:
--   JSONB array of objects:
--   [
--     { "label": "A", "text": "Option text" },
--     ...
--   ]

-- correct_option:
--   zero-based index into options array


CREATE TABLE IF NOT EXISTS questions (
    id             UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    bank_id        UUID         NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
    prompt         TEXT         NOT NULL,
    options        JSONB        NOT NULL,
    correct_option INTEGER      NOT NULL,
    points         NUMERIC(5,2) NOT NULL DEFAULT 1.0,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);




-- Exams 

-- Represents an exam created from a question bank.


CREATE TABLE IF NOT EXISTS exams (
    id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    title       VARCHAR(255) NOT NULL,
    description TEXT,
    owner_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bank_id     UUID        REFERENCES question_banks(id),
    status      VARCHAR(50) NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'published', 'closed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);




-- Exam Variants

-- Each variant represents a shuffled version of an exam.

-- question_order:
--   ordered list of question UUIDs (JSONB array)

-- answer_key:
--   map of question_uuid → correct_option_index


CREATE TABLE IF NOT EXISTS exam_variants (
    id             UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    exam_id        UUID        NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    variant_label  VARCHAR(10) NOT NULL,
    question_order JSONB       NOT NULL,
    answer_key     JSONB       NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exam_id, variant_label)
);




-- Exam Results

-- Stores student submissions imported via CSV pipeline.

-- student_id:
--   external identifier (not necessarily linked to users table)

-- answers format:
--   JSONB map of question_uuid → selected_option_index


CREATE TABLE IF NOT EXISTS exam_results (
    id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    exam_id     UUID         NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    variant_id  UUID         REFERENCES exam_variants(id),
    student_id  VARCHAR(100) NOT NULL,
    score       NUMERIC(6,2),
    answers     JSONB,
    imported_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);




-- Indexes

-- Improves lookup performance for common query patterns.


CREATE INDEX IF NOT EXISTS idx_question_banks_owner_id   ON question_banks(owner_id);
CREATE INDEX IF NOT EXISTS idx_questions_bank_id          ON questions(bank_id);
CREATE INDEX IF NOT EXISTS idx_exams_owner_id             ON exams(owner_id);
CREATE INDEX IF NOT EXISTS idx_exams_status               ON exams(status);
CREATE INDEX IF NOT EXISTS idx_exam_variants_exam_id      ON exam_variants(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_exam_id       ON exam_results(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_student_id    ON exam_results(student_id);

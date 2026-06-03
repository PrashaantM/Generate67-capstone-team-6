-- MCQ Exam Management Platform — Initial Schema
--
-- PostgreSQL executes every file in /docker-entrypoint-initdb.d alphabetically
-- the FIRST time the data volume is created.  Subsequent schema changes must
-- go through Alembic migrations (backend/alembic/) so that running containers
-- are not disrupted.
--
-- Naming conventions:
--   Tables:  plural snake_case        (users, exam_variants)
--   Columns: singular snake_case      (created_at, owner_id)
--   Indexes: idx_<table>_<column(s)>
--   FKs:     reference the parent table's PK directly

\set ON_ERROR_STOP on

-- uuid_generate_v4() comes from the uuid-ossp extension.
-- pgcrypto is available for future password hashing inside SQL if needed.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── Users ────────────────────────────────────────────────────────────────────
-- Single table for both instructors and administrators; role column
-- distinguishes them so permission logic stays in the application layer.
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

-- ─── Question Banks ───────────────────────────────────────────────────────────
-- A question bank is a named collection of MCQ questions owned by an instructor.
CREATE TABLE IF NOT EXISTS question_banks (
    id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    name        VARCHAR(255) NOT NULL,
    description TEXT,
    owner_id    UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Questions ────────────────────────────────────────────────────────────────
-- options JSONB schema: [{"label": "A", "text": "Option text"}, ...]
-- correct_option: zero-based index into the options array.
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

-- ─── Exams ────────────────────────────────────────────────────────────────────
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

-- ─── Exam Variants ────────────────────────────────────────────────────────────
-- Each variant is a shuffled ordering of the parent exam's questions.
-- question_order JSONB: ordered list of question UUIDs.
-- answer_key JSONB:     {"<question_uuid>": <correct_option_index>}
CREATE TABLE IF NOT EXISTS exam_variants (
    id             UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    exam_id        UUID        NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    variant_label  VARCHAR(10) NOT NULL,
    question_order JSONB       NOT NULL,
    answer_key     JSONB       NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exam_id, variant_label)
);

-- ─── Exam Results ─────────────────────────────────────────────────────────────
-- Populated by the CSV import pipeline.  student_id is a string so it can
-- hold any institutional identifier without requiring a users record.
-- answers JSONB: {"<question_uuid>": <selected_option_index>}
CREATE TABLE IF NOT EXISTS exam_results (
    id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    exam_id     UUID         NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    variant_id  UUID         REFERENCES exam_variants(id),
    student_id  VARCHAR(100) NOT NULL,
    score       NUMERIC(6,2),
    answers     JSONB,
    imported_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_question_banks_owner_id   ON question_banks(owner_id);
CREATE INDEX IF NOT EXISTS idx_questions_bank_id          ON questions(bank_id);
CREATE INDEX IF NOT EXISTS idx_exams_owner_id             ON exams(owner_id);
CREATE INDEX IF NOT EXISTS idx_exams_status               ON exams(status);
CREATE INDEX IF NOT EXISTS idx_exam_variants_exam_id      ON exam_variants(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_exam_id       ON exam_results(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_student_id    ON exam_results(student_id);

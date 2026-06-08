CREATE TABLE IF NOT EXISTS exam (
    exam_id SERIAL PRIMARY KEY,
    offering_id INTEGER NOT NULL REGERENCES course_offering(offering_id) ON DELETE CASCADE,
    created_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    exam_title VARCHAR(255) NOT NULL,
    exam_date DATE,
    instructions TEXT,
    total_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','finalized', 'archived')),
    created TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS exam_question (
    exam_question_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES question(question_id) ON DELETE CASCADE,
    question_number INTEGER NOT NULL,
    marks NUMERIC(6,2) NOT NULL DEFAULT 1,
    UNIQUE (exam_id, question_number),
    UNIQUE (exam_id, question_id),
);

CREATE TABLE IF NOT EXISTS exam_variant (
    variant_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    variant_label VARCHAR(50) NOT NULL,
    generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20) NOT NULL DEFAULT 'generated'
        CHECK (status IN ('generated', 'finalized', 'exported')),
    UNIQUE (exam_id, variant_label),
);

CREATE TABLE IF NOT EXISTS variant_question (
    variant_question_id SERIAL PRIMARY KEY,
    variant_id INTEGER NOT NULL REFERENCES exam_variant(variant_id) ON DELETE CASCADE,
    exam_question_id INTEGER NOT NULL REFERENCES question(question_id) ON DELETE CASCADE,
    question_number INTEGER NOT NULL,
    marks NUMERIC(6,2) NOT NULL DEFAULT 1,
    UNIQUE (variant_id, question_number),
    UNIQUE (variant_id, exam_question_id),
);
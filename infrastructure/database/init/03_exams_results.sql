CREATE TABLE IF NOT EXISTS exam (
    exam_id SERIAL PRIMARY KEY,
    offering_id INTEGER NOT NULL REFERENCES course_offering(offering_id) ON DELETE CASCADE,
    created_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    exam_title VARCHAR(255) NOT NULL,
    exam_date DATE,
    instructions TEXT,
    total_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'finalized', 'archived')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS exam_question (
    exam_question_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES question(question_id) ON DELETE CASCADE,
    question_number INTEGER NOT NULL,
    marks NUMERIC(6,2) NOT NULL DEFAULT 1,
    is_mandatory BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (exam_id, question_number),
    UNIQUE (exam_id, question_id)
);


CREATE TABLE IF NOT EXISTS exam_construction_config (
    exam_id INTEGER PRIMARY KEY REFERENCES exam(exam_id) ON DELETE CASCADE,
    number_of_versions INTEGER NOT NULL DEFAULT 1 CHECK (number_of_versions > 0),
    questions_per_exam INTEGER NOT NULL DEFAULT 0 CHECK (questions_per_exam >= 0),
    shuffle_questions BOOLEAN NOT NULL DEFAULT TRUE,
    shuffle_answers BOOLEAN NOT NULL DEFAULT TRUE,
    difficulty_distribution JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS exam_question_pool (
    pool_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    bank_id INTEGER NOT NULL REFERENCES question_bank(bank_id) ON DELETE CASCADE,
    questions_to_draw INTEGER CHECK (
        questions_to_draw IS NULL OR questions_to_draw > 0
    ),
    difficulty_distribution JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (exam_id, bank_id)
);

CREATE TABLE IF NOT EXISTS exam_variant (
    variant_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    variant_label VARCHAR(50) NOT NULL,
    generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20) NOT NULL DEFAULT 'generated'
        CHECK (status IN ('generated', 'finalized', 'exported')),
    UNIQUE (exam_id, variant_label)
);

CREATE TABLE IF NOT EXISTS variant_question (
    variant_question_id SERIAL PRIMARY KEY,
    variant_id INTEGER NOT NULL REFERENCES exam_variant(variant_id) ON DELETE CASCADE,
    exam_question_id INTEGER NOT NULL REFERENCES exam_question(exam_question_id) ON DELETE CASCADE,
    question_number INTEGER NOT NULL,
    UNIQUE (variant_id, question_number),
    UNIQUE (variant_id, exam_question_id)
);

CREATE TABLE IF NOT EXISTS variant_answer_option (
    variant_answer_option_id SERIAL PRIMARY KEY,
    variant_question_id INTEGER NOT NULL REFERENCES variant_question(variant_question_id) ON DELETE CASCADE,
    answer_option_id INTEGER NOT NULL REFERENCES answer_option(answer_option_id) ON DELETE CASCADE,
    option_label VARCHAR(10) NOT NULL,
    UNIQUE (variant_question_id, answer_option_id),
    UNIQUE (variant_question_id, option_label)
);

CREATE TABLE IF NOT EXISTS student (
    student_id SERIAL PRIMARY KEY,
    student_number VARCHAR(50) NOT NULL UNIQUE,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    email VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS result_upload (
    upload_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    uploaded_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    upload_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20) NOT NULL DEFAULT 'uploaded'
        CHECK (status IN ('uploaded', 'validated', 'processed', 'failed'))
);

CREATE TABLE IF NOT EXISTS student_exam_result (
    student_exam_result_id SERIAL PRIMARY KEY,
    upload_id INTEGER NOT NULL REFERENCES result_upload(upload_id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES student(student_id) ON DELETE CASCADE,
    variant_id INTEGER NOT NULL REFERENCES exam_variant(variant_id) ON DELETE CASCADE,
    total_score NUMERIC(6,2) NOT NULL DEFAULT 0,
    percentage NUMERIC(5,2),
    UNIQUE (upload_id, student_id)
);

CREATE TABLE IF NOT EXISTS student_question_response (
    student_question_response_id SERIAL PRIMARY KEY,
    student_exam_result_id INTEGER NOT NULL REFERENCES student_exam_result(student_exam_result_id) ON DELETE CASCADE,
    variant_question_id INTEGER NOT NULL REFERENCES variant_question(variant_question_id) ON DELETE CASCADE,
    selected_variant_answer_option_id INTEGER REFERENCES variant_answer_option(variant_answer_option_id) ON DELETE SET NULL,
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    marks_awarded NUMERIC(6,2) NOT NULL DEFAULT 0,
    UNIQUE (student_exam_result_id, variant_question_id)
);
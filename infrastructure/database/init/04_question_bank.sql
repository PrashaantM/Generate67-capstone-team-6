CREATE TABLE IF NOT EXISTS question_bank (
    bank_id            SERIAL PRIMARY KEY,
    course_id          INTEGER NOT NULL REFERENCES "course"(course_id),
    created_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id),
    bank_name          VARCHAR(200) NOT NULL,
    description        TEXT,
    status             VARCHAR(20) NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active', 'archived')),
    archived_at        TIMESTAMP,
    created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    difficulty         VARCHAR(20) CHECK (difficulty IN ('easy', 'medium', 'hard')),
    topics             TEXT[],
    learning_outcomes  TEXT[]
);

CREATE TABLE IF NOT EXISTS question_bank_question (
    question_bank_question_id SERIAL PRIMARY KEY,
    bank_id          INTEGER NOT NULL REFERENCES "question_bank"(bank_id) ON DELETE CASCADE,
    question_id      INTEGER NOT NULL REFERENCES "question"(question_id) ON DELETE CASCADE,
    source_label     VARCHAR(10),
    source_exam_name VARCHAR(100),
    source_year      INTEGER,
    notes            TEXT,
    CONSTRAINT uq_combination UNIQUE (bank_id, question_id)
);
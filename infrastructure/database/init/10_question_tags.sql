-- Historical tags for questions.
--
-- question_tag holds the current set of tags on a question.
-- question_tag_history is an append-only audit trail of every tag
-- add/remove, recording who made the change and when.

CREATE TABLE IF NOT EXISTS question_tag (
    question_tag_id SERIAL PRIMARY KEY,
    question_id     INTEGER NOT NULL REFERENCES question(question_id) ON DELETE CASCADE,
    tag             VARCHAR(100) NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (question_id, tag)
);

CREATE TABLE IF NOT EXISTS question_tag_history (
    question_tag_history_id SERIAL PRIMARY KEY,
    question_id             INTEGER NOT NULL REFERENCES question(question_id) ON DELETE CASCADE,
    tag                     VARCHAR(100) NOT NULL,
    action                  VARCHAR(10) NOT NULL CHECK (action IN ('added', 'removed')),
    changed_by_user_id      INTEGER REFERENCES "user"(user_id) ON DELETE SET NULL,
    changed_at              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_question_tag_question_id
    ON question_tag (question_id);

CREATE INDEX IF NOT EXISTS idx_question_tag_history_question_id
    ON question_tag_history (question_id);

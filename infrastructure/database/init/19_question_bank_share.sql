-- =============================================================================
-- UR2.27 — Question bank sharing across instructors
-- FR3.6 — Share a question bank with selected instructors/co-instructors/TAs
-- FR3.7 — Assign access permission when sharing: view, copy, edit, manage
-- FR3.8 — Reuse/copy a shared question bank into another course (copy/edit/manage)
-- =============================================================================
--
-- Deliberately separate from course_member (UR2.20): course_member grants
-- access to an entire course, while a question_bank_share row grants access
-- to exactly one bank at one of four permission levels. The bank owner is
-- always implicitly at "manage" level and never needs a row here.
-- =============================================================================

CREATE TABLE IF NOT EXISTS question_bank_share (
    share_id     SERIAL PRIMARY KEY,
    bank_id      INTEGER NOT NULL REFERENCES question_bank(bank_id) ON DELETE CASCADE,
    user_id      INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    permission   VARCHAR(10) NOT NULL
        CHECK (permission IN ('view', 'copy', 'edit', 'manage')),
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (bank_id, user_id)
);

-- list_shared_with_me filters by user_id alone; the UNIQUE(bank_id, user_id)
-- index above leads with bank_id, so it can't serve that lookup.
CREATE INDEX IF NOT EXISTS idx_question_bank_share_user_id
    ON question_bank_share (user_id);

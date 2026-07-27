-- =============================================================================
-- UR2.27 — Question bank sharing across instructors
-- FR3.6 — Share a question bank with selected instructors
-- FR3.7 — Assign view or edit permission when sharing
-- =============================================================================
--
-- Deliberately separate from course_member (UR2.20): course_member grants
-- access to an entire course, while a question_bank_share row grants access
-- to exactly one bank at view or edit level.
--
-- can_manage_shares is a delegated capability, independent of view/edit: a
-- share holder with this flag set can add/remove/change other shares on the
-- bank, but only the bank creator can grant or revoke the flag itself (no
-- delegation chains).
-- =============================================================================

CREATE TABLE IF NOT EXISTS question_bank_share (
    share_id           SERIAL PRIMARY KEY,
    bank_id            INTEGER NOT NULL REFERENCES question_bank(bank_id) ON DELETE CASCADE,
    user_id            INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    permission         VARCHAR(10) NOT NULL
        CHECK (permission IN ('view', 'edit')),
    can_manage_shares  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (bank_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_question_bank_share_user_id
    ON question_bank_share (user_id);

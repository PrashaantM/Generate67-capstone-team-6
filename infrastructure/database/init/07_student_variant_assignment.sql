-- =============================================================================
-- Feature 5 / Feature 13: Student variant assignment (Issue #278)
-- =============================================================================
--
-- Records which exam variant each roster student is assigned for a given exam.
--
-- UR2.13 — Track which student receives which variant.
-- UR2.16 — Track which students receive which version for scoring alignment.
-- FR13.5 — Support assigning variants for students where roster data exists.
--
-- Depends on: exam, exam_variant, student, offering_roster
-- =============================================================================

CREATE TABLE IF NOT EXISTS student_variant_assignment (
    assignment_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES student(student_id) ON DELETE CASCADE,
    variant_id INTEGER NOT NULL REFERENCES exam_variant(variant_id) ON DELETE CASCADE,
    assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (exam_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_student_variant_assignment_exam
    ON student_variant_assignment (exam_id);

-- =============================================================================
-- Feature 5: Student roster per course offering (Thanmay — Issue #158)
-- =============================================================================
--
-- Links existing student records (03_exams_results.sql, ER #13) to a course
-- offering (02_fk_dependencies.sql, ER #3). Instructors manage roster entries
-- per offering; students do not log into the system.
--
-- UR2.8 — Instructor must be able to manage student rosters for a course offering.
-- FR5.1 — System must store roster entries linked to the correct course offering.
--
-- Depends on: course_offering, student (already created in earlier init scripts)
-- Does not modify: course, course_offering (Feature 4 — Khushi)
-- =============================================================================

CREATE TABLE IF NOT EXISTS offering_roster (
    offering_roster_id SERIAL PRIMARY KEY,
    offering_id INTEGER NOT NULL REFERENCES course_offering(offering_id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES student(student_id) ON DELETE CASCADE,
    enrolled_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (offering_id, student_id)
);

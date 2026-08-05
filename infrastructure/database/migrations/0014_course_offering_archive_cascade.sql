-- Tracks whether a course_offering's archived status was caused by archiving
-- its parent course (a cascade), as opposed to the instructor explicitly
-- archiving that offering on its own. Without this, unarchiving a course
-- couldn't tell the two apart and incorrectly unarchived every offering,
-- including ones that were already archived independently beforehand.
-- Idempotent: safe to re-run on every backend startup.

ALTER TABLE course_offering
    ADD COLUMN IF NOT EXISTS archived_by_course_archive BOOLEAN NOT NULL DEFAULT FALSE;

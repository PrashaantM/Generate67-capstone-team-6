-- =============================================================================
-- UR2.20 — Course collaboration (co-instructors)
-- FR2.1  — Anonymized roster IDs
-- =============================================================================
--
-- Adds a course_member join table so a course owner (course.created_by_user_id)
-- can add other instructors as co-instructors with access to the same course.
-- user_can_access_course() centralizes the "owner OR member" check so routers
-- can gate read/collaborate access with a single predicate instead of
-- repeating `c.created_by_user_id = $N` everywhere. Ownership-only actions
-- (renaming/archiving a course, creating offerings, managing collaborators)
-- keep checking created_by_user_id directly.
--
-- Also adds student.anonymous_id (FR2.1) so rosters can be displayed with a
-- stable, non-identifying label instead of student_number/name/email.
-- =============================================================================

CREATE TABLE IF NOT EXISTS course_member (
    course_member_id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES course(course_id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL DEFAULT 'co_instructor'
        CHECK (role IN ('co_instructor')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (course_id, user_id)
);

CREATE OR REPLACE FUNCTION user_can_access_course(p_course_id INTEGER, p_user_id INTEGER)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM course c
    WHERE c.course_id = p_course_id
      AND (
        c.created_by_user_id = p_user_id
        OR EXISTS (
          SELECT 1 FROM course_member cm
          WHERE cm.course_id = c.course_id AND cm.user_id = p_user_id
        )
      )
  );
$$;

-- Second seed instructor so course-collaboration flows have someone to add
-- as a co-instructor in local/dev environments. Same shared dev password
-- hash as the other seed accounts (see 02_seed.sql for the plaintext value
-- and regeneration command).
INSERT INTO "user" (
    first_name,
    last_name,
    email,
    password_hash,
    role,
    is_active
)
VALUES
    (
        'Instructor',
        'Two',
        'instructor2@example.com',
        '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
        'instructor',
        TRUE
    )
ON CONFLICT (email) DO NOTHING;

-- Nullable first so the backfill below can populate existing rows before any
-- NOT NULL / uniqueness constraint is added.
ALTER TABLE student ADD COLUMN IF NOT EXISTS anonymous_id VARCHAR(32);

UPDATE student SET anonymous_id = 'S' || LPAD(student_id::text, 6, '0')
    WHERE anonymous_id IS NULL;

-- Partial (not full) unique index: anonymous_id is only ever NULL for a
-- fleeting instant between INSERT and the backfill UPDATE that assigns it
-- (see roster_enrollment.py), so a full UNIQUE constraint would need every
-- new row to already know its own student_id before insert.
CREATE UNIQUE INDEX IF NOT EXISTS student_anonymous_id_unique
    ON student (anonymous_id)
    WHERE anonymous_id IS NOT NULL;

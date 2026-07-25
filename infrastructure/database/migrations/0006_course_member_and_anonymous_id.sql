-- Migration counterpart of infrastructure/database/init/18_course_member_and_anonymous_id.sql
-- (see that file for the full rationale). Init-only scripts never run
-- against an already-initialized Docker volume, so the same DDL/backfill
-- needs to be replayed here for existing deployments. Every statement is
-- guarded so this is safe to run more than once.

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

ALTER TABLE student ADD COLUMN IF NOT EXISTS anonymous_id VARCHAR(32);

UPDATE student SET anonymous_id = 'S' || LPAD(student_id::text, 6, '0')
    WHERE anonymous_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS student_anonymous_id_unique
    ON student (anonymous_id)
    WHERE anonymous_id IS NOT NULL;

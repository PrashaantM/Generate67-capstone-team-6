-- =============================================================================
-- UR2.20 — Course collaboration (co-instructors)
-- FR2.1  — Anonymized roster IDs
-- FR12.1 — Student PII lifecycle support
-- =============================================================================
--
-- course_member provides owner/member course access. Student anonymous IDs are
-- stable opaque pseudonyms generated independently from student_id and
-- student_number and remain after direct PII is scrubbed.
-- =============================================================================

CREATE TABLE IF NOT EXISTS course_member (
    course_member_id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES course(course_id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL DEFAULT 'co_instructor'
        CHECK (role IN ('co_instructor', 'ta')),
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

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE student
    ADD COLUMN IF NOT EXISTS anonymous_id VARCHAR(32);
ALTER TABLE student
    ADD COLUMN IF NOT EXISTS pii_scrubbed_at TIMESTAMPTZ;
ALTER TABLE student
    ADD COLUMN IF NOT EXISTS pii_scrubbed_by INTEGER;
ALTER TABLE student
    ALTER COLUMN student_number DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'student_pii_scrubbed_by_fkey'
          AND conrelid = 'student'::regclass
    ) THEN
        ALTER TABLE student
            ADD CONSTRAINT student_pii_scrubbed_by_fkey
            FOREIGN KEY (pii_scrubbed_by)
            REFERENCES "user"(user_id)
            ON DELETE SET NULL;
    END IF;
END
$$;

UPDATE student
SET anonymous_id = 'STU-' || UPPER(ENCODE(gen_random_bytes(12), 'hex'))
WHERE anonymous_id IS NULL
   OR anonymous_id ~ '^S[0-9]{6}$';

ALTER TABLE student
    ALTER COLUMN anonymous_id SET NOT NULL;

ALTER TABLE student
    ALTER COLUMN anonymous_id SET DEFAULT (
        'STU-' || UPPER(ENCODE(gen_random_bytes(12), 'hex'))
    );

DROP INDEX IF EXISTS student_anonymous_id_unique;
CREATE UNIQUE INDEX IF NOT EXISTS student_anonymous_id_unique
    ON student (anonymous_id);

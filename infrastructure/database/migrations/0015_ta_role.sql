-- Add the global teaching-assistant user role and course-member role.
-- PostgreSQL names inline CHECK constraints after the table/column by default,
-- so drop every check constraint on the affected columns before recreating it.

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE con.contype = 'c'
      AND rel.relname = 'user'
      AND nsp.nspname = current_schema()
      AND att.attname = 'role'
  LOOP
    EXECUTE format('ALTER TABLE "user" DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE "user"
  ADD CONSTRAINT user_role_check CHECK (role IN ('admin', 'instructor', 'ta'));

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE con.contype = 'c'
      AND rel.relname = 'course_member'
      AND nsp.nspname = current_schema()
      AND att.attname = 'role'
  LOOP
    EXECUTE format('ALTER TABLE course_member DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE course_member
  ADD CONSTRAINT course_member_role_check CHECK (role IN ('co_instructor', 'ta'));

CREATE OR REPLACE FUNCTION user_can_manage_course(p_course_id INTEGER, p_user_id INTEGER)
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
          WHERE cm.course_id = c.course_id
            AND cm.user_id = p_user_id
            AND cm.role = 'co_instructor'
        )
      )
  );
$$;

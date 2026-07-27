-- Teaching assistant role support.  Run after 18_course_member_and_anonymous_id.sql.
-- Course access includes all members; management excludes TAs.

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
          SELECT 1
          FROM course_member cm
          WHERE cm.course_id = c.course_id
            AND cm.user_id = p_user_id
            AND cm.role = 'co_instructor'
        )
      )
  );
$$;

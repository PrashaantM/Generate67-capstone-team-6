-- Teaching assistant role support. Run after the existing schema initialization scripts.
-- A course_member row identifies the TA as a collaborator, but grants no data
-- access by itself. Access is assigned per offering and per read-only workflow.

CREATE TABLE IF NOT EXISTS offering_ta_assignment (
    offering_ta_assignment_id SERIAL PRIMARY KEY,
    offering_id INTEGER NOT NULL REFERENCES course_offering(offering_id) ON DELETE CASCADE,
    ta_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    assigned_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id),
    can_view_exams BOOLEAN NOT NULL DEFAULT FALSE,
    can_view_roster BOOLEAN NOT NULL DEFAULT FALSE,
    can_view_results BOOLEAN NOT NULL DEFAULT FALSE,
    can_view_analytics BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (offering_id, ta_user_id)
);

CREATE INDEX IF NOT EXISTS offering_ta_assignment_ta_idx
    ON offering_ta_assignment (ta_user_id, offering_id);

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

CREATE OR REPLACE FUNCTION user_can_access_offering(
    p_offering_id INTEGER,
    p_user_id INTEGER,
    p_permission TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM course_offering co
    JOIN course c ON c.course_id = co.course_id
    WHERE co.offering_id = p_offering_id
      AND (
        user_can_manage_course(c.course_id, p_user_id)
        OR EXISTS (
          SELECT 1
          FROM offering_ta_assignment ota
          WHERE ota.offering_id = co.offering_id
            AND ota.ta_user_id = p_user_id
            AND (
              p_permission IS NULL
              OR (p_permission = 'exams' AND ota.can_view_exams)
              OR (p_permission = 'roster' AND ota.can_view_roster)
              OR (p_permission = 'results' AND ota.can_view_results)
              OR (p_permission = 'analytics' AND ota.can_view_analytics)
            )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION user_can_access_course(p_course_id INTEGER, p_user_id INTEGER)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT user_can_manage_course(p_course_id, p_user_id)
      OR EXISTS (
        SELECT 1
        FROM course_offering co
        JOIN offering_ta_assignment ota ON ota.offering_id = co.offering_id
        WHERE co.course_id = p_course_id
          AND ota.ta_user_id = p_user_id
      );
$$;

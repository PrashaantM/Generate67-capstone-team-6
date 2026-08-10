-- Attach the seeded TA to DEMO101 so TA login demos are not empty.
-- Requires: 02_seed.sql users, 07_demo_results_seed.sql DEMO101, 24_ta_role.sql.

DO $$
DECLARE
    instructor_id INTEGER;
    ta_id INTEGER;
    demo_course_id INTEGER;
    demo_offering_id INTEGER;
BEGIN
    SELECT user_id INTO instructor_id FROM "user" WHERE email = 'instructor@example.com';
    SELECT user_id INTO ta_id FROM "user" WHERE email = 'ta@example.com' AND role = 'ta';

    IF instructor_id IS NULL OR ta_id IS NULL THEN
        RAISE NOTICE 'Skipping demo TA access seed: instructor or TA account missing';
        RETURN;
    END IF;

    SELECT course_id INTO demo_course_id
    FROM course
    WHERE created_by_user_id = instructor_id
      AND course_code = 'DEMO101'
    LIMIT 1;

    IF demo_course_id IS NULL THEN
        RAISE NOTICE 'Skipping demo TA access seed: DEMO101 course missing';
        RETURN;
    END IF;

    SELECT offering_id INTO demo_offering_id
    FROM course_offering
    WHERE course_id = demo_course_id
    ORDER BY offering_id
    LIMIT 1;

    IF demo_offering_id IS NULL THEN
        RAISE NOTICE 'Skipping demo TA access seed: DEMO101 offering missing';
        RETURN;
    END IF;

    INSERT INTO course_member (course_id, user_id, role)
    VALUES (demo_course_id, ta_id, 'ta')
    ON CONFLICT (course_id, user_id) DO UPDATE
    SET role = 'ta';

    INSERT INTO offering_ta_assignment (
        offering_id,
        ta_user_id,
        assigned_by_user_id,
        can_view_exams,
        can_view_roster,
        can_view_results,
        can_view_analytics
    )
    VALUES (
        demo_offering_id,
        ta_id,
        instructor_id,
        TRUE,
        TRUE,
        TRUE,
        TRUE
    )
    ON CONFLICT (offering_id, ta_user_id) DO UPDATE
    SET can_view_exams = EXCLUDED.can_view_exams,
        can_view_roster = EXCLUDED.can_view_roster,
        can_view_results = EXCLUDED.can_view_results,
        can_view_analytics = EXCLUDED.can_view_analytics,
        assigned_by_user_id = EXCLUDED.assigned_by_user_id,
        updated_at = CURRENT_TIMESTAMP;

    RAISE NOTICE 'Demo TA access granted on DEMO101 offering_id=%', demo_offering_id;
END $$;

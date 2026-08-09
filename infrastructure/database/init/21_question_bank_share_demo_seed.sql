-- Demo seed for UR2.27 question-bank sharing between two instructors.
-- Safe to re-run: uses email lookups and skips rows that already exist.

DROP FUNCTION IF EXISTS _seed_share_workflow_bank(INTEGER, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS _seed_share_demo_access(INTEGER, INTEGER, TEXT, TEXT);

-- Helper: ensure a course-owned bank exists with three MCQ questions.
CREATE OR REPLACE FUNCTION _seed_share_workflow_bank(
    owner_user_id INTEGER,
    p_course_code TEXT,
    p_bank_name TEXT,
    p_bank_description TEXT
) RETURNS VOID AS $$
DECLARE
    target_course_id INTEGER;
    target_bank_id INTEGER;
    q1_id INTEGER;
    q2_id INTEGER;
    q3_id INTEGER;
BEGIN
    SELECT course_id INTO target_course_id
    FROM course
    WHERE created_by_user_id = owner_user_id
      AND course.course_code = p_course_code
    LIMIT 1;

    IF target_course_id IS NULL THEN
        RETURN;
    END IF;

    SELECT bank_id INTO target_bank_id
    FROM question_bank
    WHERE course_id = target_course_id
      AND created_by_user_id = owner_user_id
      AND bank_name = p_bank_name
    LIMIT 1;

    IF target_bank_id IS NULL THEN
        INSERT INTO question_bank (
            course_id, created_by_user_id, bank_name, description, status
        )
        VALUES (
            target_course_id,
            owner_user_id,
            p_bank_name,
            p_bank_description,
            'active'
        )
        RETURNING bank_id INTO target_bank_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM question_bank_question WHERE bank_id = target_bank_id
    ) THEN
        RETURN;
    END IF;

    INSERT INTO question (question_text, difficulty, topic, learning_outcome, status)
    VALUES ('Share demo Q1: What is 2 + 2?', 'easy', 'Arithmetic', 'Basic math', 'active')
    RETURNING question_id INTO q1_id;

    INSERT INTO question (question_text, difficulty, topic, learning_outcome, status)
    VALUES ('Share demo Q2: Which HTTP status means success?', 'medium', 'Web', 'HTTP basics', 'active')
    RETURNING question_id INTO q2_id;

    INSERT INTO question (question_text, difficulty, topic, learning_outcome, status)
    VALUES ('Share demo Q3: What does CPU stand for?', 'easy', 'Computing', 'Hardware terms', 'active')
    RETURNING question_id INTO q3_id;

    INSERT INTO answer_option (question_id, option_text, default_label, is_correct) VALUES
        (q1_id, '3', 'A', FALSE), (q1_id, '4', 'B', TRUE), (q1_id, '5', 'C', FALSE),
        (q2_id, '404', 'A', FALSE), (q2_id, '200', 'B', TRUE), (q2_id, '500', 'C', FALSE),
        (q3_id, 'Central Processing Unit', 'A', TRUE),
        (q3_id, 'Computer Personal Unit', 'B', FALSE),
        (q3_id, 'Core Program Utility', 'C', FALSE);

    INSERT INTO question_bank_question (bank_id, question_id)
    VALUES (target_bank_id, q1_id), (target_bank_id, q2_id), (target_bank_id, q3_id);

    UPDATE question_bank
    SET difficulty = 'easy',
        topics = ARRAY['Arithmetic', 'Web', 'Computing'],
        learning_outcomes = ARRAY['Basic math', 'HTTP basics', 'Hardware terms']
    WHERE bank_id = target_bank_id;
END;
$$ LANGUAGE plpgsql;

-- Helper: share a named demo bank between the two instructors.
CREATE OR REPLACE FUNCTION _seed_share_demo_access(
    owner_user_id INTEGER,
    invitee_user_id INTEGER,
    p_bank_name TEXT,
    permission_level TEXT
) RETURNS VOID AS $$
DECLARE
    target_bank_id INTEGER;
BEGIN
    SELECT qb.bank_id INTO target_bank_id
    FROM question_bank qb
    WHERE qb.created_by_user_id = owner_user_id
      AND qb.bank_name = p_bank_name
    LIMIT 1;

    IF target_bank_id IS NULL THEN
        RETURN;
    END IF;

    INSERT INTO question_bank_share (bank_id, user_id, permission)
    VALUES (target_bank_id, invitee_user_id, permission_level)
    ON CONFLICT (bank_id, user_id) DO NOTHING;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    instructor1_id INTEGER;
    instructor2_id INTEGER;
    inst2_course_id INTEGER;
    collab_course_id INTEGER;
    loser_id INTEGER;
    exam_count INTEGER;
BEGIN
    SELECT user_id INTO instructor1_id FROM "user" WHERE email = 'instructor@example.com';
    SELECT user_id INTO instructor2_id FROM "user" WHERE email = 'instructor2@example.com';

    IF instructor1_id IS NULL OR instructor2_id IS NULL THEN
        RAISE NOTICE 'Skipping share demo seed: instructor accounts not found';
        RETURN;
    END IF;

    -- Instructor 2 needs their own course to create banks and share back.
    -- Prefer rows that already hold exams/results, then banks, then normalized code.
    SELECT course_id INTO inst2_course_id
    FROM course
    WHERE created_by_user_id = instructor2_id
      AND course_code IN ('INST101', 'INST2-101')
    ORDER BY (
        SELECT COUNT(*)
        FROM course_offering co
        JOIN exam e ON e.offering_id = co.offering_id
        WHERE co.course_id = course.course_id
    ) DESC,
    (
        SELECT COUNT(*) FROM question_bank qb WHERE qb.course_id = course.course_id
    ) DESC,
    CASE WHEN course_code = 'INST101' THEN 0 ELSE 1 END,
    course_id ASC
    LIMIT 1;

    IF inst2_course_id IS NULL THEN
        INSERT INTO course (
            created_by_user_id, course_name, course_code, course_description, status
        )
        VALUES (
            instructor2_id,
            'Instructor Two Course',
            'INST101',
            'Owned by instructor2@example.com for UR2.27 share demos.',
            'active'
        )
        RETURNING course_id INTO inst2_course_id;

        INSERT INTO course_offering (
            course_id, start_date, end_date, section, term, year, status
        )
        VALUES (
            inst2_course_id,
            CURRENT_DATE,
            CURRENT_DATE + INTERVAL '4 months',
            '001',
            'Fall',
            2026,
            'active'
        );
    ELSE
        UPDATE course
        SET course_code = 'INST101',
            course_name = 'Instructor Two Course',
            course_description = 'Owned by instructor2@example.com for UR2.27 share demos.',
            status = 'active'
        WHERE course_id = inst2_course_id;
    END IF;

    -- Merge duplicates onto the keeper. Never cascade-delete exam/result state.
    FOR loser_id IN
        SELECT course_id
        FROM course
        WHERE created_by_user_id = instructor2_id
          AND course_code IN ('INST101', 'INST2-101')
          AND course_id <> inst2_course_id
    LOOP
        UPDATE question_bank
        SET course_id = inst2_course_id
        WHERE course_id = loser_id;

        UPDATE question_label
        SET course_id = inst2_course_id
        WHERE course_id = loser_id;

        INSERT INTO course_member (course_id, user_id, role)
        SELECT inst2_course_id, cm.user_id, cm.role
        FROM course_member cm
        WHERE cm.course_id = loser_id
        ON CONFLICT (course_id, user_id) DO NOTHING;

        DELETE FROM course_member WHERE course_id = loser_id;

        SELECT COUNT(*) INTO exam_count
        FROM course_offering co
        JOIN exam e ON e.offering_id = co.offering_id
        WHERE co.course_id = loser_id;

        IF exam_count > 0 THEN
            UPDATE course
            SET course_code = 'OLD' || LPAD((loser_id % 1000)::text, 3, '0'),
                course_name = course_name || ' (legacy duplicate)'
            WHERE course_id = loser_id;
            RAISE NOTICE
                'Preserved INST duplicate course_id=% with % exam(s); parked as non-demo code',
                loser_id, exam_count;
        ELSE
            DELETE FROM course_offering WHERE course_id = loser_id;
            DELETE FROM course WHERE course_id = loser_id;
        END IF;
    END LOOP;

    -- UR2.20 collab course: instructor1 owns, instructor2 is co-instructor.
    SELECT course_id INTO collab_course_id
    FROM course
    WHERE created_by_user_id = instructor1_id
      AND course_code IN ('COLL101', 'COLLAB101')
    ORDER BY (
        SELECT COUNT(*)
        FROM course_offering co
        JOIN exam e ON e.offering_id = co.offering_id
        WHERE co.course_id = course.course_id
    ) DESC,
    (
        SELECT COUNT(*) FROM course_member cm WHERE cm.course_id = course.course_id
    ) DESC,
    (
        SELECT COUNT(*) FROM question_bank qb WHERE qb.course_id = course.course_id
    ) DESC,
    CASE WHEN course_code = 'COLL101' THEN 0 ELSE 1 END,
    course_id ASC
    LIMIT 1;

    IF collab_course_id IS NULL THEN
        INSERT INTO course (
            created_by_user_id, course_name, course_code, course_description, status
        )
        VALUES (
            instructor1_id,
            'Collab Demo Course',
            'COLL101',
            'Course collaboration demo (UR2.20).',
            'active'
        )
        RETURNING course_id INTO collab_course_id;

        INSERT INTO course_offering (
            course_id, start_date, end_date, section, term, year, status
        )
        VALUES (
            collab_course_id,
            CURRENT_DATE,
            CURRENT_DATE + INTERVAL '4 months',
            '001',
            'Fall',
            2026,
            'active'
        );
    ELSE
        UPDATE course
        SET course_code = 'COLL101',
            course_name = 'Collab Demo Course',
            course_description = 'Course collaboration demo (UR2.20).',
            status = 'active'
        WHERE course_id = collab_course_id;
    END IF;

    FOR loser_id IN
        SELECT course_id
        FROM course
        WHERE created_by_user_id = instructor1_id
          AND course_code IN ('COLL101', 'COLLAB101')
          AND course_id <> collab_course_id
    LOOP
        UPDATE question_bank
        SET course_id = collab_course_id
        WHERE course_id = loser_id;

        UPDATE question_label
        SET course_id = collab_course_id
        WHERE course_id = loser_id;

        INSERT INTO course_member (course_id, user_id, role)
        SELECT collab_course_id, cm.user_id, cm.role
        FROM course_member cm
        WHERE cm.course_id = loser_id
        ON CONFLICT (course_id, user_id) DO NOTHING;

        DELETE FROM course_member WHERE course_id = loser_id;

        SELECT COUNT(*) INTO exam_count
        FROM course_offering co
        JOIN exam e ON e.offering_id = co.offering_id
        WHERE co.course_id = loser_id;

        IF exam_count > 0 THEN
            UPDATE course
            SET course_code = 'OLD' || LPAD((loser_id % 1000)::text, 3, '0'),
                course_name = course_name || ' (legacy duplicate)'
            WHERE course_id = loser_id;
            RAISE NOTICE
                'Preserved COLL duplicate course_id=% with % exam(s); parked as non-demo code',
                loser_id, exam_count;
        ELSE
            DELETE FROM course_offering WHERE course_id = loser_id;
            DELETE FROM course WHERE course_id = loser_id;
        END IF;
    END LOOP;

    IF NOT EXISTS (
        SELECT 1 FROM course_member
        WHERE course_id = collab_course_id AND user_id = instructor2_id
    ) THEN
        INSERT INTO course_member (course_id, user_id, role)
        VALUES (collab_course_id, instructor2_id, 'co_instructor');
    END IF;

    -- Stable question banks with sample questions for UR2.27 manual + smoke testing.
    PERFORM _seed_share_workflow_bank(
        instructor1_id,
        'DEMO101',
        'Share Workflow Demo',
        'Pre-seeded bank on DEMO101 for share testing (instructor1 → instructor2).'
    );
    PERFORM _seed_share_workflow_bank(
        instructor2_id,
        'INST101',
        'Instructor Two Demo Bank',
        'Pre-seeded bank on INST101 for share testing (instructor2 → instructor1).'
    );

    -- Pre-share demo banks so both instructors can test immediately.
    PERFORM _seed_share_demo_access(instructor1_id, instructor2_id, 'Share Workflow Demo', 'view');
    PERFORM _seed_share_demo_access(instructor2_id, instructor1_id, 'Instructor Two Demo Bank', 'edit');
END $$;

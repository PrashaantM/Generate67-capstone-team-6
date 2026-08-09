-- infrastructure/database/init/07_demo_results_seed.sql
-- Local demo seed for Results Upload + Analysis.
-- Instructor: instructor@example.com
--
-- Course codes follow the UI rule: exactly 4 letters + 3 digits (e.g. DEMO101).
--
-- Stays numbered 07 (before 20_question_labels.sql's one-time topic ->
-- question_label backfill) on purpose, so these demo questions get label
-- rows too instead of ending up with a topic but no label. That means it
-- also runs before 26_exam_ready_status.sql, which is why the exam.status
-- literal below is 'finalized', not 'ready': 'finalized' is what the
-- exam_status_check constraint allows at this point in the init sequence
-- (added by 17_exam_ongoing_removal.sql); 26_exam_ready_status.sql then
-- rewrites it to 'ready' for every exam, this one included, later in the
-- same init run. Inserting 'ready' directly here fails immediately because
-- that value doesn't exist in the constraint yet. Do not "fix" this to
-- 'ready' without re-checking both dependencies -- see
-- backend/tests/test_seed_status_matches_schema_position.py, which fails
-- fast and points here if the two ever drift apart again.

DO $$
DECLARE
    instructor_id INTEGER;
    demo_course_id INTEGER;
    demo_offering_id INTEGER;
    demo_exam_id INTEGER;
    q1_id INTEGER;
    q2_id INTEGER;
    q3_id INTEGER;
    q4_id INTEGER;
    q5_id INTEGER;
    eq1_id INTEGER;
    eq2_id INTEGER;
    eq3_id INTEGER;
    eq4_id INTEGER;
    eq5_id INTEGER;
    variant_a_id INTEGER;
    variant_b_id INTEGER;
    vq_a1_id INTEGER;
    vq_a2_id INTEGER;
    vq_a3_id INTEGER;
    vq_a4_id INTEGER;
    vq_a5_id INTEGER;
    vq_b1_id INTEGER;
    vq_b2_id INTEGER;
    vq_b3_id INTEGER;
    vq_b4_id INTEGER;
    vq_b5_id INTEGER;
    s1_id INTEGER;
    s2_id INTEGER;
    s3_id INTEGER;
BEGIN
    SELECT user_id INTO instructor_id
    FROM "user"
    WHERE email = 'instructor@example.com';

    IF instructor_id IS NULL THEN
        RAISE NOTICE 'Skipping demo results seed: instructor@example.com not found';
        RETURN;
    END IF;

    -- Prefer the normalized DEMO101 code; also adopt any legacy "DEMO 101" row.
    SELECT course_id INTO demo_course_id
    FROM course
    WHERE created_by_user_id = instructor_id
      AND course_code IN ('DEMO101', 'DEMO 101')
    ORDER BY CASE WHEN course_code = 'DEMO101' THEN 0 ELSE 1 END
    LIMIT 1;

    IF demo_course_id IS NULL THEN
        INSERT INTO course (
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        )
        VALUES (
            instructor_id,
            'Demo Results Course',
            'DEMO101',
            'Demo course for results upload and analysis.',
            'active'
        )
        RETURNING course_id INTO demo_course_id;
    ELSE
        UPDATE course
        SET course_code = 'DEMO101',
            course_name = 'Demo Results Course',
            course_description = 'Demo course for results upload and analysis.',
            status = 'active'
        WHERE course_id = demo_course_id;
    END IF;

    SELECT offering_id INTO demo_offering_id
    FROM course_offering
    WHERE course_id = demo_course_id
      AND section = '001'
      AND term = 'Summer'
      AND year = 2026
    LIMIT 1;

    IF demo_offering_id IS NULL THEN
        INSERT INTO course_offering (
            course_id,
            start_date,
            end_date,
            section,
            term,
            year,
            status
        )
        VALUES (
            demo_course_id,
            CURRENT_DATE,
            CURRENT_DATE + INTERVAL '4 months',
            '001',
            'Summer',
            2026,
            'active'
        )
        RETURNING offering_id INTO demo_offering_id;
    END IF;

    -- Stable roster so Results / Reports / Roster demos have students.
    -- anonymous_id is added later by 18_course_member_and_anonymous_id.sql.
    INSERT INTO student (student_number, first_name, last_name, email)
    VALUES
        ('90000001', 'Asha', 'Patel', 'asha.patel@example.edu'),
        ('90000002', 'Noah', 'Kim', 'noah.kim@example.edu'),
        ('90000003', 'Maya', 'Chen', 'maya.chen@example.edu')
    ON CONFLICT (student_number) DO UPDATE
    SET first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        email = EXCLUDED.email;

    SELECT student_id INTO s1_id FROM student WHERE student_number = '90000001';
    SELECT student_id INTO s2_id FROM student WHERE student_number = '90000002';
    SELECT student_id INTO s3_id FROM student WHERE student_number = '90000003';

    INSERT INTO offering_roster (offering_id, student_id)
    VALUES
        (demo_offering_id, s1_id),
        (demo_offering_id, s2_id),
        (demo_offering_id, s3_id)
    ON CONFLICT (offering_id, student_id) DO NOTHING;

    SELECT exam_id INTO demo_exam_id
    FROM exam
    WHERE exam_title = 'Demo Similarity Exam'
      AND created_by_user_id = instructor_id
      AND offering_id = demo_offering_id
    LIMIT 1;

    IF demo_exam_id IS NOT NULL THEN
        RAISE NOTICE 'Demo Similarity Exam already present (exam_id=%); skipping recreate', demo_exam_id;
        RETURN;
    END IF;

    INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
    VALUES (demo_offering_id, instructor_id, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
    RETURNING exam_id INTO demo_exam_id;

    INSERT INTO question (question_text, difficulty, topic, learning_outcome, status)
    VALUES
    ('Demo Q1: What is 2 + 2?', 'easy', 'Math', 'Basic arithmetic', 'active'),
    ('Demo Q2: What keyword defines a function in Python?', 'easy', 'Programming', 'Python syntax', 'active'),
    ('Demo Q3: Which protocol is used for secure web traffic?', 'medium', 'Networking', 'Security basics', 'active'),
    ('Demo Q4: Which data structure uses FIFO ordering?', 'medium', 'Data Structures', 'Queue behavior', 'active'),
    ('Demo Q5: What does SQL stand for?', 'easy', 'Databases', 'Database terminology', 'active');

    SELECT question_id INTO q1_id FROM question WHERE question_text = 'Demo Q1: What is 2 + 2?' ORDER BY question_id DESC LIMIT 1;
    SELECT question_id INTO q2_id FROM question WHERE question_text = 'Demo Q2: What keyword defines a function in Python?' ORDER BY question_id DESC LIMIT 1;
    SELECT question_id INTO q3_id FROM question WHERE question_text = 'Demo Q3: Which protocol is used for secure web traffic?' ORDER BY question_id DESC LIMIT 1;
    SELECT question_id INTO q4_id FROM question WHERE question_text = 'Demo Q4: Which data structure uses FIFO ordering?' ORDER BY question_id DESC LIMIT 1;
    SELECT question_id INTO q5_id FROM question WHERE question_text = 'Demo Q5: What does SQL stand for?' ORDER BY question_id DESC LIMIT 1;

    INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
    VALUES
        (q1_id, '3', 'A', FALSE),
        (q1_id, '4', 'B', TRUE),
        (q1_id, '5', 'C', FALSE),
        (q1_id, '6', 'D', FALSE),

        (q2_id, 'func', 'A', FALSE),
        (q2_id, 'def', 'B', TRUE),
        (q2_id, 'function', 'C', FALSE),
        (q2_id, 'lambda', 'D', FALSE),

        (q3_id, 'HTTP', 'A', FALSE),
        (q3_id, 'FTP', 'B', FALSE),
        (q3_id, 'HTTPS', 'C', TRUE),
        (q3_id, 'SMTP', 'D', FALSE),

        (q4_id, 'Stack', 'A', FALSE),
        (q4_id, 'Queue', 'B', TRUE),
        (q4_id, 'Tree', 'C', FALSE),
        (q4_id, 'Graph', 'D', FALSE),

        (q5_id, 'Structured Query Language', 'A', TRUE),
        (q5_id, 'Simple Query Logic', 'B', FALSE),
        (q5_id, 'System Question Language', 'C', FALSE),
        (q5_id, 'Sequential Query List', 'D', FALSE);

    INSERT INTO exam_question (exam_id, question_id, question_number, marks, is_mandatory)
    VALUES
        (demo_exam_id, q1_id, 1, 1, TRUE),
        (demo_exam_id, q2_id, 2, 1, TRUE),
        (demo_exam_id, q3_id, 3, 1, TRUE),
        (demo_exam_id, q4_id, 4, 1, TRUE),
        (demo_exam_id, q5_id, 5, 1, TRUE);

    SELECT exam_question_id INTO eq1_id FROM exam_question WHERE exam_id = demo_exam_id AND question_number = 1;
    SELECT exam_question_id INTO eq2_id FROM exam_question WHERE exam_id = demo_exam_id AND question_number = 2;
    SELECT exam_question_id INTO eq3_id FROM exam_question WHERE exam_id = demo_exam_id AND question_number = 3;
    SELECT exam_question_id INTO eq4_id FROM exam_question WHERE exam_id = demo_exam_id AND question_number = 4;
    SELECT exam_question_id INTO eq5_id FROM exam_question WHERE exam_id = demo_exam_id AND question_number = 5;

    INSERT INTO exam_variant (exam_id, variant_label, status)
    VALUES
        (demo_exam_id, '1', 'finalized'),
        (demo_exam_id, '2', 'finalized');

    SELECT variant_id INTO variant_a_id FROM exam_variant WHERE exam_id = demo_exam_id AND variant_label = '1';
    SELECT variant_id INTO variant_b_id FROM exam_variant WHERE exam_id = demo_exam_id AND variant_label = '2';

    INSERT INTO variant_question (variant_id, exam_question_id, question_number)
    VALUES
        (variant_a_id, eq1_id, 1),
        (variant_a_id, eq2_id, 2),
        (variant_a_id, eq3_id, 3),
        (variant_a_id, eq4_id, 4),
        (variant_a_id, eq5_id, 5),
        (variant_b_id, eq3_id, 1),
        (variant_b_id, eq1_id, 2),
        (variant_b_id, eq5_id, 3),
        (variant_b_id, eq2_id, 4),
        (variant_b_id, eq4_id, 5);

    SELECT variant_question_id INTO vq_a1_id FROM variant_question WHERE variant_id = variant_a_id AND question_number = 1;
    SELECT variant_question_id INTO vq_a2_id FROM variant_question WHERE variant_id = variant_a_id AND question_number = 2;
    SELECT variant_question_id INTO vq_a3_id FROM variant_question WHERE variant_id = variant_a_id AND question_number = 3;
    SELECT variant_question_id INTO vq_a4_id FROM variant_question WHERE variant_id = variant_a_id AND question_number = 4;
    SELECT variant_question_id INTO vq_a5_id FROM variant_question WHERE variant_id = variant_a_id AND question_number = 5;

    SELECT variant_question_id INTO vq_b1_id FROM variant_question WHERE variant_id = variant_b_id AND question_number = 1;
    SELECT variant_question_id INTO vq_b2_id FROM variant_question WHERE variant_id = variant_b_id AND question_number = 2;
    SELECT variant_question_id INTO vq_b3_id FROM variant_question WHERE variant_id = variant_b_id AND question_number = 3;
    SELECT variant_question_id INTO vq_b4_id FROM variant_question WHERE variant_id = variant_b_id AND question_number = 4;
    SELECT variant_question_id INTO vq_b5_id FROM variant_question WHERE variant_id = variant_b_id AND question_number = 5;

    -- Variant 1: default answer labels.
    INSERT INTO variant_answer_option (variant_question_id, answer_option_id, option_label)
    SELECT vq_a1_id, answer_option_id, default_label FROM answer_option WHERE question_id = q1_id
    UNION ALL
    SELECT vq_a2_id, answer_option_id, default_label FROM answer_option WHERE question_id = q2_id
    UNION ALL
    SELECT vq_a3_id, answer_option_id, default_label FROM answer_option WHERE question_id = q3_id
    UNION ALL
    SELECT vq_a4_id, answer_option_id, default_label FROM answer_option WHERE question_id = q4_id
    UNION ALL
    SELECT vq_a5_id, answer_option_id, default_label FROM answer_option WHERE question_id = q5_id;

    -- Variant 2: shuffled question order and shuffled answer labels.
    INSERT INTO variant_answer_option (variant_question_id, answer_option_id, option_label)
    SELECT vq_b1_id, answer_option_id,
        CASE default_label WHEN 'C' THEN 'A' WHEN 'A' THEN 'B' WHEN 'B' THEN 'C' ELSE 'D' END
    FROM answer_option WHERE question_id = q3_id
    UNION ALL
    SELECT vq_b2_id, answer_option_id,
        CASE default_label WHEN 'B' THEN 'C' WHEN 'C' THEN 'B' ELSE default_label END
    FROM answer_option WHERE question_id = q1_id
    UNION ALL
    SELECT vq_b3_id, answer_option_id,
        CASE default_label WHEN 'A' THEN 'D' WHEN 'D' THEN 'C' WHEN 'C' THEN 'B' ELSE 'A' END
    FROM answer_option WHERE question_id = q5_id
    UNION ALL
    SELECT vq_b4_id, answer_option_id,
        CASE default_label WHEN 'B' THEN 'A' WHEN 'A' THEN 'B' ELSE default_label END
    FROM answer_option WHERE question_id = q2_id
    UNION ALL
    SELECT vq_b5_id, answer_option_id, default_label
    FROM answer_option WHERE question_id = q4_id;

    RAISE NOTICE 'Demo Similarity Exam created with exam_id=%', demo_exam_id;
END $$;

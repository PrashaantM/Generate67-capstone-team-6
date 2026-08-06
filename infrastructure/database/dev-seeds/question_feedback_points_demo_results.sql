-- =============================================================================
-- Demo data for Respondus feedback/points display in Student Reports (#519)
-- =============================================================================
-- MANUAL USE ONLY -- not auto-applied. Unlike infrastructure/database/init/
-- (fresh installs) and migrations/ (every backend startup), nothing in
-- dev-seeds/ runs automatically; this exists purely so a developer can
-- opt in to a quick, browser-viewable example of the feedback/points
-- feature without uploading results by hand. Run manually against a dev
-- database, e.g.:
--   docker compose exec -T db psql -U mcq_user -d mcq_platform \
--     < infrastructure/database/dev-seeds/question_feedback_points_demo_results.sql
--
-- Builds on the "Demo Similarity Exam" seeded by init/07_demo_results_seed.sql
-- (exam_id is looked up by title, not assumed to be 1): gives two of its
-- questions general/per-option feedback and a points value, then seeds one
-- processed result_upload with two students so a report is viewable without
-- manually uploading results first.
--
-- Q1 gets general feedback (~/@ style): one student answers it wrong, the
-- other right, so both general_feedback_correct/incorrect are visible.
-- Q3 gets per-option feedback only, split the same way.
-- =============================================================================

UPDATE question SET
    general_feedback_correct = 'Correct! Basic addition: 2 + 2 = 4.',
    general_feedback_incorrect = 'Not quite -- 2 + 2 = 4. Double-check your addition.',
    points = 2.5
WHERE question_text = 'Demo Q1: What is 2 + 2?';

UPDATE answer_option SET feedback = 'Too low -- check your addition.'
WHERE question_id = (SELECT question_id FROM question WHERE question_text = 'Demo Q1: What is 2 + 2?')
  AND default_label = 'A';

UPDATE answer_option SET feedback = 'Correct choice.'
WHERE question_id = (SELECT question_id FROM question WHERE question_text = 'Demo Q1: What is 2 + 2?')
  AND default_label = 'B';

UPDATE question SET points = 1.5
WHERE question_text = 'Demo Q3: Which protocol is used for secure web traffic?';

UPDATE answer_option SET feedback = 'Not secure -- plain HTTP has no TLS/SSL encryption.'
WHERE question_id = (SELECT question_id FROM question WHERE question_text = 'Demo Q3: Which protocol is used for secure web traffic?')
  AND default_label = 'A';

UPDATE answer_option SET feedback = 'Correct -- HTTPS encrypts traffic via TLS/SSL.'
WHERE question_id = (SELECT question_id FROM question WHERE question_text = 'Demo Q3: Which protocol is used for secure web traffic?')
  AND default_label = 'C';

-- Demo students (same identities as docs/test-data/workflow-samples'
-- valid-roster.csv / valid-results.csv), created here rather than assumed,
-- since a fresh install never uploads those sample files automatically.
INSERT INTO student (student_number, first_name, last_name, email)
VALUES
    ('100001', 'Asha', 'Patel', 'asha.patel@example.edu'),
    ('100002', 'Noah', 'Lee', 'noah.lee@example.edu')
ON CONFLICT (student_number) DO NOTHING;

DO $$
DECLARE
    v_exam_id INTEGER;
    v_offering_id INTEGER;
    v_variant_id INTEGER;
    v_upload_id INTEGER;
    v_asha_id INTEGER;
    v_noah_id INTEGER;
    v_ser_asha INTEGER;
    v_ser_noah INTEGER;
    v_vq_q1 INTEGER;
    v_vq_q3 INTEGER;
    v_sqr_id INTEGER;
BEGIN
    SELECT exam_id, offering_id INTO v_exam_id, v_offering_id
    FROM exam WHERE exam_title = 'Demo Similarity Exam';

    IF v_exam_id IS NULL THEN
        RAISE NOTICE 'Demo Similarity Exam not found -- skipping feedback/points result demo seed.';
        RETURN;
    END IF;

    SELECT variant_id INTO v_variant_id
    FROM exam_variant WHERE exam_id = v_exam_id AND variant_label = '1';

    SELECT student_id INTO v_asha_id FROM student WHERE student_number = '100001';
    SELECT student_id INTO v_noah_id FROM student WHERE student_number = '100002';

    INSERT INTO offering_roster (offering_id, student_id)
    VALUES (v_offering_id, v_asha_id), (v_offering_id, v_noah_id)
    ON CONFLICT (offering_id, student_id) DO NOTHING;

    -- Re-run safety (also covers re-running this file on an already-seeded
    -- volume): drop any prior run of this specific demo upload first.
    DELETE FROM result_upload WHERE exam_id = v_exam_id AND file_name = 'demo-feedback-results.csv';

    INSERT INTO result_upload (exam_id, uploaded_by_user_id, file_name, status)
    VALUES (v_exam_id, 2, 'demo-feedback-results.csv', 'processed')
    RETURNING upload_id INTO v_upload_id;

    SELECT vq.variant_question_id INTO v_vq_q1
    FROM variant_question vq
    JOIN exam_question eq ON eq.exam_question_id = vq.exam_question_id
    JOIN question q ON q.question_id = eq.question_id
    WHERE vq.variant_id = v_variant_id AND q.question_text = 'Demo Q1: What is 2 + 2?';

    SELECT vq.variant_question_id INTO v_vq_q3
    FROM variant_question vq
    JOIN exam_question eq ON eq.exam_question_id = vq.exam_question_id
    JOIN question q ON q.question_id = eq.question_id
    WHERE vq.variant_id = v_variant_id AND q.question_text = 'Demo Q3: Which protocol is used for secure web traffic?';

    -- Asha: Q1 wrong (picks A=3), Q3 right (picks C=HTTPS).
    -- marks_awarded/total_score/percentage are based on this exam's actual
    -- exam_question.marks (1.00 per question, set by 07_demo_results_seed.sql
    -- before the points feature existed) -- NOT on question.points above,
    -- which is only a bank-level default applied to exam_questions created
    -- after this feature (see resolve_default_marks). Using points here
    -- would award more marks than the question is actually worth on this
    -- exam and desync from marks_possible.
    INSERT INTO student_exam_result (upload_id, student_id, variant_id, total_score, percentage)
    VALUES (v_upload_id, v_asha_id, v_variant_id, 1.0, 20.0)
    RETURNING student_exam_result_id INTO v_ser_asha;

    INSERT INTO student_question_response (student_exam_result_id, variant_question_id, is_correct, marks_awarded)
    VALUES (v_ser_asha, v_vq_q1, FALSE, 0)
    RETURNING student_question_response_id INTO v_sqr_id;
    INSERT INTO student_response_selected_option (student_question_response_id, variant_answer_option_id)
    SELECT v_sqr_id, variant_answer_option_id FROM variant_answer_option
    WHERE variant_question_id = v_vq_q1 AND option_label = 'A';

    INSERT INTO student_question_response (student_exam_result_id, variant_question_id, is_correct, marks_awarded)
    VALUES (v_ser_asha, v_vq_q3, TRUE, 1.0)
    RETURNING student_question_response_id INTO v_sqr_id;
    INSERT INTO student_response_selected_option (student_question_response_id, variant_answer_option_id)
    SELECT v_sqr_id, variant_answer_option_id FROM variant_answer_option
    WHERE variant_question_id = v_vq_q3 AND option_label = 'C';

    -- Noah: Q1 right (picks B=4), Q3 wrong (picks A=HTTP).
    INSERT INTO student_exam_result (upload_id, student_id, variant_id, total_score, percentage)
    VALUES (v_upload_id, v_noah_id, v_variant_id, 1.0, 20.0)
    RETURNING student_exam_result_id INTO v_ser_noah;

    INSERT INTO student_question_response (student_exam_result_id, variant_question_id, is_correct, marks_awarded)
    VALUES (v_ser_noah, v_vq_q1, TRUE, 1.0)
    RETURNING student_question_response_id INTO v_sqr_id;
    INSERT INTO student_response_selected_option (student_question_response_id, variant_answer_option_id)
    SELECT v_sqr_id, variant_answer_option_id FROM variant_answer_option
    WHERE variant_question_id = v_vq_q1 AND option_label = 'B';

    INSERT INTO student_question_response (student_exam_result_id, variant_question_id, is_correct, marks_awarded)
    VALUES (v_ser_noah, v_vq_q3, FALSE, 0)
    RETURNING student_question_response_id INTO v_sqr_id;
    INSERT INTO student_response_selected_option (student_question_response_id, variant_answer_option_id)
    SELECT v_sqr_id, variant_answer_option_id FROM variant_answer_option
    WHERE variant_question_id = v_vq_q3 AND option_label = 'A';

    RAISE NOTICE 'Feedback/points demo results seeded: upload_id=%, asha=%, noah=%', v_upload_id, v_ser_asha, v_ser_noah;
END $$;

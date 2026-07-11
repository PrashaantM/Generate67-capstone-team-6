-- =============================================================================
-- Variant Generation Demo Seed (Local Testing Only - NOT TRACKED)
-- =============================================================================
--
-- Purpose:
--   Creates a complete workflow for testing variant generation:
--   - Question bank with 10 questions
--   - Finalized exam with all questions
--   - Ready for variant generation testing
--
-- Dev use only: Run after schema migrations to test Issue #4 implementation
-- =============================================================================

-- Create a comprehensive question bank for the instructor
INSERT INTO question_bank (
    course_id,
    created_by_user_id,
    bank_name,
    description,
    status,
    difficulty,
    topics
)
SELECT 
    1, -- Demo Results Course
    u.user_id,
    'Variant Testing Bank',
    'Sample question bank for testing exam variant generation and history',
    'active',
    'medium',
    ARRAY['Testing', 'Development', 'Quality Assurance']
FROM "user" u
WHERE u.email = 'instructor@example.com'
  AND NOT EXISTS (SELECT 1 FROM question_bank WHERE bank_name = 'Variant Testing Bank')
LIMIT 1;

-- Insert 10 sample multiple-choice questions with answers
DO $$
DECLARE
    v_bank_id INTEGER;
    v_question_id INTEGER;
    i INTEGER;
BEGIN
    -- Get the bank_id
    SELECT qb.bank_id 
    INTO v_bank_id
    FROM question_bank qb
    WHERE qb.bank_name = 'Variant Testing Bank'
    LIMIT 1;

    IF v_bank_id IS NULL THEN
        RAISE NOTICE 'Question bank not found, skipping question creation';
        RETURN;
    END IF;

    -- Create 10 sample questions
    FOR i IN 1..10 LOOP
        -- Insert question
        INSERT INTO question (
            question_text,
            difficulty,
            topic,
            learning_outcome,
            status
        )
        VALUES (
            'Sample Question ' || i || ': Which of the following statements about software testing is correct?',
            'medium',
            'Software Testing',
            'Understand fundamental testing concepts and best practices',
            'active'
        )
        RETURNING question_id INTO v_question_id;

        -- Insert 4 answer options (A, B, C, D) with one correct answer
        INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
        VALUES 
            (v_question_id, 'Correct answer for question ' || i || ': Testing ensures code quality and reliability', 'A', TRUE),
            (v_question_id, 'Distractor B for question ' || i || ': Testing is only needed for production code', 'B', FALSE),
            (v_question_id, 'Distractor C for question ' || i || ': Unit tests should test multiple components', 'C', FALSE),
            (v_question_id, 'Distractor D for question ' || i || ': Code coverage is the only metric that matters', 'D', FALSE);

        -- Link question to bank
        INSERT INTO question_bank_question (
            bank_id,
            question_id,
            source_label,
            notes
        )
        VALUES (
            v_bank_id,
            v_question_id,
            'DEMO-' || LPAD(i::TEXT, 3, '0'),
            'Demo question for variant generation testing'
        );

    END LOOP;

    RAISE NOTICE 'Created 10 sample questions with answers and linked to bank';
END $$;

-- Create a demo exam for variant testing
DO $$
DECLARE
    v_user_id INTEGER;
    v_exam_id INTEGER;
    v_question_id INTEGER;
    v_position INTEGER := 1;
BEGIN
    -- Get instructor user_id
    SELECT user_id INTO v_user_id
    FROM "user"
    WHERE email = 'instructor@example.com'
    LIMIT 1;

    IF v_user_id IS NULL THEN
        RAISE NOTICE 'Instructor user not found, skipping exam creation';
        RETURN;
    END IF;

    -- Create exam (linked to offering_id 1)
    INSERT INTO exam (
        offering_id,
        created_by_user_id,
        exam_title,
        exam_date,
        instructions,
        total_marks,
        status
    )
    VALUES (
        1, -- Summer 2026 offering
        v_user_id,
        'Variant Generation Test Exam',
        CURRENT_DATE + INTERVAL '7 days',
        'This is a demo exam with 10 questions for testing variant generation, history, and archival features (Issue #4). Each question is worth 1 mark.',
        10.00,
        'finalized' -- Already finalized so variants can be generated
    )
    RETURNING exam_id INTO v_exam_id;

    -- Link all questions from the bank to the exam
    FOR v_question_id IN (
        SELECT qbq.question_id
        FROM question_bank_question qbq
        JOIN question_bank qb ON qbq.bank_id = qb.bank_id
        WHERE qb.bank_name = 'Variant Testing Bank'
        ORDER BY qbq.question_bank_question_id
        LIMIT 10
    ) LOOP
        -- Link question to exam
        INSERT INTO exam_question (
            exam_id,
            question_id,
            question_number,
            marks
        )
        VALUES (
            v_exam_id,
            v_question_id,
            v_position,
            1.00
        );

        v_position := v_position + 1;
    END LOOP;

    RAISE NOTICE 'Created exam with ID % and linked % questions', v_exam_id, v_position - 1;
END $$;

-- Verification query
SELECT 
    e.exam_id,
    e.exam_title,
    e.status,
    e.total_marks,
    COUNT(eq.exam_question_id) as question_count
FROM exam e
LEFT JOIN exam_question eq ON e.exam_id = eq.exam_id
WHERE e.exam_title = 'Variant Generation Test Exam'
GROUP BY e.exam_id, e.exam_title, e.status, e.total_marks;

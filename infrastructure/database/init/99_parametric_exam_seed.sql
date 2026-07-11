-- =============================================================================
-- Parametric Exam Construction Demo Seed (Local Testing Only - NOT TRACKED)
-- =============================================================================
--
-- Purpose:
--   Demonstrates parametric exam construction with:
--   - Question bank with 30 questions (varied difficulty)
--   - Exam configured to draw questions from bank based on difficulty
--   - Mandatory questions that must appear in all variants
--
-- This shows Issue #5: Parametric Exam Generation functionality
-- =============================================================================

-- Create a comprehensive question bank with varied difficulty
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
    'Parametric Testing Bank',
    'Question bank with varied difficulty for parametric exam generation testing',
    'active',
    'medium',
    ARRAY['Software Engineering', 'Testing', 'Quality Assurance']
FROM "user" u
WHERE u.email = 'instructor@example.com'
  AND NOT EXISTS (SELECT 1 FROM question_bank WHERE bank_name = 'Parametric Testing Bank')
LIMIT 1;

-- Insert 30 questions with varied difficulty (10 easy, 15 medium, 5 hard)
DO $$
DECLARE
    v_bank_id INTEGER;
    v_question_id INTEGER;
    i INTEGER;
    v_difficulty TEXT;
    v_topic TEXT;
BEGIN
    -- Get the bank_id
    SELECT qb.bank_id 
    INTO v_bank_id
    FROM question_bank qb
    WHERE qb.bank_name = 'Parametric Testing Bank'
    LIMIT 1;

    IF v_bank_id IS NULL THEN
        RAISE NOTICE 'Question bank not found, skipping question creation';
        RETURN;
    END IF;

    -- Create 30 questions with varied difficulty
    FOR i IN 1..30 LOOP
        -- Assign difficulty: 1-10 = easy, 11-25 = medium, 26-30 = hard
        IF i <= 10 THEN
            v_difficulty := 'easy';
            v_topic := 'Basic Concepts';
        ELSIF i <= 25 THEN
            v_difficulty := 'medium';
            v_topic := 'Intermediate Topics';
        ELSE
            v_difficulty := 'hard';
            v_topic := 'Advanced Topics';
        END IF;

        -- Insert question
        INSERT INTO question (
            question_text,
            difficulty,
            topic,
            learning_outcome,
            status
        )
        VALUES (
            'Question ' || i || ' (' || UPPER(v_difficulty) || '): ' || 
            CASE 
                WHEN v_difficulty = 'easy' THEN 'What is the basic definition of unit testing?'
                WHEN v_difficulty = 'medium' THEN 'How does integration testing differ from unit testing?'
                ELSE 'Explain the trade-offs between test coverage and development velocity in large-scale systems.'
            END,
            v_difficulty,
            v_topic,
            'Understanding ' || v_topic || ' in software testing',
            'active'
        )
        RETURNING question_id INTO v_question_id;

        -- Insert 4 answer options
        INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
        VALUES 
            (v_question_id, 'Correct answer for question ' || i || ' (' || v_difficulty || ')', 'A', TRUE),
            (v_question_id, 'Distractor B for question ' || i, 'B', FALSE),
            (v_question_id, 'Distractor C for question ' || i, 'C', FALSE),
            (v_question_id, 'Distractor D for question ' || i, 'D', FALSE);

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
            'PARAM-' || LPAD(i::TEXT, 3, '0'),
            'Difficulty: ' || v_difficulty || ' for parametric testing'
        );

    END LOOP;

    RAISE NOTICE 'Created 30 questions with varied difficulty (10 easy, 15 medium, 5 hard)';
END $$;

-- Create a parametric exam that draws questions from the bank
DO $$
DECLARE
    v_user_id INTEGER;
    v_exam_id INTEGER;
    v_bank_id INTEGER;
    v_easy_question_id INTEGER;
    v_medium_question_id INTEGER;
BEGIN
    -- Get instructor user_id and bank_id
    SELECT u.user_id, qb.bank_id 
    INTO v_user_id, v_bank_id
    FROM "user" u
    CROSS JOIN question_bank qb
    WHERE u.email = 'instructor@example.com'
    AND qb.bank_name = 'Parametric Testing Bank'
    LIMIT 1;

    IF v_user_id IS NULL OR v_bank_id IS NULL THEN
        RAISE NOTICE 'User or bank not found, skipping exam creation';
        RETURN;
    END IF;

    -- Create parametric exam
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
        'Parametric Construction Demo Exam',
        CURRENT_DATE + INTERVAL '14 days',
        'This exam demonstrates parametric construction: questions are selected from a bank based on difficulty criteria. Each variant may have different questions.',
        10.00,
        'draft' -- Draft so we can configure it first
    )
    RETURNING exam_id INTO v_exam_id;

    -- Configure exam to draw questions from bank with difficulty distribution
    -- Want: 3 easy, 5 medium, 2 hard = 10 total questions
    INSERT INTO exam_construction_config (
        exam_id,
        number_of_versions,
        questions_per_exam,
        shuffle_questions,
        shuffle_answers,
        difficulty_distribution
    )
    VALUES (
        v_exam_id,
        5, -- Generate 5 variants
        10, -- 10 questions per exam
        TRUE,
        TRUE,
        '{"easy": 3, "medium": 5, "hard": 2}'::jsonb
    );

    -- Link exam to question bank pool
    INSERT INTO exam_question_pool (
        exam_id,
        bank_id,
        questions_to_draw,
        difficulty_distribution
    )
    VALUES (
        v_exam_id,
        v_bank_id,
        10, -- Total questions to draw
        '{"easy": 3, "medium": 5, "hard": 2}'::jsonb
    );

    -- Add 2 mandatory questions (1 easy, 1 medium) that MUST appear in all variants
    -- Get one easy question
    SELECT q.question_id INTO v_easy_question_id
    FROM question q
    JOIN question_bank_question qbq ON q.question_id = qbq.question_id
    WHERE qbq.bank_id = v_bank_id
    AND q.difficulty = 'easy'
    LIMIT 1;

    -- Get one medium question
    SELECT q.question_id INTO v_medium_question_id
    FROM question q
    JOIN question_bank_question qbq ON q.question_id = qbq.question_id
    WHERE qbq.bank_id = v_bank_id
    AND q.difficulty = 'medium'
    LIMIT 1;

    -- Add mandatory questions to exam
    IF v_easy_question_id IS NOT NULL THEN
        INSERT INTO exam_question (
            exam_id,
            question_id,
            question_number,
            marks,
            is_mandatory
        )
        VALUES (
            v_exam_id,
            v_easy_question_id,
            1,
            1.00,
            TRUE -- Mandatory
        );
    END IF;

    IF v_medium_question_id IS NOT NULL THEN
        INSERT INTO exam_question (
            exam_id,
            question_id,
            question_number,
            marks,
            is_mandatory
        )
        VALUES (
            v_exam_id,
            v_medium_question_id,
            2,
            1.00,
            TRUE -- Mandatory
        );
    END IF;

    RAISE NOTICE 'Created parametric exam with ID % configured to draw 10 questions (3 easy, 5 medium, 2 hard) from bank', v_exam_id;
    RAISE NOTICE 'Added 2 mandatory questions that will appear in all variants';
END $$;

-- Verification query
SELECT 
    e.exam_id,
    e.exam_title,
    e.status,
    ecc.number_of_versions,
    ecc.questions_per_exam,
    ecc.difficulty_distribution,
    eqp.bank_id,
    qb.bank_name,
    COUNT(DISTINCT q.question_id) as total_bank_questions,
    COUNT(DISTINCT CASE WHEN q.difficulty = 'easy' THEN q.question_id END) as easy_questions,
    COUNT(DISTINCT CASE WHEN q.difficulty = 'medium' THEN q.question_id END) as medium_questions,
    COUNT(DISTINCT CASE WHEN q.difficulty = 'hard' THEN q.question_id END) as hard_questions,
    COUNT(DISTINCT eq.exam_question_id) FILTER (WHERE eq.is_mandatory = TRUE) as mandatory_questions
FROM exam e
LEFT JOIN exam_construction_config ecc ON e.exam_id = ecc.exam_id
LEFT JOIN exam_question_pool eqp ON e.exam_id = eqp.exam_id
LEFT JOIN question_bank qb ON eqp.bank_id = qb.bank_id
LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
LEFT JOIN question q ON qbq.question_id = q.question_id
LEFT JOIN exam_question eq ON e.exam_id = eq.exam_id
WHERE e.exam_title = 'Parametric Construction Demo Exam'
GROUP BY e.exam_id, e.exam_title, e.status, ecc.number_of_versions, ecc.questions_per_exam, 
         ecc.difficulty_distribution, eqp.bank_id, qb.bank_name;

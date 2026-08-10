ALTER TABLE exam_question
    ADD COLUMN IF NOT EXISTS grading_mode VARCHAR(20)
    NOT NULL DEFAULT 'all_or_nothing';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'exam_question_grading_mode_check'
    ) THEN
        ALTER TABLE exam_question
            ADD CONSTRAINT exam_question_grading_mode_check
            CHECK (
                grading_mode IN (
                    'all_or_nothing',
                    'partial_credit'
                )
            );
    END IF;
END
$$;


CREATE TABLE IF NOT EXISTS student_response_selected_option (
    student_question_response_id INTEGER NOT NULL
        REFERENCES student_question_response(student_question_response_id)
        ON DELETE CASCADE,
    variant_answer_option_id INTEGER NOT NULL
        REFERENCES variant_answer_option(variant_answer_option_id)
        ON DELETE CASCADE,
    PRIMARY KEY (
        student_question_response_id,
        variant_answer_option_id
    )
);


-- On a freshly initialized volume, infrastructure/database/init/ already
-- created student_question_response without this legacy column (its own
-- 19_multiple_answer_results.sql already ran the same backfill+drop as part
-- of that single coherent build). This migration only has real work to do
-- against an older database that still carries the column -- referencing it
-- unconditionally would fail with "column does not exist" once it's gone.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'student_question_response'
          AND column_name = 'selected_variant_answer_option_id'
    ) THEN
        INSERT INTO student_response_selected_option (
            student_question_response_id,
            variant_answer_option_id
        )
        SELECT
            student_question_response_id,
            selected_variant_answer_option_id
        FROM student_question_response
        WHERE selected_variant_answer_option_id IS NOT NULL
        ON CONFLICT DO NOTHING;

        ALTER TABLE student_question_response
            DROP COLUMN selected_variant_answer_option_id;
    END IF;
END
$$;

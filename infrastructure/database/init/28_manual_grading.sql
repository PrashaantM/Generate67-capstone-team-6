-- Manual grading for short answer and fill in the blank questions.
-- Kept in sync with migrations/0029_manual_grading.sql so fresh Docker volumes
-- and migrated volumes converge on the same schema.
--
-- Marks for these question types cannot come from a scanned answer sheet, so a
-- response starts life unscored and an instructor or TA enters its marks later
-- through analytics. Three things follow from that:
--
--   1. A response needs a grading state. Existing rows are all machine-scored
--      from a results upload, so they backfill to 'auto' and never appear in a
--      grading queue.
--   2. Fill in the blank awards marks per blank, so those live in their own
--      table keyed by the same blank_key the accepted answers already use.
--      Short answer keeps a single mark on the response row itself.
--   3. Graders work concurrently, usually splitting by question. Postgres row
--      locks cannot express that (a person grades for far longer than a
--      transaction may stay open), so occupancy is an application-level lease.

-- ---------------------------------------------------------------------------
-- Grading state on the response
-- ---------------------------------------------------------------------------

ALTER TABLE student_question_response
    ADD COLUMN IF NOT EXISTS grading_status VARCHAR(20) NOT NULL DEFAULT 'auto';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'student_question_response_grading_status_check'
    ) THEN
        ALTER TABLE student_question_response
            ADD CONSTRAINT student_question_response_grading_status_check
            CHECK (grading_status IN ('auto', 'pending', 'graded'));
    END IF;
END
$$;

-- Optional transcription of what the student wrote. Deliberately not fed by
-- the results CSV: the handwriting only exists on paper, and transcribing it
-- would fall to the same person already holding that paper. Graders may fill
-- it in by hand when a response is worth a record of its own, typically for a
-- regrade request.
ALTER TABLE student_question_response
    ADD COLUMN IF NOT EXISTS response_text TEXT;

-- Per-student feedback. Distinct from question.general_feedback_correct /
-- general_feedback_incorrect, which are the same text for every student.
ALTER TABLE student_question_response
    ADD COLUMN IF NOT EXISTS grader_comment TEXT;

ALTER TABLE student_question_response
    ADD COLUMN IF NOT EXISTS graded_by_user_id INTEGER
        REFERENCES "user"(user_id) ON DELETE SET NULL;

ALTER TABLE student_question_response
    ADD COLUMN IF NOT EXISTS graded_at TIMESTAMP;

-- Drives the grading queue and the "is this question fully graded" check that
-- gates a question into the statistics.
CREATE INDEX IF NOT EXISTS idx_student_question_response_grading_status
    ON student_question_response (grading_status, variant_question_id);

-- ---------------------------------------------------------------------------
-- Per-blank marks for fill in the blank
-- ---------------------------------------------------------------------------

-- blank_key matches answer_option.blank_key (VARCHAR(20)) so a blank's awarded
-- marks line up with its accepted answers. There is deliberately no per-blank
-- maximum: a stored allocation would have to be kept consistent with
-- exam_question.marks edits and with bank-side blank edits, and a suggested
-- split can be derived at display time instead. The only rule enforced is that
-- the blanks for one response cannot exceed that question's marks.
CREATE TABLE IF NOT EXISTS student_response_blank (
    student_question_response_id INTEGER NOT NULL
        REFERENCES student_question_response(student_question_response_id)
        ON DELETE CASCADE,
    blank_key VARCHAR(20) NOT NULL,
    marks_awarded NUMERIC(6,2) NOT NULL DEFAULT 0,
    PRIMARY KEY (student_question_response_id, blank_key)
);

-- ---------------------------------------------------------------------------
-- Regrade history
-- ---------------------------------------------------------------------------

-- Append-only record of every mark change after a response was first graded,
-- so a grade appeal months later can be answered. Mirrors the shape of
-- question_bank_history.
CREATE TABLE IF NOT EXISTS student_response_grade_history (
    grade_history_id SERIAL PRIMARY KEY,
    student_question_response_id INTEGER NOT NULL
        REFERENCES student_question_response(student_question_response_id)
        ON DELETE CASCADE,
    previous_marks NUMERIC(6,2),
    new_marks NUMERIC(6,2) NOT NULL,
    reason TEXT,
    changed_by_user_id INTEGER REFERENCES "user"(user_id) ON DELETE SET NULL,
    changed_by_email_snapshot VARCHAR(255),
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_student_response_grade_history_response
    ON student_response_grade_history (student_question_response_id, changed_at DESC);

-- ---------------------------------------------------------------------------
-- Grading sessions and response leases
-- ---------------------------------------------------------------------------

-- One row per grader working on one exam question. scope records how the
-- grader took the work: 'question' claims every ungraded response at once
-- (the common case, since graders usually split an exam by question), 'batch'
-- takes a fixed number at a time (used when several people split one
-- question).
CREATE TABLE IF NOT EXISTS grading_session (
    grading_session_id SERIAL PRIMARY KEY,
    exam_question_id INTEGER NOT NULL
        REFERENCES exam_question(exam_question_id) ON DELETE CASCADE,
    grader_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    scope VARCHAR(20) NOT NULL DEFAULT 'batch'
        CHECK (scope IN ('question', 'batch')),
    started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_active_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_grading_session_open
    ON grading_session (exam_question_id, grader_user_id)
    WHERE ended_at IS NULL;

-- One response can be claimed by at most one session at a time, which the
-- primary key alone guarantees. Claims are handed out with FOR UPDATE SKIP
-- LOCKED so two graders pressing the same button never receive the same
-- response, and expired claims are swept as part of handing out the next
-- batch rather than by a background job -- a grader who closes their browser
-- releases their work automatically.
CREATE TABLE IF NOT EXISTS grading_claim (
    student_question_response_id INTEGER PRIMARY KEY
        REFERENCES student_question_response(student_question_response_id)
        ON DELETE CASCADE,
    grading_session_id INTEGER NOT NULL
        REFERENCES grading_session(grading_session_id) ON DELETE CASCADE,
    claimed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_grading_claim_session
    ON grading_claim (grading_session_id);

CREATE INDEX IF NOT EXISTS idx_grading_claim_expires_at
    ON grading_claim (expires_at);

-- ---------------------------------------------------------------------------
-- TA grading permission
-- ---------------------------------------------------------------------------

-- The other offering_ta_assignment flags are all read-only views. Grading is a
-- write, so it gets its own flag rather than riding on can_view_results:
-- otherwise granting a TA sight of results would silently grant them the
-- ability to change scores, and withdrawing grading later could not be done
-- without also withdrawing results access.
ALTER TABLE offering_ta_assignment
    ADD COLUMN IF NOT EXISTS can_grade BOOLEAN NOT NULL DEFAULT FALSE;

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
              OR (p_permission = 'grading' AND ota.can_grade)
            )
        )
      )
  );
$$;

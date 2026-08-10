-- Drop the grading lease tables. Manual grading now saves one response at a
-- time instead of reserving a batch and confirming it at the end.
-- Kept in sync with init/28_manual_grading.sql, which no longer creates them,
-- so fresh Docker volumes and migrated volumes converge on the same schema.
--
-- The lease was the wrong way round. grading_claim held a sixty-minute
-- reservation in the database while everything the grader typed stayed in the
-- browser, so closing the tab lost the work and left the reservation standing
-- for the rest of the hour. The claim query also excluded any response already
-- claimed without checking who claimed it, so a grader who reloaded was locked
-- out of their own work with no endpoint to recover the session.
--
-- Nothing replaces them. Who graded a response and when is already on
-- student_question_response.graded_by_user_id and graded_at, which is what the
-- queue's per-grader counts are now built from. Two graders are kept from
-- overwriting each other by a rule rather than a lock: a response already
-- graded by somebody else can only be changed through a regrade, which states
-- a reason and is written to student_response_grade_history.
--
-- No data is lost that is still read. grading_claim rows are transient by
-- design, and grading_session recorded only who had work open, never a mark.

DROP TABLE IF EXISTS grading_claim;
DROP TABLE IF EXISTS grading_session;

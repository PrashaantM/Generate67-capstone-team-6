-- Question banks are scoped to a course (question_bank.course_id) only.
-- The offering_question_bank many-to-many table required explicitly
-- assigning a bank to each course offering before it could be used in an
-- exam for that offering -- a dead-end workflow (see FR3.4) removed in favor
-- of every active bank in a course being available to every offering of
-- that course. Idempotent: safe to re-run on every backend startup.

DROP TABLE IF EXISTS offering_question_bank;

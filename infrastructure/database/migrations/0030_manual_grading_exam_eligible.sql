-- Let short answer and fill in the blank questions be drawn into exams.
-- Kept in sync with init/29_manual_grading_exam_eligible.sql so fresh Docker
-- volumes and migrated volumes converge on the same schema.
--
-- migrations/0012 held auto-generation pools to MC/MA/TF with the note that it
-- would stay that way "until typed grading exists". Manual grading now exists:
-- responses to these types import unscored and are graded through analytics,
-- statistics hold a question back until every student has been graded for it,
-- and the printed paper gives them a write-in area. The type restriction is
-- what is left, so it comes off here.
--
-- q.difficulty IS NOT NULL stays: auto-generation selects by difficulty band,
-- so a question without one still cannot be drawn from a pool.

CREATE OR REPLACE VIEW available_questions_by_pool AS
SELECT
    ep.pool_id,
    ep.exam_id,
    ep.bank_id,
    q.question_id,
    q.difficulty,
    q.topic,
    q.usage_count,
    q.status
FROM exam_question_pool ep
JOIN question_bank_question qbq
  ON qbq.bank_id = ep.bank_id
JOIN question q
  ON q.question_id = qbq.question_id
WHERE q.status = 'active'
  AND q.difficulty IS NOT NULL;

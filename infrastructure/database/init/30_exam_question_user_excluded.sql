-- Separate "the instructor excluded this question" from "reconciliation set
-- this question aside".
--
-- exam_question.is_excluded has always meant the second thing: a row shrinking
-- the exam pushed out, which get_pool_capacity still counts as capacity and
-- reconciliation offers back as a free re-include candidate the next time the
-- exam grows. That is the right behaviour for a question the system parked.
--
-- Auto-generation now also lets an instructor exclude a question outright, and
-- that has to mean the opposite: never draw it, do not count it as capacity,
-- and never propose putting it back. Both still set is_excluded (so every
-- existing "skip this row" check keeps working unchanged); this column is what
-- tells the two apart.
--
-- Kept in sync with migrations/0032_exam_question_user_excluded.sql so fresh
-- Docker volumes and migrated volumes converge on the same schema.

ALTER TABLE exam_question
    ADD COLUMN IF NOT EXISTS is_user_excluded BOOLEAN NOT NULL DEFAULT FALSE;

-- Existing excluded rows keep the old meaning: they were all created by
-- reconciliation, so none of them are instructor exclusions.

-- Capacity and re-include lookups both filter on this flag for a single exam.
CREATE INDEX IF NOT EXISTS idx_exam_question_user_excluded
    ON exam_question (exam_id)
    WHERE is_user_excluded = TRUE;

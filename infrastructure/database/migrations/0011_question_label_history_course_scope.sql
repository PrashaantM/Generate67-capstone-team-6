-- Follow-up to 0008_question_labels.sql: question_label_history previously
-- carried no course/scope information of its own, so a viewer's access to a
-- history row depended entirely on the *current* question_label row via
-- label_id -- which is ON DELETE SET NULL, so a deleted label's course
-- became permanently unrecoverable, and a question shared between two
-- courses could leak the other course's label history through the still-live
-- label row (no course filter was possible at all).
--
-- Snapshotting scope/course_id at write time (see app/services/question_labels.py)
-- means history stays filterable by viewing course even after the label
-- itself is renamed or deleted. Safe to run more than once: guarded DDL,
-- and the backfill only touches rows that don't have a snapshot yet.

ALTER TABLE question_label_history
    ADD COLUMN IF NOT EXISTS label_scope_snapshot VARCHAR(10)
        CHECK (label_scope_snapshot IN ('course', 'global'));

-- ON DELETE SET NULL mirrors label_id's own FK: if the course itself is
-- later deleted, the row falls back to the "unknown scope" state (both
-- snapshot columns effectively unusable), which the read-side filter
-- already treats as hidden from every viewer -- safe, not a leak.
ALTER TABLE question_label_history
    ADD COLUMN IF NOT EXISTS course_id_snapshot INTEGER REFERENCES course(course_id) ON DELETE SET NULL;

-- Backfill from the still-live label row where possible. Rows whose
-- label_id is already NULL (the label was deleted before this migration
-- ran) cannot be recovered -- they stay NULL/NULL, which the read-side
-- filter in question_labels.get_label_history() treats as "don't expose to
-- any course," the safe default for data with no recoverable scope.
UPDATE question_label_history qlh
SET
    label_scope_snapshot = ql.scope_type,
    course_id_snapshot = ql.course_id
FROM question_label ql
WHERE ql.label_id = qlh.label_id
  AND qlh.label_scope_snapshot IS NULL;

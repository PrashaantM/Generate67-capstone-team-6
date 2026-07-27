-- Phase 1 of the topic/tag -> reusable QuestionLabel migration. Applies to
-- a database volume that already existed before this change was introduced
-- (see init/20_question_labels.sql for the fresh-database equivalent).
--
-- Introduces a single reusable label entity (question_label) that many
-- questions can share, replacing the free-text question.topic column and
-- the per-question question_tag table. This migration is additive and
-- dual-write only: it does not drop question.topic or question_tag(_history)
-- -- the application keeps writing both the old and new systems until the
-- frontend cuts over to labels, at which point a later migration removes
-- the old column/tables.
--
-- Safe to run more than once: every DDL statement is guarded, and every
-- backfill/UPDATE either no-ops via ON CONFLICT/WHERE NOT EXISTS or
-- recomputes a value idempotently.

CREATE TABLE IF NOT EXISTS question_label (
    label_id            SERIAL PRIMARY KEY,
    name                VARCHAR(100) NOT NULL,
    description         TEXT,
    color               VARCHAR(7),
    scope_type          VARCHAR(10) NOT NULL DEFAULT 'course'
                            CHECK (scope_type IN ('course', 'global')),
    course_id           INTEGER REFERENCES course(course_id),
    usage_count         INTEGER NOT NULL DEFAULT 0,
    created_by_user_id  INTEGER REFERENCES "user"(user_id) ON DELETE SET NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Name is unique within a course's label set, and separately unique among
-- global-scope labels. Two partial indexes (rather than one over
-- (course_id, name)) because course_id is NULL for global-scope rows, and
-- NULL never satisfies a UNIQUE constraint against other NULLs.
CREATE UNIQUE INDEX IF NOT EXISTS uq_question_label_course_name
    ON question_label (course_id, LOWER(name))
    WHERE scope_type = 'course';

CREATE UNIQUE INDEX IF NOT EXISTS uq_question_label_global_name
    ON question_label (LOWER(name))
    WHERE scope_type = 'global';

CREATE TABLE IF NOT EXISTS question_label_assignment (
    question_label_assignment_id SERIAL PRIMARY KEY,
    question_id  INTEGER NOT NULL REFERENCES question(question_id) ON DELETE CASCADE,
    label_id     INTEGER NOT NULL REFERENCES question_label(label_id) ON DELETE CASCADE,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (question_id, label_id)
);

CREATE INDEX IF NOT EXISTS idx_question_label_assignment_question_id
    ON question_label_assignment (question_id);

CREATE INDEX IF NOT EXISTS idx_question_label_assignment_label_id
    ON question_label_assignment (label_id);

-- Append-only audit trail, mirroring question_tag_history. label_id is kept
-- nullable with ON DELETE SET NULL and label_name_snapshot is stored
-- separately so history survives a label being renamed or deleted later.
CREATE TABLE IF NOT EXISTS question_label_history (
    question_label_history_id SERIAL PRIMARY KEY,
    question_id          INTEGER NOT NULL REFERENCES question(question_id) ON DELETE CASCADE,
    label_id              INTEGER REFERENCES question_label(label_id) ON DELETE SET NULL,
    label_name_snapshot   VARCHAR(100) NOT NULL,
    action                VARCHAR(10) NOT NULL CHECK (action IN ('added', 'removed')),
    changed_by_user_id    INTEGER REFERENCES "user"(user_id) ON DELETE SET NULL,
    changed_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_question_label_history_question_id
    ON question_label_history (question_id);

-- ---------------------------------------------------------------------------
-- Backfill: one label per distinct (course, name) pair, derived from
-- question.topic. A question not linked to any bank (and therefore no
-- course) gets a global-scope label instead of being dropped.
-- ---------------------------------------------------------------------------
INSERT INTO question_label (name, scope_type, course_id)
SELECT DISTINCT
    INITCAP(TRIM(source.topic)),
    CASE WHEN source.course_id IS NULL THEN 'global' ELSE 'course' END,
    source.course_id
FROM (
    SELECT DISTINCT q.topic AS topic, qb.course_id AS course_id
    FROM question q
    LEFT JOIN question_bank_question qbq ON qbq.question_id = q.question_id
    LEFT JOIN question_bank qb ON qb.bank_id = qbq.bank_id
    WHERE q.topic IS NOT NULL AND TRIM(q.topic) <> ''
) source
ON CONFLICT DO NOTHING;

-- Backfill labels from question_tag the same way. Tag text is already
-- lowercased at write time; if a topic-derived label already exists for the
-- same (course, name) the unique index makes this a no-op, so a matching
-- tag and topic collapse onto one shared label rather than creating two.
INSERT INTO question_label (name, scope_type, course_id)
SELECT DISTINCT
    source.tag,
    CASE WHEN source.course_id IS NULL THEN 'global' ELSE 'course' END,
    source.course_id
FROM (
    SELECT DISTINCT qt.tag AS tag, qb.course_id AS course_id
    FROM question_tag qt
    LEFT JOIN question_bank_question qbq ON qbq.question_id = qt.question_id
    LEFT JOIN question_bank qb ON qb.bank_id = qbq.bank_id
) source
ON CONFLICT DO NOTHING;

-- Assign every question its topic-derived label.
INSERT INTO question_label_assignment (question_id, label_id)
SELECT DISTINCT q.question_id, ql.label_id
FROM question q
LEFT JOIN question_bank_question qbq ON qbq.question_id = q.question_id
LEFT JOIN question_bank qb ON qb.bank_id = qbq.bank_id
JOIN question_label ql
  ON LOWER(ql.name) = LOWER(TRIM(q.topic))
 AND (
      (qb.course_id IS NOT NULL AND ql.scope_type = 'course' AND ql.course_id = qb.course_id)
   OR (qb.course_id IS NULL AND ql.scope_type = 'global')
 )
WHERE q.topic IS NOT NULL AND TRIM(q.topic) <> ''
ON CONFLICT DO NOTHING;

-- Assign every question its tag-derived label(s).
INSERT INTO question_label_assignment (question_id, label_id)
SELECT DISTINCT qt.question_id, ql.label_id
FROM question_tag qt
LEFT JOIN question_bank_question qbq ON qbq.question_id = qt.question_id
LEFT JOIN question_bank qb ON qb.bank_id = qbq.bank_id
JOIN question_label ql
  ON LOWER(ql.name) = LOWER(qt.tag)
 AND (
      (qb.course_id IS NOT NULL AND ql.scope_type = 'course' AND ql.course_id = qb.course_id)
   OR (qb.course_id IS NULL AND ql.scope_type = 'global')
 )
ON CONFLICT DO NOTHING;

-- Carry the tag add/remove audit trail over onto the new history table. The
-- WHERE NOT EXISTS guard (rather than ON CONFLICT, since this table has no
-- natural uniqueness) keeps a re-run from duplicating rows. DISTINCT is
-- needed too: a question in more than one bank in the same course joins to
-- the same qth row multiple times (once per bank), which would otherwise
-- produce duplicate identical history rows within this single INSERT.
INSERT INTO question_label_history (
    question_id, label_id, label_name_snapshot, action, changed_by_user_id, changed_at
)
SELECT DISTINCT
    qth.question_id,
    ql.label_id,
    qth.tag,
    qth.action,
    qth.changed_by_user_id,
    qth.changed_at
FROM question_tag_history qth
LEFT JOIN question_bank_question qbq ON qbq.question_id = qth.question_id
LEFT JOIN question_bank qb ON qb.bank_id = qbq.bank_id
LEFT JOIN question_label ql
  ON LOWER(ql.name) = LOWER(qth.tag)
 AND (
      (qb.course_id IS NOT NULL AND ql.scope_type = 'course' AND ql.course_id = qb.course_id)
   OR (qb.course_id IS NULL AND ql.scope_type = 'global')
 )
WHERE NOT EXISTS (
    SELECT 1 FROM question_label_history qlh
    WHERE qlh.question_id = qth.question_id
      AND qlh.label_name_snapshot = qth.tag
      AND qlh.action = qth.action
      AND qlh.changed_at = qth.changed_at
      AND qlh.changed_by_user_id IS NOT DISTINCT FROM qth.changed_by_user_id
);

-- Recompute usage_count for every label (idempotent: always derived fresh
-- from the current assignment rows, never incremented in place here).
UPDATE question_label ql
SET usage_count = (
    SELECT COUNT(*) FROM question_label_assignment qla WHERE qla.label_id = ql.label_id
);

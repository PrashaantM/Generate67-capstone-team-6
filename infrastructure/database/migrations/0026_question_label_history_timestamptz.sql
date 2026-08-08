-- Same bug and same fix as 0025, on the other history table that reaches the
-- UI without a workaround.
--
-- question_label_history.changed_at was TIMESTAMP (no timezone), so the API
-- serialized it without a UTC offset and QuestionLabels.jsx, which calls
-- `new Date(value).toLocaleString()` directly, read it as local time. The
-- combined bank-history feed happens to survive this because
-- QuestionBankHistoryModal.jsx normalizes offset-less values by appending Z,
-- but the label history panel has no such workaround and is wrong today.
--
-- Existing values are reinterpreted as UTC. That is safe here for the same
-- reason it was for 0025: nothing passes changed_at from Python, so every row
-- came from the column default evaluated by Postgres on a UTC session (see
-- _record_label_history in app/services/question_labels.py). The rows carried
-- over from question_tag_history by init/20 came from that table's identical
-- default.
--
-- Guarded on the column still being naive so a rerun is a genuine no-op. See
-- 0025 for why that matters: applied to an already-converted column the
-- expression yields a naive timestamp that is then read back in the session's
-- timezone, and this file reruns whenever it is renamed.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'question_label_history'
          AND column_name = 'changed_at'
          AND data_type = 'timestamp without time zone'
    ) THEN
        EXECUTE $ddl$
            ALTER TABLE question_label_history
                ALTER COLUMN changed_at TYPE TIMESTAMPTZ
                USING changed_at AT TIME ZONE 'UTC'
        $ddl$;
    END IF;
END $$;

ALTER TABLE question_label_history
    ALTER COLUMN changed_at SET DEFAULT CURRENT_TIMESTAMP;

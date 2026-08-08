-- exam_parameter_change_log.changed_at was TIMESTAMP (no timezone), so
-- asyncpg returned naive datetimes and the API serialized them without a
-- UTC offset. The frontend's `new Date(...)` then parsed that as local
-- time instead of UTC, showing Parameter History entries several hours
-- off from when they actually happened.
--
-- The conversion is guarded on the column still being naive rather than run
-- unconditionally. Applied to a naive column, `changed_at AT TIME ZONE 'UTC'`
-- names its timezone explicitly and does not depend on the session. Applied
-- to a column that is already TIMESTAMPTZ it would mean the opposite: the
-- expression yields a naive timestamp, and casting that back to TIMESTAMPTZ
-- reads it in whatever the session timezone happens to be, silently shifting
-- every stored instant on a non-UTC session. That path is reachable because
-- this file runs on every backend startup and reruns outright whenever it is
-- renamed, which has already happened once (0015 collided with
-- 0015_ta_role.sql). The guard makes the rerun a genuine no-op instead of
-- something that is only safe while the session stays UTC.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'exam_parameter_change_log'
          AND column_name = 'changed_at'
          AND data_type = 'timestamp without time zone'
    ) THEN
        EXECUTE $ddl$
            ALTER TABLE exam_parameter_change_log
                ALTER COLUMN changed_at TYPE TIMESTAMPTZ
                USING changed_at AT TIME ZONE 'UTC'
        $ddl$;
    END IF;
END $$;

ALTER TABLE exam_parameter_change_log
    ALTER COLUMN changed_at SET DEFAULT CURRENT_TIMESTAMP;

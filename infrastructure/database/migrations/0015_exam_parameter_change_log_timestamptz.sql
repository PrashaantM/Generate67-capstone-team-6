-- exam_parameter_change_log.changed_at was TIMESTAMP (no timezone), so
-- asyncpg returned naive datetimes and the API serialized them without a
-- UTC offset. The frontend's `new Date(...)` then parsed that as local
-- time instead of UTC, showing Parameter History entries several hours
-- off from when they actually happened. The DB session runs in UTC, so
-- existing values are reinterpreted as UTC when converting.
-- Idempotent: safe to re-run on every backend startup.

ALTER TABLE exam_parameter_change_log
    ALTER COLUMN changed_at TYPE TIMESTAMPTZ USING changed_at AT TIME ZONE 'UTC';

ALTER TABLE exam_parameter_change_log
    ALTER COLUMN changed_at SET DEFAULT CURRENT_TIMESTAMP;

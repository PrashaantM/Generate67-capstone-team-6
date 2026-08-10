-- FR2.1 / FR8.2 / FR12.1 — canonical student privacy identity foundation.
--
-- Legacy ExamForge anonymous IDs were derived directly from student_id
-- (for example student_id=42 -> S000042). Rotate those identifiers to stable
-- opaque random pseudonyms and add lifecycle metadata needed for later PII
-- de-identification without deleting academic-history relationships.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE student
    ADD COLUMN IF NOT EXISTS anonymous_id VARCHAR(32);

ALTER TABLE student
    ADD COLUMN IF NOT EXISTS pii_scrubbed_at TIMESTAMPTZ;

ALTER TABLE student
    ADD COLUMN IF NOT EXISTS pii_scrubbed_by INTEGER;

-- A retained academic record must be able to lose its institution-issued ID.
ALTER TABLE student
    ALTER COLUMN student_number DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'student_pii_scrubbed_by_fkey'
          AND conrelid = 'student'::regclass
    ) THEN
        ALTER TABLE student
            ADD CONSTRAINT student_pii_scrubbed_by_fkey
            FOREIGN KEY (pii_scrubbed_by)
            REFERENCES "user"(user_id)
            ON DELETE SET NULL;
    END IF;
END
$$;

-- 96 random bits encoded as 24 uppercase hex characters. Re-running after a
-- successful migration is a no-op because opaque IDs do not match S######.
UPDATE student
SET anonymous_id = 'STU-' || UPPER(ENCODE(gen_random_bytes(12), 'hex'))
WHERE anonymous_id IS NULL
   OR anonymous_id ~ '^S[0-9]{6}$';

ALTER TABLE student
    ALTER COLUMN anonymous_id SET NOT NULL;

-- Keep every student insertion path safe, including integration/dev tooling
-- that inserts directly instead of calling the roster service. Application
-- code may provide its own canonical value; this default is used only when
-- anonymous_id is omitted.
ALTER TABLE student
    ALTER COLUMN anonymous_id SET DEFAULT (
        'STU-' || UPPER(ENCODE(gen_random_bytes(12), 'hex'))
    );

DROP INDEX IF EXISTS student_anonymous_id_unique;

CREATE UNIQUE INDEX IF NOT EXISTS student_anonymous_id_unique
    ON student (anonymous_id);

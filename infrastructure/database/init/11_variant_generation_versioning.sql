-- Variant generation sessions: preserve each generate run as a versioned batch.

CREATE TABLE IF NOT EXISTS variant_generation_session (
    generation_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    count INTEGER NOT NULL CHECK (count > 0),
    strategy VARCHAR(20) NOT NULL CHECK (strategy IN ('both', 'questions', 'answers')),
    generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    generated_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    notes TEXT
);

ALTER TABLE exam_variant
ADD COLUMN IF NOT EXISTS generation_id INTEGER
    REFERENCES variant_generation_session(generation_id) ON DELETE CASCADE;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'exam_variant_exam_id_variant_label_key'
          AND conrelid = 'exam_variant'::regclass
    ) THEN
        ALTER TABLE exam_variant DROP CONSTRAINT exam_variant_exam_id_variant_label_key;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE indexname = 'exam_variant_exam_gen_label_key'
    ) THEN
        CREATE UNIQUE INDEX exam_variant_exam_gen_label_key
            ON exam_variant(exam_id, generation_id, variant_label)
            WHERE generation_id IS NOT NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE indexname = 'exam_variant_exam_label_legacy_key'
    ) THEN
        CREATE UNIQUE INDEX exam_variant_exam_label_legacy_key
            ON exam_variant(exam_id, variant_label)
            WHERE generation_id IS NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_generation_session_exam_active
    ON variant_generation_session(exam_id, is_active);

CREATE INDEX IF NOT EXISTS idx_exam_variant_generation_id
    ON exam_variant(generation_id);

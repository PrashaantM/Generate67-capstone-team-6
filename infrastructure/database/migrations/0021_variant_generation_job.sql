-- Queue table backing async exam variant generation: FastAPI enqueues a row
-- here instead of doing the permutation/persist work inline in the request
-- handler; the worker polls this table, claims one row at a time with
-- FOR UPDATE SKIP LOCKED, and does the actual work.

CREATE TABLE IF NOT EXISTS variant_generation_job (
    job_id                  SERIAL PRIMARY KEY,
    exam_id                 INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    requested_by_user_id    INTEGER REFERENCES "user"(user_id) ON DELETE SET NULL,
    count                   INTEGER NOT NULL,
    strategy                VARCHAR(20) NOT NULL,
    replace_existing        BOOLEAN NOT NULL DEFAULT FALSE,
    status                  VARCHAR(20) NOT NULL DEFAULT 'queued',
    result                  JSONB,
    error_message           TEXT,
    created_at              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    started_at              TIMESTAMP,
    completed_at            TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_variant_generation_job_status
    ON variant_generation_job (status, created_at);

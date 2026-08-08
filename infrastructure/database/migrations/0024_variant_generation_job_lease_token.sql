-- Backs the worker's optimistic lease check for variant_generation_job (see
-- worker/worker_app/tasks.py: generate_exam_variants /
-- _claim_next_variant_generation_job). Each claim stamps a fresh random
-- token here; the claiming worker's completion/failure update is
-- conditioned on that token still being current. Without this, a job
-- reclaimed via STUCK_PROCESSING_JOB_TIMEOUT_MINUTES -- whether the
-- original worker actually crashed, or it is just still legitimately
-- running past the timeout -- had no way to tell whether it still "owned"
-- the job, so both workers could persist a duplicate set of variants, or a
-- late-finishing loser could clobber the winner's final status.

ALTER TABLE variant_generation_job ADD COLUMN IF NOT EXISTS lease_token UUID;

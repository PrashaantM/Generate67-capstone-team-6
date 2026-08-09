-- Upgrades variant_generation_job's ownership/retry model from a fixed
-- STUCK_PROCESSING_JOB_TIMEOUT_MINUTES timeout to a real lease, and adds the
-- columns needed for transient-failure retry with exponential backoff (see
-- worker/worker_app/tasks.py). A fixed timeout can reclaim a job that is
-- still legitimately running past that many minutes just as readily as one
-- whose worker actually crashed; a lease that the still-alive worker keeps
-- renewing (via lease_expires_at) tells those two cases apart.
--
-- next_attempt_at lets a transiently-failed job (e.g. a dropped DB
-- connection) go back to 'queued' and be retried automatically after a
-- backoff delay, instead of the previous behavior of every failure going
-- straight to 'failed'. Reusing 'queued' (rather than adding a new status
-- value) keeps this compatible with the existing
-- VariantGenerationJobStatusValue Literal in backend/app/schemas/variants.py
-- and _ACTIVE_VARIANT_GENERATION_JOB_STATUSES in backend/app/routers/
-- exams.py, so no API/frontend contract changes are required.

ALTER TABLE variant_generation_job
    ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ;

-- Claim query scans for status = 'queued' rows ready to run now, and for
-- status = 'processing' rows whose lease has expired -- these partial
-- indexes keep both lookups cheap as the table grows, without indexing rows
-- the claim query never looks at (completed/failed jobs).
CREATE INDEX IF NOT EXISTS idx_variant_generation_job_queue_ready
    ON variant_generation_job (next_attempt_at, created_at)
    WHERE status = 'queued';

CREATE INDEX IF NOT EXISTS idx_variant_generation_job_lease_expiry
    ON variant_generation_job (lease_expires_at)
    WHERE status = 'processing';

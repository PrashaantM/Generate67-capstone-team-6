-- Collapses "finalized" and "completed" into a single "ready" status. The
-- separate "completed" step (gated on >=1 generated variant, reached via the
-- old "Complete Exam" action) no longer exists: once an exam leaves draft it
-- is "ready", and generating variants / uploading results / exporting
-- variants are all simply available while an exam is in that state.
-- Lifecycle is now: draft -> ready -> analytics_available, with archived
-- reachable (and reversible, via previous_status) from ready/analytics_available.
ALTER TABLE exam DROP CONSTRAINT IF EXISTS exam_status_check;

UPDATE exam SET status = 'ready' WHERE status IN ('finalized', 'completed');
UPDATE exam SET previous_status = 'ready' WHERE previous_status IN ('finalized', 'completed');

ALTER TABLE exam ADD CONSTRAINT exam_status_check
    CHECK (status IN ('draft', 'ready', 'analytics_available', 'archived'));

-- Pre-aggregated exam analytics, computed by the worker instead of on every
-- dashboard request. exam_analytics_cache holds the last computed summary
-- (the same JSON shape GET /analysis/exams/{exam_id}/summary returns for
-- variant_id=NULL); analytics_refresh_queue is a small work queue the
-- worker drains with FOR UPDATE SKIP LOCKED, following the same pattern as
-- variant_generation_job. Unlike variant jobs, nothing polls this queue for
-- a result, so it doesn't need a status/started_at/completed_at lifecycle —
-- a row existing just means "recompute this exam's cache."

CREATE TABLE IF NOT EXISTS exam_analytics_cache (
    exam_id                 INTEGER PRIMARY KEY REFERENCES exam(exam_id) ON DELETE CASCADE,
    summary                 JSONB NOT NULL,
    computed_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS analytics_refresh_queue (
    exam_id                 INTEGER PRIMARY KEY REFERENCES exam(exam_id) ON DELETE CASCADE,
    requested_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

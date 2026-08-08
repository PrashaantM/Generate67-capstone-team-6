-- app.services.exam_analytics.compute_exam_summary (the aggregation both
-- GET /analysis/exams/{exam_id}/summary on a cache miss and the worker's
-- compute_analytics task run) filters and joins through this chain on every
-- call: result_upload.exam_id -> student_exam_result.upload_id ->
-- student_question_response.student_exam_result_id. None of the three FK
-- columns had an index (a Postgres foreign key does not implicitly index
-- the referencing column, only the referenced one), so every summary
-- computation sequential-scanned result_upload and student_exam_result in
-- full regardless of how small the one exam being summarized is. Now that
-- exam_analytics_cache correctly self-heals on a miss instead of serving
-- stale or all-zero data (see the exam_analytics_cache fixes this
-- migration ships alongside), cache misses are common enough (any exam
-- before its first upload, or the moment right after any upload/deletion)
-- that this scan cost is worth closing.

CREATE INDEX IF NOT EXISTS idx_result_upload_exam_id
    ON result_upload (exam_id);

CREATE INDEX IF NOT EXISTS idx_student_exam_result_upload_id
    ON student_exam_result (upload_id);

CREATE INDEX IF NOT EXISTS idx_student_question_response_student_exam_result_id
    ON student_question_response (student_exam_result_id);

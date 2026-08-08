"""
Background task implementations for the MCQ worker.

Each function corresponds to one polling loop task in main.py.
Replace the placeholder bodies with real logic as features are built.
"""

import json
import logging

import asyncpg

logger = logging.getLogger(__name__)


# How long a job may sit in 'processing' before it's considered abandoned
# (e.g. the worker that claimed it crashed, or its container was killed,
# between claiming and marking the job completed/failed) and eligible to be
# reclaimed by the next poll tick. Without this, a crash mid-job leaves that
# row stuck at 'processing' forever — nothing else in the schema (no lease
# column, no heartbeat) ever un-sticks it. Generous relative to how long
# variant generation actually takes (seconds, even at MAX_VARIANTS) so a
# still-legitimately-running job is never reclaimed out from under itself.
STUCK_PROCESSING_JOB_TIMEOUT_MINUTES = 10

_CLAIM_VARIANT_GENERATION_JOB_SQL = """
    SELECT job_id, exam_id, requested_by_user_id, count, strategy,
           replace_existing, status, started_at
    FROM variant_generation_job
    WHERE status = 'queued'
       OR (
            status = 'processing'
            AND started_at < now() - make_interval(mins => $1::int)
       )
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
"""


async def _claim_next_variant_generation_job(conn: asyncpg.Connection) -> dict | None:
    """
    Claims one queued row from variant_generation_job (if any), marking it
    'processing' before returning it. Uses FOR UPDATE SKIP LOCKED inside its
    own short transaction so that multiple worker replicas polling
    concurrently never claim — and therefore never double-process — the same
    job.

    Also reclaims jobs stuck in 'processing' for longer than
    STUCK_PROCESSING_JOB_TIMEOUT_MINUTES, so a worker crash between claiming
    a job and completing it doesn't strand that job forever — the next poll
    (from this worker after a restart, or another replica) picks it back up.
    """
    async with conn.transaction():
        row = await conn.fetchrow(
            _CLAIM_VARIANT_GENERATION_JOB_SQL,
            STUCK_PROCESSING_JOB_TIMEOUT_MINUTES,
        )
        if row is None:
            return None
        job = dict(row)
        if job["status"] == "processing":
            logger.warning(
                "Reclaiming variant_generation_job %s stuck in 'processing' "
                "since %s (worker likely crashed mid-job)",
                job["job_id"],
                job["started_at"],
            )
        await conn.execute(
            """
            UPDATE variant_generation_job
            SET status = 'processing', started_at = now()
            WHERE job_id = $1
            """,
            job["job_id"],
        )
    return job


async def generate_exam_variants(conn: asyncpg.Connection) -> None:
    """
    Drains the variant_generation_job queue.

    FastAPI's generate-variants/regenerate endpoints (backend/app/routers/
    exams.py) no longer do this work inline in the request handler — they
    just INSERT a 'queued' row here and return 202. This task claims one
    queued job at a time (see `_claim_next_variant_generation_job`), does the
    real work via app.services.variant_generation.generate_variants_for_exam,
    records the same audit-log entry the router used to write synchronously,
    and marks the job 'completed' (with its result) or 'failed' (with an
    error message).

    After finishing a job it immediately tries to claim the next one instead
    of waiting for the next 5s poll tick, so a burst of requests drains
    quickly. One job's failure is caught and recorded on that job without
    stopping the loop from continuing to drain the rest of the queue.
    """
    try:
        from app.services.audit_log import write_audit_log
        from app.services.variant_generation import (
            ExamNotFinalizedError,
            NoExamQuestionsError,
            VariantRegenerationBlockedError,
            generate_variants_for_exam,
        )
    except ImportError:
        # The backend's app package isn't importable in this container — see
        # docker-compose.yml's worker service volumes, which mount
        # ./backend/app to /app/app specifically so this import resolves.
        # This used to fail silently, leaving every queued job stuck at
        # 'queued' forever with zero signal. Log loudly instead so a future
        # deployment-wiring regression shows up in worker logs immediately.
        logger.error(
            "Cannot import app.services.variant_generation / "
            "app.services.audit_log — the backend package is not mounted "
            "into this worker container. Variant generation jobs will stay "
            "queued until this is fixed (see docker-compose.yml worker "
            "service volumes and worker/requirements.txt).",
            exc_info=True,
        )
        return

    while True:
        job = await _claim_next_variant_generation_job(conn)
        if job is None:
            return

        job_id = job["job_id"]
        exam_id = job["exam_id"]
        requested_by_user_id = job["requested_by_user_id"]
        count = job["count"]
        strategy = job["strategy"]
        replace_existing = job["replace_existing"]

        try:
            exam_title = await conn.fetchval(
                "SELECT exam_title FROM exam WHERE exam_id = $1",
                exam_id,
            )

            previous_variant_count = None
            if replace_existing:
                previous_variant_count = await conn.fetchval(
                    "SELECT COUNT(*) FROM exam_variant WHERE exam_id = $1",
                    exam_id,
                )

            variants = await generate_variants_for_exam(
                conn,
                exam_id,
                count,
                strategy,
                replace_existing=replace_existing,
                user_id=requested_by_user_id,
            )

            result = {
                "exam_id": exam_id,
                "count": count,
                "strategy": strategy,
                "variants": [variant.model_dump(mode="json") for variant in variants],
            }

            await conn.execute(
                """
                UPDATE variant_generation_job
                SET status = 'completed',
                    completed_at = now(),
                    result = $2::jsonb
                WHERE job_id = $1
                """,
                job_id,
                json.dumps(result),
            )

            if replace_existing:
                action = "exam.variants.regenerate"
                details = (
                    f"previous_variant_count={previous_variant_count}; "
                    f"new_count={len(variants)}; strategy={strategy}"
                )
            else:
                action = "exam.variants.generate"
                details = f"count={len(variants)}; strategy={strategy}"

            await write_audit_log(
                conn,
                action=action,
                success=True,
                actor_user_id=requested_by_user_id,
                target_type="exam",
                target_id=exam_id,
                target_label=exam_title,
                details=details,
            )
        except (
            ExamNotFinalizedError,
            NoExamQuestionsError,
            VariantRegenerationBlockedError,
            ValueError,
        ) as exc:
            await conn.execute(
                """
                UPDATE variant_generation_job
                SET status = 'failed', completed_at = now(), error_message = $2
                WHERE job_id = $1
                """,
                job_id,
                str(exc),
            )
        except Exception as exc:  # noqa: BLE001 - one bad job must not stop the drain loop
            logger.error(
                "variant_generation_job %s failed unexpectedly: %s",
                job_id,
                exc,
                exc_info=True,
            )
            try:
                await conn.execute(
                    """
                    UPDATE variant_generation_job
                    SET status = 'failed', completed_at = now(), error_message = $2
                    WHERE job_id = $1
                    """,
                    job_id,
                    str(exc),
                )
            except Exception:
                logger.error(
                    "Failed to mark variant_generation_job %s as failed",
                    job_id,
                    exc_info=True,
                )


async def generate_exam_variants_for_exam(
    conn: asyncpg.Connection,
    exam_id: int,
    count: int,
    strategy: str,
) -> list[dict]:
    """
    Worker entry point for single-exam variant generation (FR13.1).
    """
    try:
        from app.services.variant_generation import generate_variants_for_exam
    except ImportError:
        logger.error(
            "Cannot import app.services.variant_generation — the backend "
            "package is not mounted into this worker container.",
            exc_info=True,
        )
        return []

    variants = await generate_variants_for_exam(
        conn,
        exam_id,
        count,
        strategy,
        replace_existing=False,
    )
    return [variant.model_dump() for variant in variants]


async def generate_answer_keys(conn: asyncpg.Connection) -> None:
    """
    Should allow each exam variant to expose a pre-computed answer key aligned
    to its specific question order.

    - Should select variants where answer_key is not yet populated
    - Should fetch the correct option for every question in the variant's order
    - Should build an answer-key mapping of question_id -> correct_option
    - Should persist the answer key back to the variant row
    """
    pass


async def import_csv_results(conn: asyncpg.Connection) -> None:
    """
    Should allow student result CSV files to be ingested and persisted as
    scored exam results.

    - Should poll the import queue for pending CSV records
    - Should parse each row into student_id, variant_label, and answers
    - Should resolve the matching exam_id and variant_id from exam_variants
    - Should insert the scored result into exam_results
    - Should mark each import record as processed to prevent re-processing
    """
    pass


_CLAIM_ANALYTICS_REFRESH_SQL = """
    DELETE FROM analytics_refresh_queue
    WHERE exam_id = (
        SELECT exam_id
        FROM analytics_refresh_queue
        ORDER BY requested_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    RETURNING exam_id
"""

_UPSERT_ANALYTICS_CACHE_SQL = """
    INSERT INTO exam_analytics_cache (exam_id, summary, computed_at)
    VALUES ($1, $2::jsonb, now())
    ON CONFLICT (exam_id) DO UPDATE
    SET summary = $2::jsonb, computed_at = now()
"""


async def compute_analytics(conn: asyncpg.Connection) -> None:
    """
    Allows the analytics API to serve pre-aggregated exam statistics without
    performing expensive queries on every dashboard request.

    Drains analytics_refresh_queue (populated by results.py after a results
    upload or deletion — see that router's enqueue calls), recomputing and
    upserting each exam's result-statistics summary into
    exam_analytics_cache via the same aggregation
    app.services.exam_analytics.compute_exam_summary uses for a live
    (cache-miss) request, so the cached and live-computed shapes never
    drift apart.
    """
    try:
        from app.services.exam_analytics import compute_exam_summary
    except ImportError:
        logger.error(
            "Cannot import app.services.exam_analytics — the backend "
            "package is not mounted into this worker container. "
            "Analytics caches will not refresh until this is fixed.",
            exc_info=True,
        )
        return

    while True:
        row = await conn.fetchrow(_CLAIM_ANALYTICS_REFRESH_SQL)
        if row is None:
            return

        exam_id = row["exam_id"]
        try:
            summary = await compute_exam_summary(conn, exam_id, None)
            await conn.execute(
                _UPSERT_ANALYTICS_CACHE_SQL,
                exam_id,
                json.dumps(summary),
            )
        except Exception as exc:  # noqa: BLE001 - one bad exam must not stop the drain loop
            logger.error(
                "analytics refresh for exam %s failed: %s",
                exam_id,
                exc,
                exc_info=True,
            )

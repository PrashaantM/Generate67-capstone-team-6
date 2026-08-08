"""
Background task implementations for the MCQ worker.

Each function corresponds to one polling loop task in main.py.
Replace the placeholder bodies with real logic as features are built.
"""

import json
import logging
import uuid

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

    Every claim (fresh or reclaimed) is stamped with a new random
    lease_token. generate_exam_variants conditions every write it makes for
    this job on that token still being current, so if this reclaim actually
    raced a still-legitimately-running worker (the timeout fired but that
    worker had not crashed, just not finished yet) rather than a genuinely
    dead one, only one of the two ends up persisting its work — see that
    function's docstring for the full reasoning.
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
                "since %s (worker likely crashed mid-job, or it is still "
                "running past the %s-minute timeout)",
                job["job_id"],
                job["started_at"],
                STUCK_PROCESSING_JOB_TIMEOUT_MINUTES,
            )
        lease_token = uuid.uuid4()
        await conn.execute(
            """
            UPDATE variant_generation_job
            SET status = 'processing', started_at = now(), lease_token = $2
            WHERE job_id = $1
            """,
            job["job_id"],
            lease_token,
        )
        job["lease_token"] = lease_token
    return job


class _JobLeaseLostError(Exception):
    """
    Raised internally when this worker's completion/failure update for a
    job affects zero rows — meaning another worker already reclaimed the
    same job (see STUCK_PROCESSING_JOB_TIMEOUT_MINUTES /
    _claim_next_variant_generation_job) and holds a newer lease_token.
    Never escapes generate_exam_variants; it only exists to trigger a
    rollback of this worker's now-stale work via the enclosing transaction.
    """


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

    Generating the variants and marking the job 'completed' run inside one
    transaction, and the completion update only takes effect while this
    worker still holds the job's lease_token. Without the transaction,
    generate_variants_for_exam committed its own work (the
    variant_generation_session, exam_variant/variant_question/
    variant_answer_option rows) independently, well before the job was
    marked 'completed' — a worker crash in that window left the job stuck
    at 'processing' with the variants already persisted, so the next
    stuck-job reclaim ran generate_variants_for_exam a second time and
    created a duplicate set of variants. Without the lease check, the same
    thing could happen even without a crash: if a job legitimately runs
    longer than STUCK_PROCESSING_JOB_TIMEOUT_MINUTES, another worker
    reclaims it and starts a second, concurrent attempt, and whichever one
    commits its completion update last would silently overwrite the
    other's status. Now either everything (generation + audit log +
    completion) commits together with a verified-current lease, or (on a
    crash, or on losing the lease to a reclaim) none of it does, and the
    job is retried cleanly from scratch on the next claim.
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
        lease_token = job["lease_token"]

        try:
            async with conn.transaction():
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

                completed_row = await conn.fetchrow(
                    """
                    UPDATE variant_generation_job
                    SET status = 'completed',
                        completed_at = now(),
                        result = $3::jsonb
                    WHERE job_id = $1 AND lease_token = $2
                    RETURNING job_id
                    """,
                    job_id,
                    lease_token,
                    json.dumps(result),
                )
                if completed_row is None:
                    raise _JobLeaseLostError(job_id)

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
        except _JobLeaseLostError:
            logger.warning(
                "variant_generation_job %s was reclaimed by another worker "
                "before this attempt finished — discarding this worker's "
                "now-duplicate work instead of committing it",
                job_id,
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
                SET status = 'failed', completed_at = now(), error_message = $3
                WHERE job_id = $1 AND lease_token = $2
                """,
                job_id,
                lease_token,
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
                    SET status = 'failed', completed_at = now(), error_message = $3
                    WHERE job_id = $1 AND lease_token = $2
                    """,
                    job_id,
                    lease_token,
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
        WHERE NOT (exam_id = ANY($1::int[]))
        ORDER BY requested_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    RETURNING exam_id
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

    The claim (DELETE ... RETURNING), the recompute, and the cache upsert
    all run inside one transaction per exam. Without that, the claim commits
    the moment it runs — since _CLAIM_ANALYTICS_REFRESH_SQL is a plain
    fetchrow with no surrounding transaction — so a failure in either step
    after the claim would drop the row from analytics_refresh_queue with
    nothing re-enqueuing it: that refresh request is simply lost and the
    cache keeps its old contents. Wrapping the three in a transaction means
    a failure rolls the claim back too, leaving the exam queued for the next
    poll tick to retry (see _claim_next_variant_generation_job for the same
    idea applied to the variant queue).

    A rolled-back claim leaves that exam_id at the front of the queue again,
    so the claim query takes an exclusion list (`failed_exam_ids`) of every
    exam_id that has already failed once in this call and skips them. Without
    that, a single persistently-failing exam (bad data that always raises in
    compute_exam_summary, say) would either spin this function in a tight
    claim-fail-rollback loop on that one exam, or — if failures instead
    aborted the whole drain — permanently starve every other exam behind it
    in the queue, since each new call would just reclaim the same broken
    exam first every time. Skipping it for the rest of *this* call lets
    every other queued exam still get refreshed this tick; the broken one is
    retried fresh (with an empty exclusion list) on the next poll tick, same
    as any other left-in-the-queue failure.
    """
    try:
        from app.services.exam_analytics import (
            UPSERT_EXAM_ANALYTICS_CACHE_SQL,
            compute_exam_summary,
        )
    except ImportError:
        logger.error(
            "Cannot import app.services.exam_analytics — the backend "
            "package is not mounted into this worker container. "
            "Analytics caches will not refresh until this is fixed.",
            exc_info=True,
        )
        return

    failed_exam_ids: list[int] = []

    while True:
        # None until the claim below succeeds, so a failure raised by the
        # claim itself (e.g. a dropped connection) is distinguishable from a
        # failure while processing an already-claimed exam_id.
        exam_id = None
        try:
            async with conn.transaction():
                row = await conn.fetchrow(
                    _CLAIM_ANALYTICS_REFRESH_SQL, failed_exam_ids
                )
                if row is None:
                    return

                exam_id = row["exam_id"]
                summary = await compute_exam_summary(conn, exam_id, None)
                await conn.execute(
                    UPSERT_EXAM_ANALYTICS_CACHE_SQL,
                    exam_id,
                    json.dumps(summary),
                )
        except Exception as exc:  # noqa: BLE001 - one bad exam must not stop the drain loop
            if exam_id is None:
                # Failed to even claim a row — likely a connection-level
                # problem that will not clear up by retrying instantly in a
                # tight loop. Let it propagate so the caller's poll interval
                # provides backoff before the next attempt.
                raise
            logger.error(
                "analytics refresh for exam %s failed: %s",
                exam_id,
                exc,
                exc_info=True,
            )
            failed_exam_ids.append(exam_id)

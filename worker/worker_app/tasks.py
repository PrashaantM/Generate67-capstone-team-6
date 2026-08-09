"""
Background task implementations for the MCQ worker.

Each function corresponds to one polling loop task in main.py.
Replace the placeholder bodies with real logic as features are built.
"""

import asyncio
import json
import logging
import os
import random
import time
import uuid

import asyncpg

logger = logging.getLogger(__name__)


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        logger.warning("Invalid %s=%r — defaulting to %d", name, raw, default)
        return default
    if value < 1:
        logger.warning("%s=%d must be >= 1 — defaulting to %d", name, value, default)
        return default
    return value


# How long a claimed job's lease is valid before another worker is allowed to
# reclaim it (see _claim_next_variant_generation_job). Unlike the old fixed
# STUCK_PROCESSING_JOB_TIMEOUT_MINUTES, this is renewed implicitly on every
# claim (a job re-claimed after its lease expires gets a fresh lease of this
# same length), so it only needs to comfortably exceed how long a single
# generation attempt actually takes.
WORKER_LEASE_SECONDS = _int_env("WORKER_LEASE_SECONDS", 300)

# Default retry budget for a job that fails with a transient (infrastructure)
# error. Exhausting this moves the job straight to 'failed' instead of
# retrying forever, so one permanently-broken job can't monopolize a worker.
WORKER_MAX_ATTEMPTS = _int_env("WORKER_MAX_ATTEMPTS", 3)

# Safety net only: rows left 'processing' with no lease_expires_at at all
# (e.g. a row that was already 'processing' when the lease_expires_at column
# was added) fall back to this fixed timeout instead of being stuck forever.
# Every claim made by the current code always stamps lease_expires_at, so in
# steady state this branch of the claim query should never match.
LEGACY_STUCK_PROCESSING_JOB_TIMEOUT_MINUTES = 10

# Exception types treated as transient/infrastructure failures eligible for
# automatic retry, as opposed to permanent (validation/logic) errors or
# unexpected programming errors — both of which fail the job immediately
# rather than risk retrying something that will just fail identically every
# time. Deliberately narrow: retrying every possible exception risks masking
# real bugs and spinning a poison job through its whole attempt budget on
# something that was never going to succeed.
_TRANSIENT_EXCEPTION_TYPES = (
    asyncpg.PostgresConnectionError,
    asyncpg.TooManyConnectionsError,
    asyncpg.DeadlockDetectedError,
    asyncpg.SerializationError,
    asyncpg.LockNotAvailableError,
    asyncpg.QueryCanceledError,
    ConnectionResetError,
    ConnectionRefusedError,
    TimeoutError,
)


def _retry_delay_seconds(attempt_count: int) -> float:
    """
    Exponential backoff with jitter: attempt 1 -> ~5s, 2 -> ~15s, 3 -> ~45s,
    4+ capped at 120s. Jitter avoids many jobs that failed around the same
    time (e.g. a brief DB blip) all retrying in lockstep.
    """
    base = min(120.0, 5.0 * (3 ** max(0, attempt_count - 1)))
    return base + random.uniform(0, base * 0.2)


_CLAIM_VARIANT_GENERATION_JOB_SQL = """
    SELECT job_id, exam_id, requested_by_user_id, count, strategy,
           replace_existing, status, started_at, attempt_count, max_attempts
    FROM variant_generation_job
    WHERE (
            status = 'queued'
            AND (next_attempt_at IS NULL OR next_attempt_at <= now())
          )
       OR (
            status = 'processing'
            AND (
                lease_expires_at < now()
                OR (
                    lease_expires_at IS NULL
                    AND started_at < now() - make_interval(mins => $1::int)
                )
            )
          )
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
"""


async def _claim_next_variant_generation_job(
    conn: asyncpg.Connection, lease_seconds: int = WORKER_LEASE_SECONDS
) -> dict | None:
    """
    Claims one ready row from variant_generation_job (if any), marking it
    'processing' before returning it. Uses FOR UPDATE SKIP LOCKED inside its
    own short transaction so that multiple worker replicas polling
    concurrently never claim — and therefore never double-process — the same
    job.

    A row is claimable if it's freshly 'queued' (and not waiting out a retry
    backoff via next_attempt_at), or if it's 'processing' with an expired
    lease — meaning whichever worker last claimed it either crashed or is
    still running well past its lease, in which case a fresh attempt is
    allowed to take over. See LEGACY_STUCK_PROCESSING_JOB_TIMEOUT_MINUTES for
    the fallback that covers rows with no lease_expires_at at all.

    Every claim (fresh or reclaimed) is stamped with a new random
    lease_token and a lease_expires_at `lease_seconds` in the future.
    generate_exam_variants conditions every write it makes for this job on
    that token still being current, so if this reclaim actually raced a
    still-legitimately-running worker (the lease just expired, but that
    worker had not crashed) rather than a genuinely dead one, only one of
    the two ends up persisting its work — see generate_exam_variants'
    docstring for the full reasoning.
    """
    async with conn.transaction():
        row = await conn.fetchrow(
            _CLAIM_VARIANT_GENERATION_JOB_SQL,
            LEGACY_STUCK_PROCESSING_JOB_TIMEOUT_MINUTES,
        )
        if row is None:
            return None
        job = dict(row)
        if job["status"] == "processing":
            logger.warning(
                "Reclaiming variant_generation_job %s stuck in 'processing' "
                "(lease expired, or no lease recorded and started_at is "
                "past the %s-minute legacy timeout) — worker likely "
                "crashed mid-job, or it is still running past its lease",
                job["job_id"],
                LEGACY_STUCK_PROCESSING_JOB_TIMEOUT_MINUTES,
            )
        lease_token = uuid.uuid4()
        await conn.execute(
            """
            UPDATE variant_generation_job
            SET status = 'processing',
                started_at = COALESCE(started_at, now()),
                lease_token = $2,
                lease_expires_at = now() + make_interval(secs => $3::int),
                attempt_count = attempt_count + 1
            WHERE job_id = $1
            """,
            job["job_id"],
            lease_token,
            lease_seconds,
        )
        job["lease_token"] = lease_token
        job["attempt_count"] = (job["attempt_count"] or 0) + 1
        job["max_attempts"] = job["max_attempts"] or WORKER_MAX_ATTEMPTS
    return job


class _JobLeaseLostError(Exception):
    """
    Raised internally when this worker's completion update for a job affects
    zero rows — meaning another worker already reclaimed the same job (its
    lease expired) and holds a newer lease_token. Never escapes
    generate_exam_variants; it only exists to trigger a rollback of this
    worker's now-stale work via the enclosing transaction.
    """


async def _mark_job_failed(
    conn: asyncpg.Connection, job_id: int, lease_token, error_message: str
) -> None:
    """
    Marks a job 'failed', but only if this worker still holds its lease.
    Verifying the update actually affected a row (rather than trusting this
    worker's in-memory ownership) stops a stale worker — one whose lease
    already expired and was reclaimed by someone else — from overwriting a
    newer attempt's status.
    """
    row = await conn.fetchrow(
        """
        UPDATE variant_generation_job
        SET status = 'failed', completed_at = now(), error_message = $3
        WHERE job_id = $1 AND lease_token = $2
        RETURNING job_id
        """,
        job_id,
        lease_token,
        error_message,
    )
    if row is None:
        logger.warning(
            "variant_generation_job %s was no longer owned by this worker "
            "when its failure was recorded — a newer attempt owns it now",
            job_id,
        )


async def _schedule_retry_or_fail(
    conn: asyncpg.Connection,
    job_id: int,
    lease_token,
    attempt_count: int,
    max_attempts: int,
    error_message: str,
) -> None:
    """
    Reschedules a transiently-failed job for another attempt (back to
    'queued', with next_attempt_at set after an exponential backoff+jitter
    delay), unless it has already exhausted its attempt budget — in which
    case it's marked 'failed' instead, so a persistently-broken job can't
    retry forever and monopolize the queue.
    """
    if attempt_count >= max_attempts:
        logger.warning(
            "variant_generation_job %s exhausted %d/%d attempts — marking "
            "failed instead of retrying again",
            job_id,
            attempt_count,
            max_attempts,
        )
        await _mark_job_failed(
            conn,
            job_id,
            lease_token,
            f"Max attempts ({max_attempts}) exceeded: {error_message}",
        )
        return

    delay_seconds = _retry_delay_seconds(attempt_count)
    row = await conn.fetchrow(
        """
        UPDATE variant_generation_job
        SET status = 'queued',
            next_attempt_at = now() + make_interval(secs => $3::double precision),
            error_message = $4
        WHERE job_id = $1 AND lease_token = $2
        RETURNING job_id
        """,
        job_id,
        lease_token,
        delay_seconds,
        error_message,
    )
    if row is None:
        logger.warning(
            "variant_generation_job %s was no longer owned by this worker "
            "when its retry was scheduled — a newer attempt owns it now",
            job_id,
        )
        return
    logger.warning(
        "variant_generation_job %s failed transiently (attempt %d/%d) — "
        "retrying in %.1fs: %s",
        job_id,
        attempt_count,
        max_attempts,
        delay_seconds,
        error_message,
    )


async def generate_exam_variants(
    conn: asyncpg.Connection,
    *,
    lease_seconds: int | None = None,
    shutdown_requested=None,
    worker_id=None,
) -> int:
    """
    Drains the variant_generation_job queue. Returns the number of jobs
    claimed and processed (completed, retried, or failed) in this call, so
    a caller polling in a loop can back off when the queue was empty
    instead of hammering the database on a fixed interval regardless of
    load (see main.py's _poll_delay).

    FastAPI's generate-variants/regenerate endpoints (backend/app/routers/
    exams.py) no longer do this work inline in the request handler — they
    just INSERT a 'queued' row here and return 202. This task claims one
    ready job at a time (see `_claim_next_variant_generation_job`), does the
    real work via app.services.variant_generation.generate_variants_for_exam,
    records the same audit-log entry the router used to write synchronously,
    and marks the job 'completed' (with its result), retries it (back to
    'queued' with a backoff delay) on a transient failure, or 'failed' (with
    an error message) on a permanent one or an exhausted retry budget.

    After finishing a job it immediately tries to claim the next one instead
    of waiting for the next poll tick, so a burst of requests drains
    quickly. `shutdown_requested`, if given, is checked before every claim so
    a graceful shutdown stops picking up new work but still lets whatever
    job is currently mid-transaction finish rather than cutting it off.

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
    longer than its lease, another worker reclaims it and starts a second,
    concurrent attempt, and whichever one commits its completion update last
    would silently overwrite the other's status. Now either everything
    (generation + audit log + completion) commits together with a
    verified-current lease, or (on a crash, or on losing the lease to a
    reclaim) none of it does, and the job is retried cleanly from scratch on
    the next claim.
    """
    try:
        from app.services.audit_log import write_audit_log
        from app.services.variant_generation import (
            ExamNotReadyError,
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
        return 0

    if lease_seconds is None:
        lease_seconds = WORKER_LEASE_SECONDS

    processed = 0
    while True:
        if shutdown_requested is not None and shutdown_requested():
            return processed

        job = await _claim_next_variant_generation_job(conn, lease_seconds)
        if job is None:
            return processed
        processed += 1

        job_id = job["job_id"]
        exam_id = job["exam_id"]
        requested_by_user_id = job["requested_by_user_id"]
        count = job["count"]
        strategy = job["strategy"]
        replace_existing = job["replace_existing"]
        lease_token = job["lease_token"]
        attempt_count = job["attempt_count"]
        max_attempts = job["max_attempts"]

        started_at_monotonic = time.monotonic()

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
            logger.info(
                "task=variant_generation job_id=%s exam_id=%s worker_id=%s "
                "attempt=%d status=completed duration_ms=%d",
                job_id,
                exam_id,
                worker_id,
                attempt_count,
                int((time.monotonic() - started_at_monotonic) * 1000),
            )
        except _JobLeaseLostError:
            logger.warning(
                "variant_generation_job %s was reclaimed by another worker "
                "before this attempt finished — discarding this worker's "
                "now-duplicate work instead of committing it",
                job_id,
            )
        except (
            ExamNotReadyError,
            NoExamQuestionsError,
            VariantRegenerationBlockedError,
            ValueError,
        ) as exc:
            # Permanent/validation failures: retrying would just fail the
            # same way every time, so go straight to 'failed'.
            try:
                await _mark_job_failed(conn, job_id, lease_token, str(exc))
            except Exception:
                logger.error(
                    "Failed to mark variant_generation_job %s as failed",
                    job_id,
                    exc_info=True,
                )
        except _TRANSIENT_EXCEPTION_TYPES as exc:
            logger.error(
                "variant_generation_job %s failed with a transient error: %s",
                job_id,
                exc,
                exc_info=True,
            )
            try:
                await _schedule_retry_or_fail(
                    conn, job_id, lease_token, attempt_count, max_attempts, str(exc)
                )
            except Exception:
                logger.error(
                    "Failed to schedule retry for variant_generation_job %s",
                    job_id,
                    exc_info=True,
                )
        except Exception as exc:  # noqa: BLE001 - one bad job must not stop the drain loop
            logger.error(
                "variant_generation_job %s failed unexpectedly: %s",
                job_id,
                exc,
                exc_info=True,
            )
            try:
                await _mark_job_failed(conn, job_id, lease_token, str(exc))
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

    Not registered in main.py's active handler loop (it's a no-op today) —
    see TASK_HANDLERS there. Wire it back in once implemented.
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

    Not registered in main.py's active handler loop (it's a no-op today) —
    see TASK_HANDLERS there. Wire it back in once implemented.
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


async def compute_analytics(
    conn: asyncpg.Connection, *, shutdown_requested=None, worker_id=None
) -> int:
    """
    Allows the analytics API to serve pre-aggregated exam statistics without
    performing expensive queries on every dashboard request. Returns the
    number of exams refreshed in this call (see generate_exam_variants'
    return value for why callers care).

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

    `shutdown_requested`, if given, is checked before every claim so a
    graceful shutdown stops picking up new refreshes but still lets whatever
    exam is currently mid-transaction finish.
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
        return 0

    failed_exam_ids: list[int] = []
    processed = 0

    while True:
        if shutdown_requested is not None and shutdown_requested():
            return processed

        # None until the claim below succeeds, so a failure raised by the
        # claim itself (e.g. a dropped connection) is distinguishable from a
        # failure while processing an already-claimed exam_id.
        exam_id = None
        started_at_monotonic = time.monotonic()
        try:
            async with conn.transaction():
                row = await conn.fetchrow(
                    _CLAIM_ANALYTICS_REFRESH_SQL, failed_exam_ids
                )
                if row is None:
                    return processed

                exam_id = row["exam_id"]
                processed += 1
                summary = await compute_exam_summary(conn, exam_id, None)
                await conn.execute(
                    UPSERT_EXAM_ANALYTICS_CACHE_SQL,
                    exam_id,
                    json.dumps(summary),
                )
            logger.info(
                "task=analytics_refresh exam_id=%s worker_id=%s status=completed "
                "duration_ms=%d",
                exam_id,
                worker_id,
                int((time.monotonic() - started_at_monotonic) * 1000),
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

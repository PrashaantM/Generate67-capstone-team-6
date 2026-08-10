"""
Worker bootstrap for the MCQ Exam Management Platform.

This worker runs a simple polling loop that executes background task handlers.

It is intentionally lightweight so the system can be validated without a task queue dependency.

It can later be replaced without changing the overall architecture.
"""





import asyncio
import contextlib
import logging
import os
import signal
import sys
from typing import Optional

import asyncpg

from . import tasks

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

_shutdown: Optional[asyncio.Event] = None

# Only handlers that are actually implemented — see tasks.generate_answer_keys
# / tasks.import_csv_results docstrings. Invoking a no-op handler every poll
# tick has no effect beyond wasted cycles, so it's left out of the active
# registry rather than run for nothing; add it back here once implemented.
TASK_HANDLERS = [
    ("analytics", tasks.compute_analytics),
]

# Poll-wait ramp used while a loop finds no work: starts short so a burst of
# newly-queued jobs is picked up with low latency, and backs off the longer
# a loop stays idle so an empty queue doesn't hammer the database. Capped by
# each loop's configured poll interval (see _get_poll_interval).
_POLL_BACKOFF_STEPS = (0.5, 1.0, 2.0, 4.0)




# Signal handling

def _handle_signal(sig: int, _frame) -> None:
    """Translate OS signal into an asyncio shutdown event."""
    logger.info("Shutdown signal received: %s", signal.Signals(sig).name)
    if _shutdown:
        _shutdown.set()




# Configuration helpers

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


def _get_worker_concurrency() -> int:
    """
    Number of concurrent generate_exam_variants drain loops to run. Safe to
    run more than one because _claim_next_variant_generation_job uses
    SELECT ... FOR UPDATE SKIP LOCKED, so concurrent claimers never grab the
    same row — this just lets a burst of queued jobs drain in parallel
    instead of strictly one at a time.
    """
    return _int_env("WORKER_CONCURRENCY", 1)


def _get_poll_interval() -> float:
    """Maximum seconds a drain loop waits between polls once it's been idle
    for a while (see _POLL_BACKOFF_STEPS)."""
    raw = os.getenv("WORKER_POLL_INTERVAL", "").strip()
    default = 5.0
    if not raw:
        return default
    try:
        value = float(raw)
    except ValueError:
        logger.warning("Invalid WORKER_POLL_INTERVAL=%r — defaulting to %.1f", raw, default)
        return default
    if value <= 0:
        logger.warning("WORKER_POLL_INTERVAL=%s must be > 0 — defaulting to %.1f", raw, default)
        return default
    return value




# Database connectivity

async def _create_pool(concurrency: int) -> asyncpg.Pool:
    """
    Establishes the worker's reusable connection pool before entering the
    task loop.

    A worker that can't reach its database is not a worker — a missing
    DATABASE_URL, or a failed initial connection, exits the process non-zero
    instead of idling with a healthy-looking container while queued jobs
    silently pile up forever.

    Pool size is sized from `concurrency` (one connection per concurrent
    exam_variants drain loop, plus one for the other-handlers loop) by
    default, but can be overridden via WORKER_DB_POOL_MIN/WORKER_DB_POOL_MAX
    to fit the database's actual connection budget alongside the API pool
    and any other consumers.
    """
    url = os.getenv("DATABASE_URL")
    if url:
        url = url.replace("postgresql+asyncpg://", "postgresql://", 1)
    if not url:
        logger.error(
            "DATABASE_URL is not set — the worker cannot do anything "
            "without a database connection. Exiting instead of starting a "
            "container that looks healthy but can never claim a job."
        )
        sys.exit(1)

    min_size = _int_env("WORKER_DB_POOL_MIN", 1)
    default_max_size = max(10, concurrency + 1)
    max_size = _int_env("WORKER_DB_POOL_MAX", default_max_size)
    # Never let an explicit override starve the concurrency this process was
    # actually configured to run.
    max_size = max(max_size, min_size, concurrency + 1)

    try:
        pool = await asyncpg.create_pool(url, min_size=min_size, max_size=max_size)
    except Exception as exc:
        logger.error("Database connection failed: %s", exc)
        sys.exit(1)

    logger.info(
        "Database connection pool established (min_size=%d, max_size=%d)",
        min_size,
        max_size,
    )
    return pool




# Main loop

def _poll_delay(idle_streak: int, max_interval: float) -> float:
    index = max(idle_streak - 1, 0)
    if index < len(_POLL_BACKOFF_STEPS):
        delay = _POLL_BACKOFF_STEPS[index]
    else:
        delay = max_interval
    return min(delay, max_interval)


async def _poll_wait(shutdown: asyncio.Event, idle_streak: int, max_interval: float) -> None:
    # Wait for the next poll interval OR an early shutdown signal.
    # asyncio.wait_for raises TimeoutError when the interval expires
    # normally — that's the expected path, not an error.
    try:
        await asyncio.wait_for(shutdown.wait(), timeout=_poll_delay(idle_streak, max_interval))
    except asyncio.TimeoutError:
        pass


async def _exam_variants_worker_loop(
    worker_id: int, shutdown: asyncio.Event, pool: asyncpg.Pool, poll_interval: float
) -> None:
    """
    One of `concurrency` concurrent generate_exam_variants drain loops (see
    _get_worker_concurrency), each on its own pooled connection.
    """
    idle_streak = 0
    while not shutdown.is_set():
        try:
            async with pool.acquire() as conn:
                processed = await tasks.generate_exam_variants(
                    conn,
                    shutdown_requested=shutdown.is_set,
                    worker_id=f"exam-variants-{worker_id}",
                )
            idle_streak = 0 if processed else idle_streak + 1
        except Exception as exc:
            logger.error(
                "exam_variants worker %d failed: %s", worker_id, exc, exc_info=True
            )
            idle_streak += 1
        await _poll_wait(shutdown, idle_streak, poll_interval)


async def _other_task_handlers_loop(
    shutdown: asyncio.Event, pool: asyncpg.Pool, poll_interval: float
) -> None:
    """
    Sequential polling loop for task types other than exam_variants (see
    TASK_HANDLERS). Each handler acquires and releases its own connection
    rather than holding one connection for the whole cycle, so a slow
    handler doesn't keep a pooled connection tied up while the next handler
    (which may not even need it) runs.
    """
    idle_streak = 0
    while not shutdown.is_set():
        any_processed = False
        for name, handler in TASK_HANDLERS:
            try:
                async with pool.acquire() as conn:
                    processed = await handler(
                        conn,
                        shutdown_requested=shutdown.is_set,
                        worker_id="other-handlers",
                    )
                if processed:
                    any_processed = True
            except Exception as exc:
                logger.error("Task %s failed: %s", name, exc, exc_info=True)
        idle_streak = 0 if any_processed else idle_streak + 1
        await _poll_wait(shutdown, idle_streak, poll_interval)


async def _worker_loop(
    shutdown: asyncio.Event,
    pool: asyncpg.Pool,
    concurrency: int,
    poll_interval: float,
    shutdown_grace_seconds: float,
) -> None:
    """
    Runs background tasks on a polling loop until a shutdown signal is
    received, then gives in-flight work up to `shutdown_grace_seconds` to
    finish before returning — each drain loop stops claiming new jobs the
    moment shutdown is requested (see the `shutdown_requested` checks in
    tasks.py) but is allowed to finish whatever job it already claimed.

    If the grace period elapses with work still running, the loop is
    cancelled and the caller closes the pool anyway: any job still mid-flight
    loses its connection, but its lease will simply expire and be reclaimed
    by another worker — the same recovery path a hard crash goes through.

    Swap this entire function body for a Celery app.start() call when the
    team integrates a real task queue.  The shutdown event wiring stays the
    same because Celery's worker also respects SIGTERM.
    """
    logger.info(
        "Worker loop started (exam_variants concurrency=%d, poll_interval=%.1fs)",
        concurrency,
        poll_interval,
    )

    gather_task = asyncio.gather(
        *(
            _exam_variants_worker_loop(worker_id, shutdown, pool, poll_interval)
            for worker_id in range(concurrency)
        ),
        _other_task_handlers_loop(shutdown, pool, poll_interval),
    )

    await shutdown.wait()
    logger.info(
        "Shutdown requested — waiting up to %.0fs for in-flight work to finish",
        shutdown_grace_seconds,
    )
    try:
        await asyncio.wait_for(gather_task, timeout=shutdown_grace_seconds)
    except asyncio.TimeoutError:
        logger.warning(
            "Shutdown grace period (%.0fs) elapsed with work still in "
            "flight — closing the pool anyway; any unfinished job's lease "
            "will expire and be reclaimed by another worker",
            shutdown_grace_seconds,
        )
        gather_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await gather_task

    logger.info("Worker loop exited cleanly")




# Entry point

async def main() -> None:
    global _shutdown
    _shutdown = asyncio.Event()

    # Register signal handlers so Docker `docker stop` (SIGTERM) triggers a
    # clean shutdown rather than an abrupt SIGKILL after the grace period.
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    logger.info(
        "MCQ Exam Management Platform Worker starting — environment=%s",
        os.getenv("ENVIRONMENT", "development"),
    )

    concurrency = _get_worker_concurrency()
    poll_interval = _get_poll_interval()
    shutdown_grace_seconds = _int_env("WORKER_SHUTDOWN_GRACE_SECONDS", 30)

    pool = await _create_pool(concurrency)  # exits the process on failure
    try:
        await _worker_loop(
            _shutdown, pool, concurrency, poll_interval, shutdown_grace_seconds
        )
    finally:
        await pool.close()

    logger.info("MCQ Exam Management Platform Worker stopped")


if __name__ == "__main__":
    asyncio.run(main())

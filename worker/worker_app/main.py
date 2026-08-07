"""
Worker bootstrap for the MCQ Exam Management Platform.

This worker runs a simple polling loop that executes background task handlers.

It is intentionally lightweight so the system can be validated without a task queue dependency. 

It can later be replaced without changing the overall architecture.
"""





import asyncio
import logging
import os
import signal
from typing import Optional

import asyncpg

from . import tasks

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

_shutdown: Optional[asyncio.Event] = None





# Signal handling 

def _handle_signal(sig: int, _frame) -> None:
    """Translate OS signal into an asyncio shutdown event."""
    logger.info("Shutdown signal received: %s", signal.Signals(sig).name)
    if _shutdown:
        _shutdown.set()





# Database connectivity

def _get_worker_concurrency() -> int:
    """
    Number of concurrent generate_exam_variants drain loops to run. Safe to
    run more than one because _claim_next_variant_generation_job uses
    SELECT ... FOR UPDATE SKIP LOCKED, so concurrent claimers never grab the
    same row — this just lets a burst of queued jobs drain in parallel
    instead of strictly one at a time.
    """
    raw = os.getenv("WORKER_CONCURRENCY", "").strip()
    if not raw:
        return 1
    try:
        value = int(raw)
    except ValueError:
        logger.warning("Invalid WORKER_CONCURRENCY=%r — defaulting to 1", raw)
        return 1
    if value < 1:
        logger.warning("WORKER_CONCURRENCY=%d must be >= 1 — defaulting to 1", value)
        return 1
    return value


async def _create_pool(concurrency: int) -> Optional[asyncpg.Pool]:
    """
    Should allow the worker to establish a reusable connection pool before
    entering the task loop, and warn gracefully when DATABASE_URL is absent.

    Sized for `concurrency` concurrent exam_variants drain loops plus one
    extra connection for the sequential answer_keys/csv_imports/analytics
    cycle, since each concurrent drain loop holds its own connection for
    the duration of its claim-and-process work.
    """
    url = os.getenv("DATABASE_URL")
    if url:
        url = url.replace("postgresql+asyncpg://", "postgresql://", 1)
    if not url:
        logger.warning("DATABASE_URL not set — running without database")
        return None
    try:
        pool = await asyncpg.create_pool(url, max_size=max(10, concurrency + 1))
        logger.info("Database connection pool established")
        return pool
    except Exception as exc:
        logger.error("Database connection failed: %s", exc)
        return None






# Main loop

async def _poll_wait(shutdown: asyncio.Event) -> None:
    # Wait for the next poll interval OR an early shutdown signal.
    # asyncio.wait_for raises TimeoutError when the interval expires
    # normally — that's the expected path, not an error.
    try:
        await asyncio.wait_for(shutdown.wait(), timeout=5.0)
    except asyncio.TimeoutError:
        pass


async def _exam_variants_worker_loop(
    worker_id: int, shutdown: asyncio.Event, pool: asyncpg.Pool
) -> None:
    """
    One of `concurrency` concurrent generate_exam_variants drain loops (see
    _get_worker_concurrency), each on its own pooled connection.
    """
    while not shutdown.is_set():
        try:
            async with pool.acquire() as conn:
                await tasks.generate_exam_variants(conn)
        except Exception as exc:
            logger.error(
                "exam_variants worker %d failed: %s", worker_id, exc, exc_info=True
            )
        await _poll_wait(shutdown)


async def _other_task_handlers_loop(
    shutdown: asyncio.Event, pool: asyncpg.Pool
) -> None:
    """
    Sequential polling loop for the remaining, still-unimplemented task
    types. These are no-ops today, so unlike exam_variants there's nothing
    to gain from running them concurrently.
    """
    _task_handlers = [
        ("answer_keys", tasks.generate_answer_keys),
        ("csv_imports", tasks.import_csv_results),
        ("analytics",   tasks.compute_analytics),
    ]

    while not shutdown.is_set():
        async with pool.acquire() as conn:
            for name, handler in _task_handlers:
                try:
                    await handler(conn)
                except Exception as exc:
                    logger.error("Task %s failed: %s", name, exc, exc_info=True)
        await _poll_wait(shutdown)


async def _worker_loop(
    shutdown: asyncio.Event, pool: Optional[asyncpg.Pool], concurrency: int
) -> None:
    """
    Should allow background tasks to run on a fixed polling interval until a
    shutdown signal is received.

    Swap this entire function body for a Celery app.start() call when the
    team integrates a real task queue.  The shutdown event wiring stays the
    same because Celery's worker also respects SIGTERM.
    """
    logger.info("Worker loop started (exam_variants concurrency=%d)", concurrency)

    if pool is None:
        logger.debug("No database connection — idling until shutdown")
        await shutdown.wait()
        logger.info("Worker loop exited cleanly")
        return

    await asyncio.gather(
        *(
            _exam_variants_worker_loop(worker_id, shutdown, pool)
            for worker_id in range(concurrency)
        ),
        _other_task_handlers_loop(shutdown, pool),
    )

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
    pool = await _create_pool(concurrency)
    try:
        await _worker_loop(_shutdown, pool, concurrency)
    finally:
        if pool:
            await pool.close()

    logger.info("MCQ Exam Management Platform Worker stopped")


if __name__ == "__main__":
    asyncio.run(main())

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

async def _create_pool() -> Optional[asyncpg.Pool]:
    """
    Should allow the worker to establish a reusable connection pool before
    entering the task loop, and warn gracefully when DATABASE_URL is absent.
    """
    url = os.getenv("DATABASE_URL")
    if url:
        url = url.replace("postgresql+asyncpg://", "postgresql://", 1)
    if not url:
        logger.warning("DATABASE_URL not set — running without database")
        return None
    try:
        pool = await asyncpg.create_pool(url)
        logger.info("Database connection pool established")
        return pool
    except Exception as exc:
        logger.error("Database connection failed: %s", exc)
        return None





# Task handlers (replace with Celery tasks later)
#
# exam_variants is wired directly to tasks.generate_exam_variants below (it
# drains the variant_generation_job queue itself) — the placeholder wrapper
# that used to live here has been removed now that it does real work.

async def _process_answer_keys() -> None:
    """Produce answer keys aligned to each exam variant's question order."""
    logger.debug("answer_keys: placeholder — no work queued")


async def _process_csv_imports() -> None:
    """Ingest student result CSV files and persist scores to the database."""
    logger.debug("csv_import: placeholder — no work queued")


async def _process_analytics() -> None:
    """Compute aggregate exam analytics (pass rate, score distribution, etc.)."""
    logger.debug("analytics: placeholder — no work queued")





# Main loop

async def _worker_loop(shutdown: asyncio.Event, pool: Optional[asyncpg.Pool]) -> None:
    """
    Should allow background tasks to run on a fixed polling interval until a
    shutdown signal is received.

    Swap this entire function body for a Celery app.start() call when the
    team integrates a real task queue.  The shutdown event wiring stays the
    same because Celery's worker also respects SIGTERM.
    """
    logger.info("Worker loop started")

    _task_handlers = [
        ("exam_variants", tasks.generate_exam_variants),
        ("answer_keys",   tasks.generate_answer_keys),
        ("csv_imports",   tasks.import_csv_results),
        ("analytics",     tasks.compute_analytics),
    ]

    while not shutdown.is_set():
        if pool:
            async with pool.acquire() as conn:
                for name, handler in _task_handlers:
                    try:
                        await handler(conn)
                    except Exception as exc:
                        logger.error("Task %s failed: %s", name, exc, exc_info=True)
        else:
            logger.debug("Skipping task cycle — no database connection")

        # Wait for the next poll interval OR an early shutdown signal.
        # asyncio.wait_for raises TimeoutError when the interval expires
        # normally — that's the expected path, not an error.
        try:
            await asyncio.wait_for(shutdown.wait(), timeout=5.0)
        except asyncio.TimeoutError:
            pass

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

    pool = await _create_pool()
    try:
        await _worker_loop(_shutdown, pool)
    finally:
        if pool:
            await pool.close()

    logger.info("MCQ Exam Management Platform Worker stopped")


if __name__ == "__main__":
    asyncio.run(main())

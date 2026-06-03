"""
Worker bootstrap for the MCQ Exam Management Platform.

Architecture note: the polling loop here is intentionally simple so the team can
validate the container wiring before committing to a task queue library.  When the
project is ready for Celery or RQ, replace `_worker_loop` with a Celery worker
entry point and update the CMD in worker/Dockerfile accordingly.
"""
import asyncio
import logging
import os
import signal
from typing import Optional

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

_shutdown: Optional[asyncio.Event] = None


# ─── Signal handling ──────────────────────────────────────────────────────────

def _handle_signal(sig: int, _frame) -> None:
    """Translate OS signal into an asyncio shutdown event."""
    logger.info("Shutdown signal received: %s", signal.Signals(sig).name)
    if _shutdown:
        _shutdown.set()


# ─── Database connectivity ────────────────────────────────────────────────────

async def _check_db() -> None:
    """Verify the worker can reach PostgreSQL before entering the task loop."""
    url = os.getenv("DATABASE_URL")
    if not url:
        logger.warning("DATABASE_URL not set — skipping connectivity check")
        return
    try:
        import asyncpg  # noqa: PLC0415  (late import keeps startup fast when DB is optional)
        conn = await asyncpg.connect(url)
        await conn.close()
        logger.info("Database connectivity verified")
    except Exception as exc:
        logger.error("Database connection failed: %s", exc)


# ─── Task handlers (replace with Celery tasks later) ─────────────────────────

async def _process_exam_variants() -> None:
    """Generate question-order permutations for each exam variant."""
    logger.debug("exam_variants: placeholder — no work queued")


async def _process_answer_keys() -> None:
    """Produce answer keys aligned to each exam variant's question order."""
    logger.debug("answer_keys: placeholder — no work queued")


async def _process_csv_imports() -> None:
    """Ingest student result CSV files and persist scores to the database."""
    logger.debug("csv_import: placeholder — no work queued")


async def _process_analytics() -> None:
    """Compute aggregate exam analytics (pass rate, score distribution, etc.)."""
    logger.debug("analytics: placeholder — no work queued")


# ─── Main loop ────────────────────────────────────────────────────────────────

async def _worker_loop(shutdown: asyncio.Event) -> None:
    """
    Polling loop that runs all task handlers on a fixed interval.

    Swap this entire function body for a Celery app.start() call when the
    team integrates a real task queue.  The shutdown event wiring stays the
    same because Celery's worker also respects SIGTERM.
    """
    concurrency = int(os.getenv("WORKER_CONCURRENCY", "2"))
    logger.info("Worker loop started (concurrency=%d)", concurrency)

    while not shutdown.is_set():
        try:
            await asyncio.gather(
                _process_exam_variants(),
                _process_answer_keys(),
                _process_csv_imports(),
                _process_analytics(),
            )
            # Wait for the next poll interval OR an early shutdown signal.
            # asyncio.wait_for raises TimeoutError when the interval expires
            # normally — that's the expected path, not an error.
            await asyncio.wait_for(shutdown.wait(), timeout=5.0)
        except asyncio.TimeoutError:
            pass
        except Exception as exc:
            logger.error("Worker loop error: %s", exc, exc_info=True)

    logger.info("Worker loop exited cleanly")


# ─── Entry point ─────────────────────────────────────────────────────────────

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

    await _check_db()
    await _worker_loop(_shutdown)

    logger.info("MCQ Exam Management Platform Worker stopped")


if __name__ == "__main__":
    asyncio.run(main())

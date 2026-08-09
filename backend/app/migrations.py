"""
Applies forward-only schema migrations on backend startup.

`infrastructure/database/init/` only runs via Postgres's own
docker-entrypoint-initdb.d mechanism, which Docker skips once a volume
already has data — so a schema change added there never reaches an existing
deployment. Files placed in `infrastructure/database/migrations/` instead run
here, on every backend startup, tracked by filename in `schema_migrations` so
each one applies exactly once. Every migration file must be safe to run
against a live database (guard DDL with IF EXISTS/IF NOT EXISTS, guard data
changes with WHERE clauses that no-op once applied) since it may also run
redundantly on a freshly initialized volume.
"""

import logging
from pathlib import Path

import asyncpg

logger = logging.getLogger(__name__)

_BACKEND_DIR = Path(__file__).resolve().parents[1]


def _resolve_migrations_dir() -> Path:
    """Find the migrations directory from a Docker mount or a host checkout."""
    docker_mounted = Path("/infrastructure/database/migrations")
    if docker_mounted.is_dir():
        return docker_mounted
    return _BACKEND_DIR.parent / "infrastructure" / "database" / "migrations"


MIGRATIONS_DIR = _resolve_migrations_dir()

# Arbitrary fixed key for a session-level advisory lock (fits in a signed
# bigint). Every process running run_pending_migrations blocks on this same
# lock, so with multiple Uvicorn workers (or multiple app instances) starting
# at once, only one of them applies migrations at a time; the rest wait, then
# re-check schema_migrations and find nothing left to do.
_MIGRATION_ADVISORY_LOCK_KEY = 8_745_291_063


async def run_pending_migrations(pool: asyncpg.Pool) -> None:
    """Applies any migration file not yet recorded in schema_migrations."""
    if not MIGRATIONS_DIR.is_dir():
        logger.warning("Migrations directory not found at %s; skipping.", MIGRATIONS_DIR)
        return

    migration_files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    if not migration_files:
        return

    async with pool.acquire() as connection:
        await connection.execute("SELECT pg_advisory_lock($1)", _MIGRATION_ADVISORY_LOCK_KEY)
        try:
            await connection.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    filename VARCHAR(255) PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
                )
                """
            )

            # Re-read after acquiring the lock: another worker may have just
            # applied some (or all) of these while we were waiting.
            applied = {
                row["filename"]
                for row in await connection.fetch("SELECT filename FROM schema_migrations")
            }

            for migration_file in migration_files:
                if migration_file.name in applied:
                    continue

                logger.info("Applying database migration: %s", migration_file.name)
                sql = migration_file.read_text()

                try:
                    async with connection.transaction():
                        await connection.execute(sql)
                        await connection.execute(
                            "INSERT INTO schema_migrations (filename) VALUES ($1)",
                            migration_file.name,
                        )
                except Exception:
                    logger.exception(
                        "Migration failed: %s", migration_file.name
                    )
                    raise
        finally:
            await connection.execute("SELECT pg_advisory_unlock($1)", _MIGRATION_ADVISORY_LOCK_KEY)

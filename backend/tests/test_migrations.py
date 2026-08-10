"""
Validates the startup migration runner (app/migrations.py) applies each
migration file under infrastructure/database/migrations exactly once,
tracked via the schema_migrations table.
"""

import asyncio
from pathlib import Path

import pytest

from app.migrations import _MIGRATION_ADVISORY_LOCK_KEY, run_pending_migrations


REPO_ROOT = Path(__file__).resolve().parents[2]
EXAM_TITLE_UNIQUENESS_MIGRATION = (
    REPO_ROOT
    / "infrastructure"
    / "database"
    / "migrations"
    / "0018_exam_title_uniqueness_per_offering.sql"
)


class _FakeConnection:
    def __init__(self, already_applied):
        self.already_applied = set(already_applied)
        self.executed_sql = []
        self.inserted_filenames = []
        self.lock_calls = []

    async def execute(self, sql, *args):
        stripped = sql.strip()
        if stripped.startswith("INSERT INTO schema_migrations"):
            self.inserted_filenames.append(args[0])
            self.already_applied.add(args[0])
        elif stripped.startswith("SELECT pg_advisory_lock"):
            self.lock_calls.append(("lock", args[0]))
        elif stripped.startswith("SELECT pg_advisory_unlock"):
            self.lock_calls.append(("unlock", args[0]))
        else:
            self.executed_sql.append(sql)

    async def fetch(self, sql):
        return [{"filename": name} for name in self.already_applied]

    def transaction(self):
        return _NullTransaction()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        return False


class _NullTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        return False


class _FakePool:
    def __init__(self, connection):
        self.connection = connection

    def acquire(self):
        return self.connection


class _SharedMigrationStore:
    """Simulates a real Postgres database shared by multiple workers: one
    set of applied migrations, and one real advisory-lock-like mutex that
    genuinely blocks concurrent holders."""

    def __init__(self):
        self.applied = set()
        self.lock = asyncio.Lock()
        self.active_holders = 0
        self.max_concurrent_holders = 0
        self.inserted_filenames = []


class _ConcurrentFakeConnection:
    def __init__(self, store):
        self.store = store

    async def execute(self, sql, *args):
        # Yield to the event loop so two connections racing via
        # asyncio.gather actually interleave instead of one running to
        # completion before the other starts.
        await asyncio.sleep(0)
        stripped = sql.strip()
        if stripped.startswith("SELECT pg_advisory_lock"):
            await self.store.lock.acquire()
            self.store.active_holders += 1
            self.store.max_concurrent_holders = max(
                self.store.max_concurrent_holders, self.store.active_holders
            )
        elif stripped.startswith("SELECT pg_advisory_unlock"):
            self.store.active_holders -= 1
            self.store.lock.release()
        elif stripped.startswith("INSERT INTO schema_migrations"):
            self.store.inserted_filenames.append(args[0])
            self.store.applied.add(args[0])
        # CREATE TABLE / migration DDL: no-op.

    async def fetch(self, sql):
        await asyncio.sleep(0)
        return [{"filename": name} for name in self.store.applied]

    def transaction(self):
        return _NullTransaction()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        return False


class _ConcurrentFakePool:
    def __init__(self, store):
        self.store = store

    def acquire(self):
        return _ConcurrentFakeConnection(self.store)


@pytest.fixture
def migrations_dir(tmp_path, monkeypatch):
    directory = tmp_path / "migrations"
    directory.mkdir()
    (directory / "0001_first.sql").write_text("ALTER TABLE exam ADD COLUMN IF NOT EXISTS x INT;")
    (directory / "0002_second.sql").write_text("ALTER TABLE exam ADD COLUMN IF NOT EXISTS y INT;")
    monkeypatch.setattr("app.migrations.MIGRATIONS_DIR", directory)
    return directory


@pytest.mark.asyncio
async def test_applies_all_pending_migrations_in_order(migrations_dir):
    connection = _FakeConnection(already_applied=[])
    pool = _FakePool(connection)

    await run_pending_migrations(pool)

    assert connection.inserted_filenames == ["0001_first.sql", "0002_second.sql"]
    # executed_sql[0] is the schema_migrations bootstrap DDL; the rest are the migrations.
    assert len(connection.executed_sql) == 3
    assert connection.lock_calls == [
        ("lock", _MIGRATION_ADVISORY_LOCK_KEY),
        ("unlock", _MIGRATION_ADVISORY_LOCK_KEY),
    ]


@pytest.mark.asyncio
async def test_skips_already_applied_migrations(migrations_dir):
    connection = _FakeConnection(already_applied=["0001_first.sql"])
    pool = _FakePool(connection)

    await run_pending_migrations(pool)

    assert connection.inserted_filenames == ["0002_second.sql"]
    assert len(connection.executed_sql) == 2


@pytest.mark.asyncio
async def test_missing_migrations_dir_is_a_noop(tmp_path, monkeypatch):
    monkeypatch.setattr("app.migrations.MIGRATIONS_DIR", tmp_path / "does-not-exist")
    connection = _FakeConnection(already_applied=[])
    pool = _FakePool(connection)

    await run_pending_migrations(pool)

    assert connection.executed_sql == []
    assert connection.inserted_filenames == []


@pytest.mark.asyncio
async def test_concurrent_workers_serialize_and_apply_each_migration_once(migrations_dir):
    """Simulates the production `--workers 4` startup: multiple processes
    call run_pending_migrations against the same database at the same time.
    The advisory lock must serialize them, and the loser(s) must re-read
    schema_migrations after acquiring the lock instead of redundantly
    applying what the winner already recorded."""
    store = _SharedMigrationStore()
    pool_a = _ConcurrentFakePool(store)
    pool_b = _ConcurrentFakePool(store)

    await asyncio.gather(
        run_pending_migrations(pool_a),
        run_pending_migrations(pool_b),
    )

    assert sorted(store.inserted_filenames) == ["0001_first.sql", "0002_second.sql"]
    assert store.max_concurrent_holders == 1


@pytest.mark.asyncio
async def test_repeated_startup_is_a_noop_once_migrations_are_recorded(migrations_dir):
    """A second (duplicate) startup against an already-migrated database
    must not re-apply or re-insert anything."""
    store = _SharedMigrationStore()
    pool = _ConcurrentFakePool(store)

    await run_pending_migrations(pool)
    await run_pending_migrations(pool)

    assert store.inserted_filenames == ["0001_first.sql", "0002_second.sql"]


def test_exam_title_uniqueness_migration_never_changes_exam_lifecycle_state():
    """Existing duplicates must stop startup, not silently archive exams."""
    sql = EXAM_TITLE_UNIQUENESS_MIGRATION.read_text(encoding="utf-8")
    normalized = " ".join(sql.lower().split())

    assert "update exam" not in normalized
    assert "raise exception" in normalized
    assert "duplicate active exam titles exist" in normalized
    assert "rename or deliberately archive" in normalized


def test_exam_title_uniqueness_migration_diagnoses_then_enforces_active_titles():
    """The migration identifies collisions before adding the new index."""
    sql = EXAM_TITLE_UNIQUENESS_MIGRATION.read_text(encoding="utf-8")
    normalized = " ".join(sql.lower().split())

    assert "group by offering_id, lower(trim(exam_title))" in normalized
    assert "having count(*) > 1" in normalized
    assert "create unique index if not exists exam_title_unique_per_offering" in normalized
    assert "on exam (offering_id, lower(trim(exam_title)))" in normalized
    assert "where status != 'archived'" in normalized

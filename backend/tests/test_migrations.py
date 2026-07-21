"""
Validates the startup migration runner (app/migrations.py) applies each
migration file under infrastructure/database/migrations exactly once,
tracked via the schema_migrations table.
"""

from pathlib import Path

import pytest

from app.migrations import run_pending_migrations


class _FakeConnection:
    def __init__(self, already_applied):
        self.already_applied = set(already_applied)
        self.executed_sql = []
        self.inserted_filenames = []

    async def execute(self, sql, *args):
        if sql.strip().startswith("INSERT INTO schema_migrations"):
            self.inserted_filenames.append(args[0])
            self.already_applied.add(args[0])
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

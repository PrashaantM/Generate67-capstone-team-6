"""Guards against infrastructure/database/init/*.sql migration drift
breaking a database that's already been migrated once.

backend/tests/conftest.py's `_apply_schema` replays every file in
infrastructure/database/init/ against whatever state the connected database
is already in. Those files are written like one-shot Docker
docker-entrypoint-initdb.d scripts (`CREATE TABLE IF NOT EXISTS` plus
one-way `ALTER TABLE ... DROP/ADD CONSTRAINT` migrations) that assume they
run exactly once, against an empty database -- which is what real Docker
init does. But a second pytest session (or CI run) against a database that
already ran a prior session hits half-applied assumptions: the `CREATE
TABLE IF NOT EXISTS` statements become no-ops while later `ALTER`s still
fire, so a file that runs early in the sequence can find a *more*
restrictive constraint than it did the first time it ran.

That's exactly what broke ~100 DB-backed tests at once: on a database that
had already been migrated, 26_exam_ready_status.sql had already narrowed
exam_status_check to no longer allow 'finalized', so
07_demo_results_seed.sql's `INSERT ... status = 'finalized'` -- which is
only valid on a *fresh* database, before 26_ narrows the constraint --
raised psycopg2.errors.CheckViolation and cascaded into every test that
touches the schema. See git history for `_apply_schema` and
test_seed_status_matches_schema_position.py, which guards a related but
distinct part of this same failure mode (the seed literal itself, as
opposed to re-applying against non-fresh state).

`_apply_schema` now resets to an empty schema (`DROP SCHEMA public CASCADE;
CREATE SCHEMA public;`) before replaying the init files, specifically so
re-running it against an already-migrated database is safe. This test
proves that by doing it twice against the same connection -- reproducing
what a second pytest session, a reused CI runner, or a long-lived local dev
database sees. It runs against a disposable database of its own (not the
shared session-scoped `db_connection` every other test reads and writes
to), so `DROP SCHEMA ... CASCADE` here can't affect any other test.
"""

import os
from urllib.parse import urlparse

import psycopg2
import pytest

from tests.conftest import _apply_schema

_THROWAWAY_DB = "mcq_schema_idempotency_check"


def _connect(dbname):
    parsed = urlparse(os.environ["DATABASE_URL"])
    return psycopg2.connect(
        dbname=dbname,
        user=parsed.username,
        password=parsed.password,
        host=parsed.hostname,
        port=parsed.port or 5432,
    )


@pytest.fixture
def throwaway_db():
    try:
        admin_conn = _connect("postgres")
    except psycopg2.OperationalError as e:
        pytest.skip(f"Database not reachable. Skipping integration tests. ({e})")
    admin_conn.autocommit = True
    with admin_conn.cursor() as cur:
        cur.execute(f'DROP DATABASE IF EXISTS "{_THROWAWAY_DB}"')
        cur.execute(f'CREATE DATABASE "{_THROWAWAY_DB}"')

    conn = _connect(_THROWAWAY_DB)
    try:
        yield conn
    finally:
        conn.close()
        with admin_conn.cursor() as cur:
            cur.execute(f'DROP DATABASE IF EXISTS "{_THROWAWAY_DB}"')
        admin_conn.close()


def test_apply_schema_is_safe_to_rerun_against_an_already_migrated_database(throwaway_db):
    _apply_schema(throwaway_db)
    # The second call is the actual regression check: before the
    # DROP SCHEMA reset was added, this raised
    # psycopg2.errors.CheckViolation on the demo seed insert.
    _apply_schema(throwaway_db)

import os
from pathlib import Path
from urllib.parse import urlparse, urlunparse

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env")

_DEFAULT_DATABASE_URL = (
    "postgresql://capstone_user:test_secure_password@localhost:5432/mcq_test_db"
)


def _localhost_database_url(url: str) -> str:
    """Rewrite Docker Compose host ``db`` to ``localhost`` for host-side pytest."""
    normalized = url.replace("postgresql+asyncpg://", "postgresql://", 1)
    parsed = urlparse(normalized)
    if parsed.hostname != "db":
        return normalized

    port = parsed.port or 5432
    userinfo = ""
    if parsed.username:
        userinfo = parsed.username
        if parsed.password:
            userinfo += f":{parsed.password}"
        userinfo += "@"

    return urlunparse(parsed._replace(netloc=f"{userinfo}localhost:{port}"))


def _running_inside_container() -> bool:
    """True when pytest runs inside a Docker container (e.g. compose exec backend)."""
    return Path("/.dockerenv").exists()


# Host-side pytest: map Compose hostname ``db`` → ``localhost`` (port 5432 is published).
# In-container / CI: leave DATABASE_URL unchanged (@db or localhost respectively).
raw_db_url = os.getenv("DATABASE_URL") or _DEFAULT_DATABASE_URL
if _running_inside_container() or os.getenv("CI"):
    os.environ.setdefault("DATABASE_URL", _DEFAULT_DATABASE_URL)
else:
    os.environ["DATABASE_URL"] = _localhost_database_url(raw_db_url)
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-for-unit-tests")

import psycopg2
import pytest


SCHEMA_DIR = REPO_ROOT / "infrastructure" / "database" / "init"
# Derived from the directory listing (not hardcoded) so this can't drift out
# of sync with infrastructure/database/init/ again. All filenames use
# zero-padded two-digit numeric prefixes, so lexicographic sort matches
# dependency order.
SCHEMA_FILES = tuple(path.name for path in sorted(SCHEMA_DIR.glob("*.sql")))


def _apply_schema(conn):
    # infrastructure/database/init/*.sql is written like a Docker
    # docker-entrypoint-initdb.d sequence: CREATE TABLE IF NOT EXISTS plus
    # one-way ALTER TABLE migrations (e.g. exam_status_check getting
    # progressively narrowed by 15_/17_/26_*.sql), meant to run exactly once
    # against an empty database. Postgres only actually runs those scripts
    # once, on an empty data directory -- but this fixture replays them
    # every test session against whatever state the DB is already in. On a
    # DB that already ran a prior session, the table-creation statements
    # become no-ops while the ALTERs still fire, so a session started after
    # 26_exam_ready_status.sql already ran elsewhere sees a constraint that
    # no longer allows the intermediate values earlier files (like
    # 07_demo_results_seed.sql) insert -- breaking every DB-backed test with
    # a CheckViolation. Reset to a truly empty schema first so replay always
    # matches the fresh-init assumption the SQL files are written for.
    with conn.cursor() as cur:
        cur.execute("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;")
        for filename in SCHEMA_FILES:
            sql_path = SCHEMA_DIR / filename
            cur.execute(sql_path.read_text(encoding="utf-8"))
        # Protected API deps require the current notice version. Stamp seed
        # users so ordinary integration tests are not gated; legal-notice
        # tests clear acceptance explicitly when they need the unaccepted path.
        from app.services.legal_notice import LEGAL_NOTICE_VERSION

        cur.execute(
            """
            UPDATE "user"
            SET legal_notice_accepted_at = NOW(),
                legal_notice_version = %s
            """,
            (LEGAL_NOTICE_VERSION,),
        )
    conn.commit()


@pytest.fixture(scope="session")
def db_connection():
    # 1. CI/CD Priority: Use the DATABASE_URL injected by GitHub Actions
    db_url = os.getenv("DATABASE_URL")

    # 2. Local Fallback: If no DATABASE_URL, build it from local variables
    if not db_url:
        user = os.getenv("POSTGRES_USER", "capstone_user")
        password = os.getenv("POSTGRES_PASSWORD", "test_secure_password")
        db_name = os.getenv("POSTGRES_DB", "mcq_test_db")
        db_url = f"postgresql://{user}:{password}@localhost:5432/{db_name}"

    try:
        conn = psycopg2.connect(db_url)
    except psycopg2.OperationalError as e:
        print(f"\nDEBUG: Connection failed. Error: {e}")
        pytest.skip("Database not reachable. Skipping integration tests.")

    _apply_schema(conn)

    yield conn
    conn.close()


@pytest.fixture(scope="function")
def db_cursor(db_connection):
    cursor = db_connection.cursor()
    yield cursor
    db_connection.rollback()
    cursor.close()

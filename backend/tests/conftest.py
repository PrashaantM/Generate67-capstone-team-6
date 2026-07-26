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
SCHEMA_FILES = (
    "01_schema.sql",
    "02_fk_dependencies.sql",
    "02_seed.sql",
    "03_exams_results.sql",
    "04_question_bank.sql",
    "05_offering_roster.sql",
    "06_exam_question_pools.sql",
    "07_student_variant_assignment.sql",
    "08_password_reset_token.sql",
    "09_audit_log.sql",
    "10_question_tags.sql",
    "11_password_reset_attempt_count.sql",
    "11_variant_generation_versioning.sql",
    "12_account_activation.sql",
    "12_parametric_exam_enhancements.sql",
    "13_parametric_controls.sql",
    "14_offering_question_bank.sql",
    "15_exam_status_workflow.sql",
    "18_course_member_and_anonymous_id.sql",
)


def _apply_schema(conn):
    with conn.cursor() as cur:
        for filename in SCHEMA_FILES:
            sql_path = SCHEMA_DIR / filename
            cur.execute(sql_path.read_text(encoding="utf-8"))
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

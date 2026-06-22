import os
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env")

# Unit tests import app.database at collection time; set safe defaults when .env is absent.
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql://capstone_user:test_secure_password@localhost:5432/mcq_test_db",
)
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

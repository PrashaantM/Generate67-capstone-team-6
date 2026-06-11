import os
import pytest
import psycopg2
from dotenv import load_dotenv


load_dotenv()

_SCHEMA_SQL = """
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(255) NOT NULL UNIQUE,
    first_name    VARCHAR(100) NOT NULL,
    last_name     VARCHAR(100) NOT NULL,
    password_hash TEXT        NOT NULL,
    role          VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'instructor'))
);

CREATE TABLE IF NOT EXISTS exams (
    id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title    VARCHAR(255) NOT NULL,
    owner_id UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status   VARCHAR(20) NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'finalized', 'archived'))
);

CREATE TABLE IF NOT EXISTS exam_variants (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id        UUID  NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    variant_label  VARCHAR(50)  NOT NULL,
    question_order JSONB NOT NULL DEFAULT '{}',
    answer_key     JSONB NOT NULL DEFAULT '{}',
    UNIQUE (exam_id, variant_label)
);
"""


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

    with conn.cursor() as cur:
        cur.execute(_SCHEMA_SQL)
    conn.commit()

    yield conn
    conn.close()


@pytest.fixture(scope="function")
def db_cursor(db_connection):
    cursor = db_connection.cursor()
    yield cursor
    db_connection.rollback()
    cursor.close()

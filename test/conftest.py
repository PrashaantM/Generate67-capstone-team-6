import os
import pytest
import psycopg2
from dotenv import load_dotenv

# Load local environment variables (only runs when running tests locally)
load_dotenv()

@pytest.fixture(scope="session")
def db_connection():
    # 1. Determine DB URL: Prefer GitHub CI environment if it exists,
    # otherwise construct one from local .env variables
    db_url = os.getenv("DATABASE_URL")

    if not db_url:
        user = os.getenv("POSTGRES_USER")
        password = os.getenv("POSTGRES_PASSWORD")
        db_name = os.getenv("POSTGRES_DB")
        host = "localhost"
        port = "5432"
        db_url = f"postgresql://{user}:{password}@{host}:{port}/{db_name}"

    # 2. Attempt connection
    try:
        conn = psycopg2.connect(db_url)
    except psycopg2.OperationalError:
        pytest.skip("Database is not reachable. Skipping integration tests.")

    # 3. Setup: Initialize mock schema
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS exam_variants (
            id SERIAL PRIMARY KEY,
            exam_id INT NOT NULL,
            version VARCHAR(50) NOT NULL
        );
    """)
    conn.commit()
    cursor.close()

    yield conn

    # 4. Teardown: Clean up resources
    cursor = conn.cursor()
    cursor.execute("DROP TABLE IF EXISTS exam_variants;")
    conn.commit()
    cursor.close()
    conn.close()

@pytest.fixture(scope="function")
def db_cursor(db_connection):
    cursor = db_connection.cursor()
    yield cursor
    # Rollback to keep tests isolated
    db_connection.rollback()
    cursor.close()

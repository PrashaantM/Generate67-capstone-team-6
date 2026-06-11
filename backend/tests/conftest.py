import os
import pytest
import psycopg2
from dotenv import load_dotenv


load_dotenv()

def is_inside_docker():
    return os.path.exists('/.dockerenv')

@pytest.fixture(scope="session")
def db_connection():
    # 1. CI/CD Priority: Use the DATABASE_URL if it exists in the environment
    db_url = os.getenv("DATABASE_URL")

    # 2. Local Fallback: If no DATABASE_URL, build it from local .env files
    if not db_url:
        db_host = "localhost"
        user = os.getenv("POSTGRES_USER", "capstone_user")
        password = os.getenv("POSTGRES_PASSWORD", "test_secure_password")
        db_name = os.getenv("POSTGRES_DB", "mcq_test_db")
        db_url = f"postgresql://{user}:{password}@{db_host}:5432/{db_name}"

    try:
        conn = psycopg2.connect(db_url)
    except psycopg2.OperationalError as e:
        print(f"\nDEBUG: Connection failed. Error: {e}")
        pytest.skip("Database not reachable. Skipping integration tests.")

    yield conn
    conn.close()


@pytest.fixture(scope="function")
def db_cursor(db_connection): # <--- Does it have this argument?
    cursor = db_connection.cursor()
    yield cursor
    db_connection.rollback()
    cursor.close()

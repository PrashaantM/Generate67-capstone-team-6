import os
import pytest
import psycopg2
from dotenv import load_dotenv


load_dotenv()

def is_inside_docker():
    return os.path.exists('/.dockerenv')

@pytest.fixture(scope="session")
def db_connection():
    # If inside a container (CI/CD), use the service name 'db'.
    # If on your local machine, use 'localhost'.
    db_host = "db" if is_inside_docker() else "localhost"

    user = os.getenv("POSTGRES_USER")
    password = os.getenv("POSTGRES_PASSWORD")
    db_name = os.getenv("POSTGRES_DB")
    port = "5432"

    db_url = f"postgresql://{user}:{password}@{db_host}:{port}/{db_name}"

    try:
        conn = psycopg2.connect(db_url)
    except psycopg2.OperationalError as e:
        print(f"\nDEBUG: Connection failed to {db_host}. Error: {e}")
        pytest.skip("Database not reachable.")

    yield conn
    conn.close()

@pytest.fixture(scope="function")
def db_cursor(db_connection): # <--- Does it have this argument?
    cursor = db_connection.cursor()
    yield cursor
    db_connection.rollback()
    cursor.close()

"""
question_bank.source_bank_id schema validation (Issue 16).

Run locally:
    cd backend && python3 -m pytest tests/test_question_bank_duplication_database.py -v

Run in Docker:
    docker compose exec backend pytest tests/test_question_bank_duplication_database.py -v
"""

import pytest

from .test_auth_database import INIT_DIR

DUPLICATION_SQL_PATH = INIT_DIR / "15_question_bank_duplication.sql"


@pytest.fixture
def duplication_sql():
    assert DUPLICATION_SQL_PATH.is_file(), (
        f"15_question_bank_duplication.sql must exist at {DUPLICATION_SQL_PATH}"
    )
    text = DUPLICATION_SQL_PATH.read_text(encoding="utf-8")
    assert text.strip(), "15_question_bank_duplication.sql must not be empty"
    return text


def test_source_bank_id_column_added(duplication_sql):
    assert "source_bank_id" in duplication_sql
    assert "ADD COLUMN IF NOT EXISTS source_bank_id" in duplication_sql


def test_source_bank_id_fk(duplication_sql):
    assert "REFERENCES question_bank(bank_id)" in duplication_sql
    assert "ON DELETE SET NULL" in duplication_sql


# --- Integration tests ---


def test_source_bank_id_column_exists_in_db(db_cursor):
    db_cursor.execute(
        """
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'question_bank' AND column_name = 'source_bank_id'
        """
    )
    assert db_cursor.fetchone() is not None


def test_source_bank_id_set_null_on_source_delete(db_cursor):
    db_cursor.execute(
        """
        INSERT INTO "user" (first_name, last_name, email, password_hash, role)
        VALUES ('Duplication', 'Tester', 'duplication-fk-test@example.com', 'hash', 'instructor')
        RETURNING user_id
        """
    )
    user_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code)
        VALUES (%s, 'Duplication Course', 'DUP101')
        RETURNING course_id
        """,
        (user_id,),
    )
    course_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO question_bank (course_id, created_by_user_id, bank_name)
        VALUES (%s, %s, 'Source Bank')
        RETURNING bank_id
        """,
        (course_id, user_id),
    )
    source_bank_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO question_bank (course_id, created_by_user_id, bank_name, source_bank_id)
        VALUES (%s, %s, 'Copied Bank', %s)
        RETURNING bank_id
        """,
        (course_id, user_id, source_bank_id),
    )
    copied_bank_id = db_cursor.fetchone()[0]

    db_cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (source_bank_id,))

    db_cursor.execute(
        "SELECT source_bank_id FROM question_bank WHERE bank_id = %s",
        (copied_bank_id,),
    )
    assert db_cursor.fetchone()[0] is None

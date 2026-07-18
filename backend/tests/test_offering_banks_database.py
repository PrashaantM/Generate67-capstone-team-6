"""
offering_question_bank schema validation.

Run locally:
    cd backend && python3 -m pytest tests/test_offering_banks_database.py -v

Run in Docker:
    docker compose exec backend pytest tests/test_offering_banks_database.py -v
"""

import pytest

from .test_auth_database import INIT_DIR

OFFERING_BANKS_SQL_PATH = INIT_DIR / "14_offering_question_bank.sql"


@pytest.fixture
def offering_banks_sql():
    assert OFFERING_BANKS_SQL_PATH.is_file(), (
        f"14_offering_question_bank.sql must exist at {OFFERING_BANKS_SQL_PATH}"
    )
    text = OFFERING_BANKS_SQL_PATH.read_text(encoding="utf-8")
    assert text.strip(), "14_offering_question_bank.sql must not be empty"
    return text


def test_offering_question_bank_fields(offering_banks_sql):
    for column in (
        "offering_question_bank_id",
        "offering_id",
        "bank_id",
        "assigned_at",
    ):
        assert column in offering_banks_sql


def test_offering_question_bank_fk(offering_banks_sql):
    assert "REFERENCES course_offering(offering_id)" in offering_banks_sql
    assert "REFERENCES question_bank(bank_id)" in offering_banks_sql
    assert "UNIQUE (offering_id, bank_id)" in offering_banks_sql


def test_offering_question_bank_cascade_delete(offering_banks_sql):
    assert "ON DELETE CASCADE" in offering_banks_sql


# --- Integration tests ---


def test_offering_question_bank_table_exists_in_db(db_cursor):
    db_cursor.execute(
        """
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'offering_question_bank'
        """
    )
    columns = {row[0] for row in db_cursor.fetchall()}
    for column in (
        "offering_question_bank_id",
        "offering_id",
        "bank_id",
        "assigned_at",
    ):
        assert column in columns


def test_offering_question_bank_unique_constraint_enforced(db_cursor):
    db_cursor.execute(
        """
        INSERT INTO "user" (first_name, last_name, email, password_hash, role)
        VALUES ('Constraint', 'Tester', 'offering-bank-constraint@example.com', 'hash', 'instructor')
        RETURNING user_id
        """
    )
    user_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code)
        VALUES (%s, 'Constraint Course', 'CONS101')
        RETURNING course_id
        """,
        (user_id,),
    )
    course_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO course_offering (course_id, section, term, year)
        VALUES (%s, '001', 'Fall', 2026)
        RETURNING offering_id
        """,
        (course_id,),
    )
    offering_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO question_bank (course_id, created_by_user_id, bank_name)
        VALUES (%s, %s, 'Constraint Bank')
        RETURNING bank_id
        """,
        (course_id, user_id),
    )
    bank_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        "INSERT INTO offering_question_bank (offering_id, bank_id) VALUES (%s, %s)",
        (offering_id, bank_id),
    )

    with pytest.raises(Exception):
        db_cursor.execute(
            "INSERT INTO offering_question_bank (offering_id, bank_id) VALUES (%s, %s)",
            (offering_id, bank_id),
        )

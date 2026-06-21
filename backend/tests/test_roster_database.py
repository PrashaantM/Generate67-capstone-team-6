"""
Feature 5: offering_roster schema validation (Issue #158).

UR2.8 — Instructor must be able to manage student rosters for a course offering.
FR5.1 — System must store roster entries linked to the correct course offering.

Run locally:
    cd backend && python3 -m pytest tests/test_roster_database.py -v

Run in Docker:
    docker compose down -v && docker compose up --build -d db backend
    docker compose exec backend pytest tests/test_roster_database.py -v
"""

import pytest

from .test_auth_database import INIT_DIR

ROSTER_SQL_PATH = INIT_DIR / "05_offering_roster.sql"


@pytest.fixture
def roster_sql():
    assert ROSTER_SQL_PATH.is_file(), f"05_offering_roster.sql must exist at {ROSTER_SQL_PATH}"
    text = ROSTER_SQL_PATH.read_text(encoding="utf-8")
    assert text.strip(), "05_offering_roster.sql must not be empty"
    return text


def test_offering_roster_fields(roster_sql):
    for column in (
        "offering_roster_id",
        "offering_id",
        "student_id",
        "enrolled_at",
    ):
        assert column in roster_sql


def test_offering_roster_fk(roster_sql):
    assert "REFERENCES course_offering(offering_id)" in roster_sql
    assert "REFERENCES student(student_id)" in roster_sql
    assert "UNIQUE (offering_id, student_id)" in roster_sql


def test_offering_roster_cascade_delete(roster_sql):
    assert "ON DELETE CASCADE" in roster_sql


# --- Integration tests ---


def test_offering_roster_table_exists_in_db(db_cursor):
    db_cursor.execute(
        """
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'offering_roster'
        """
    )
    columns = {row[0] for row in db_cursor.fetchall()}
    for column in (
        "offering_roster_id",
        "offering_id",
        "student_id",
        "enrolled_at",
    ):
        assert column in columns

"""
Feature 5 / Feature 13: student_variant_assignment schema validation (Issue #278).

UR2.13 — Track which student receives which variant.
FR13.5 — Support assigning variants for students where roster data exists.

Run locally:
    cd backend && python3 -m pytest tests/test_variant_assignments_database.py -v

Run in Docker:
    docker compose down -v && docker compose up --build -d db backend
    docker compose exec backend pytest tests/test_variant_assignments_database.py -v
"""

import pytest

from .test_auth_database import INIT_DIR

ASSIGNMENT_SQL_PATH = INIT_DIR / "07_student_variant_assignment.sql"


@pytest.fixture
def assignment_sql():
    assert ASSIGNMENT_SQL_PATH.is_file(), (
        f"07_student_variant_assignment.sql must exist at {ASSIGNMENT_SQL_PATH}"
    )
    text = ASSIGNMENT_SQL_PATH.read_text(encoding="utf-8")
    assert text.strip(), "07_student_variant_assignment.sql must not be empty"
    return text


def test_student_variant_assignment_fields(assignment_sql):
    for column in (
        "assignment_id",
        "exam_id",
        "student_id",
        "variant_id",
        "assigned_at",
    ):
        assert column in assignment_sql


def test_student_variant_assignment_fk(assignment_sql):
    assert "REFERENCES exam(exam_id)" in assignment_sql
    assert "REFERENCES student(student_id)" in assignment_sql
    assert "REFERENCES exam_variant(variant_id)" in assignment_sql
    assert "UNIQUE (exam_id, student_id)" in assignment_sql


def test_student_variant_assignment_cascade_delete(assignment_sql):
    assert "ON DELETE CASCADE" in assignment_sql


def test_student_variant_assignment_table_exists_in_db(db_cursor):
    db_cursor.execute(
        """
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'student_variant_assignment'
        """
    )
    columns = {row[0] for row in db_cursor.fetchall()}
    for column in (
        "assignment_id",
        "exam_id",
        "student_id",
        "variant_id",
        "assigned_at",
    ):
        assert column in columns

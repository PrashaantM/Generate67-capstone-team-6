"""
Feature 1: User / Auth database schema and seed validation tests.

Owner: Thanmay (Issue #87)

These are static file checks — they do NOT require a running database or Docker.
They validate that the SQL init scripts meet Feature 1 auth database requirements
and remain compatible with 03_exams_results.sql on dev.

Run:
    cd backend && python3 -m pytest tests/test_auth_database.py -v

Functional requirements covered:
    [F1-FR2]  password_hash column present
    [F1-FR3]  admin / instructor role constraint
    [F1-FR11] bcrypt hashes in seed, no plaintext passwords in INSERT
    [F1-FR12] deactivated user seeded with is_active = false
"""

from pathlib import Path

import pytest

# Paths relative to repo root (backend/tests/ → parents[2] = capstone-team-6-dev)
REPO_ROOT = Path(__file__).resolve().parents[2]
INIT_DIR = REPO_ROOT / "infrastructure" / "database" / "init"

SCHEMA_SQL = INIT_DIR / "01_schema.sql"
SEED_SQL = INIT_DIR / "02_seed.sql"
EXAMS_SQL = INIT_DIR / "03_exams_results.sql"


# ---------------------------------------------------------------------------
# Fixtures — load SQL file contents once per test
# ---------------------------------------------------------------------------

@pytest.fixture
def schema_sql():
    assert SCHEMA_SQL.is_file(), "01_schema.sql must exist"
    text = SCHEMA_SQL.read_text(encoding="utf-8")
    assert text.strip(), "01_schema.sql must not be empty"
    return text


@pytest.fixture
def seed_sql():
    assert SEED_SQL.is_file(), "02_seed.sql must exist"
    text = SEED_SQL.read_text(encoding="utf-8")
    assert text.strip(), "02_seed.sql must not be empty"
    return text


# ---------------------------------------------------------------------------
# 01_schema.sql — User table structure (design.md ER #1)
# ---------------------------------------------------------------------------

def test_schema_creates_user_table(schema_sql):
    """User table must use quoted name \"user\" (PostgreSQL reserved word)."""
    assert 'CREATE TABLE IF NOT EXISTS "user"' in schema_sql


def test_schema_has_required_user_columns(schema_sql):
    """All User entity fields from design.md must be present."""
    for column in (
        "user_id",
        "first_name",
        "last_name",
        "email",
        "password_hash",
        "role",
        "is_active",
        "created_by_user_id",
        "created_at",
    ):
        assert column in schema_sql


def test_schema_enforces_role_check(schema_sql):
    """Only admin and instructor roles allowed [F1-FR3]."""
    assert "CHECK (role IN ('admin', 'instructor'))" in schema_sql


def test_schema_has_placeholder_tables_for_exams_fks(schema_sql):
    """Minimal tables so 03_exams_results.sql FK refs succeed on Docker init."""
    for table in ("course", "course_offering", "question", "answer_option"):
        assert f"CREATE TABLE IF NOT EXISTS {table}" in schema_sql


# ---------------------------------------------------------------------------
# Cross-file compatibility with 03_exams_results.sql (already on dev)
# ---------------------------------------------------------------------------

def test_exams_sql_references_user_table():
    """Exams SQL must reference the same table name defined in 01_schema.sql."""
    exams_sql = EXAMS_SQL.read_text(encoding="utf-8")
    assert '"user"(user_id)' in exams_sql


# ---------------------------------------------------------------------------
# 02_seed.sql — Seed users for dev / auth testing
# ---------------------------------------------------------------------------

def test_seed_includes_required_users(seed_sql):
    """Admin, instructor, and deactivated test accounts must be seeded."""
    for email in (
        "admin@example.com",
        "instructor@example.com",
        "deactivated@example.com",
    ):
        assert email in seed_sql


def test_seed_uses_bcrypt_hashes_not_plaintext(seed_sql):
    """Passwords stored as bcrypt only [F1-FR11] — not in INSERT values."""
    assert "$2b$" in seed_sql
    insert_block = seed_sql.split("INSERT INTO", 1)[-1]
    assert "password123" not in insert_block


def test_seed_marks_deactivated_user_inactive(seed_sql):
    """Inactive account must have is_active = FALSE [F1-FR12]."""
    block = seed_sql
    idx = block.index("deactivated@example.com")
    snippet = block[idx : idx + 200]
    assert "FALSE" in snippet.upper()

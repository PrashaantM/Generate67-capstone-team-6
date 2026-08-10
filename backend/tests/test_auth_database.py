"""
Feature 1: User / Auth database schema and seed validation tests.

Owner: Thanmay (Issue #87)

Validates 01_schema.sql (user table), 02_seed.sql, and compatibility with
03_exams_results.sql. FK dependency columns are checked in 02_fk_dependencies.sql.

Run locally:
    cd backend && python3 -m pytest tests/test_auth_database.py -v

Run in Docker (requires infrastructure mount in docker-compose.yml):
    docker compose down -v && docker compose up --build -d db
    docker compose run --rm backend pytest tests/test_auth_database.py -v
"""

import os
from pathlib import Path

import pytest

_BACKEND_DIR = Path(__file__).resolve().parents[1]


def _resolve_repo_root() -> Path:
    """Find repo root from host checkout or Docker mount at /infrastructure."""
    if Path("/infrastructure/database/init/01_schema.sql").is_file():
        return Path("/")
    return _BACKEND_DIR.parent


REPO_ROOT = _resolve_repo_root()
INIT_DIR = (
    REPO_ROOT / "infrastructure" / "database" / "init"
    if (REPO_ROOT / "infrastructure").is_dir()
    else _BACKEND_DIR.parent / "infrastructure" / "database" / "init"
)

SCHEMA_SQL = INIT_DIR / "01_schema.sql"
FK_SQL = INIT_DIR / "02_fk_dependencies.sql"
SEED_SQL = INIT_DIR / "02_seed.sql"
EXAMS_SQL = INIT_DIR / "03_exams_results.sql"


@pytest.fixture
def schema_sql():
    assert SCHEMA_SQL.is_file(), f"01_schema.sql must exist at {SCHEMA_SQL}"
    text = SCHEMA_SQL.read_text(encoding="utf-8")
    assert text.strip(), "01_schema.sql must not be empty"
    return text


@pytest.fixture
def fk_sql():
    assert FK_SQL.is_file(), f"02_fk_dependencies.sql must exist at {FK_SQL}"
    text = FK_SQL.read_text(encoding="utf-8")
    assert text.strip(), "02_fk_dependencies.sql must not be empty"
    return text


@pytest.fixture
def seed_sql():
    assert SEED_SQL.is_file(), f"02_seed.sql must exist at {SEED_SQL}"
    text = SEED_SQL.read_text(encoding="utf-8")
    assert text.strip(), "02_seed.sql must not be empty"
    return text


# --- 01_schema.sql: User table (ER #1) ---

def test_schema_creates_user_table_only(schema_sql):
    assert 'CREATE TABLE IF NOT EXISTS "user"' in schema_sql
    assert "CREATE TABLE IF NOT EXISTS course" not in schema_sql


def test_schema_has_required_user_columns(schema_sql):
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
    assert "CHECK (role IN ('admin', 'instructor', 'ta'))" in schema_sql


# --- 02_fk_dependencies.sql: ERD fields for Docker init chain ---

def test_fk_dependencies_has_required_tables(fk_sql):
    for table in ("course", "course_offering", "question", "answer_option"):
        assert f"CREATE TABLE IF NOT EXISTS {table}" in fk_sql


def test_fk_dependencies_course_matches_erd(fk_sql):
    for column in (
        "course_id",
        "created_by_user_id",
        "course_name",
        "course_code",
        "course_description",
    ):
        assert column in fk_sql


def test_fk_dependencies_course_offering_matches_erd(fk_sql):
    for column in (
        "offering_id",
        "course_id",
        "start_date",
        "end_date",
        "section",
        "term",
        "year",
    ):
        assert column in fk_sql


def test_fk_dependencies_question_matches_erd(fk_sql):
    for column in (
        "question_id",
        "question_text",
        "difficulty",
        "topic",
        "learning_outcome",
        "status",
    ):
        assert column in fk_sql
    assert "CHECK (status IN ('draft', 'active', 'archived'))" in fk_sql


def test_fk_dependencies_answer_option_matches_erd(fk_sql):
    for column in (
        "answer_option_id",
        "question_id",
        "option_text",
        "default_label",
        "is_correct",
    ):
        assert column in fk_sql


# --- Cross-file: 03_exams_results.sql on dev ---

def test_exams_sql_references_user_table():
    assert EXAMS_SQL.is_file(), f"03_exams_results.sql must exist at {EXAMS_SQL}"
    exams_sql = EXAMS_SQL.read_text(encoding="utf-8")
    assert '"user"(user_id)' in exams_sql


# --- 02_seed.sql ---

def test_seed_includes_required_users(seed_sql):
    for email in (
        "admin@example.com",
        "instructor@example.com",
        "ta@example.com",
        "deactivated@example.com",
    ):
        assert email in seed_sql


def test_seed_uses_bcrypt_hashes_not_plaintext(seed_sql):
    assert "$2b$" in seed_sql
    insert_block = seed_sql.split("INSERT INTO", 1)[-1]
    assert "password123" not in insert_block


def test_seed_marks_deactivated_user_inactive(seed_sql):
    idx = seed_sql.index("deactivated@example.com")
    snippet = seed_sql[idx : idx + 200]
    assert "FALSE" in snippet.upper()

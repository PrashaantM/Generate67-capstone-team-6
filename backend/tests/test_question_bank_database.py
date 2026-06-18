import pytest

from .test_auth_database import INIT_DIR

QUESTION_BANK_SQL_PATH = INIT_DIR / "04_question_bank.sql"


@pytest.fixture
def qb_sql():
    assert QUESTION_BANK_SQL_PATH.is_file(), f"04_question_bank.sql must exist at {QUESTION_BANK_SQL_PATH}"
    text = QUESTION_BANK_SQL_PATH.read_text(encoding="utf-8")
    assert text.strip() != "", "04_question_bank.sql must not be empty"
    return text


def test_question_bank_fields(qb_sql):
    for column in (
        "bank_id",
        "course_id",
        "created_by_user_id",
        "bank_name",
        "description",
        "status",
        "archived_at",
        "created_at"
    ):
        assert column in qb_sql

def test_question_bank_fk(qb_sql):
    assert 'REFERENCES "course"(course_id)' in qb_sql
    assert 'REFERENCES "user"(user_id)' in qb_sql

def test_question_bank_question_fields(qb_sql):
    for column in (
        "question_bank_question_id",
        "bank_id",
        "question_id",
        "source_label",
        "source_exam_name",
        "source_year",
        "notes"
    ):
        assert column in qb_sql

def test_question_bank_question_fk(qb_sql):
    assert 'REFERENCES "question_bank"(bank_id)' in qb_sql
    assert 'REFERENCES "question"(question_id)' in qb_sql


# --- Integration test ---

def test_question_bank_table_exists_in_db(db_cursor):
    db_cursor.execute("""
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'question_bank'
    """)
    columns = {row[0] for row in db_cursor.fetchall()}
    for column in (
        "bank_id",
        "course_id",
        "created_by_user_id",
        "bank_name",
        "description",
        "status",
        "archived_at",
        "created_at"
    ):
        assert column in columns


def test_question_bank_question_table_exists_in_db(db_cursor):
    db_cursor.execute("""
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'question_bank_question'
    """)
    columns = {row[0] for row in db_cursor.fetchall()}
    for column in (
        "question_bank_question_id",
        "bank_id",
        "question_id",
        "source_label",
        "source_exam_name",
        "source_year",
        "notes"
    ):
        assert column in columns
        

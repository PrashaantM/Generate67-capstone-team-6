"""
Audit log schema validation (Issue #284).
"""

from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
INIT_DIR = REPO_ROOT / "infrastructure" / "database" / "init"
AUDIT_SQL_PATH = INIT_DIR / "09_audit_log.sql"


@pytest.fixture
def audit_sql():
    assert AUDIT_SQL_PATH.exists(), f"09_audit_log.sql must exist at {AUDIT_SQL_PATH}"
    text = AUDIT_SQL_PATH.read_text(encoding="utf-8")
    assert text.strip(), "09_audit_log.sql must not be empty"
    return text


def test_audit_log_fields(audit_sql):
    for field in (
        "audit_id",
        "actor_user_id",
        "actor_email",
        "action",
        "target_type",
        "target_id",
        "target_label",
        "success",
        "details",
        "created_at",
    ):
        assert field in audit_sql


def test_audit_log_table_exists_in_db(db_cursor):
    db_cursor.execute(
        """
        SELECT EXISTS (
            SELECT 1
            FROM information_schema.tables
            WHERE table_name = 'audit_log'
        )
        """
    )
    assert db_cursor.fetchone()[0] is True

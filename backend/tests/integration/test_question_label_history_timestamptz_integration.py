"""
Integration coverage for the question_label_history.changed_at conversion
from TIMESTAMP to TIMESTAMPTZ (migration 0026).

Same bug, same conversion and same risk as the exam_parameter_change_log one
covered in test_exam_parameter_history_timestamptz_integration.py: the
migration reinterprets existing naive values as UTC, and getting that wrong
shifts stored history instants permanently rather than only changing how they
are displayed.

This table is the one that actually reached users wrong. The combined
bank-history feed survives an offset-less timestamp because
QuestionBankHistoryModal.jsx normalizes it by appending Z, but the label
history panel in QuestionLabels.jsx calls `new Date(value).toLocaleString()`
straight, so an offset-less value was read as local time.
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from tests.integration.conftest import auth_headers, migration_sql

_MIGRATION_SUFFIX = "_question_label_history_timestamptz.sql"

_INSERT_ENTRY = """
    INSERT INTO question_label_history (
        question_id, label_name_snapshot, label_scope_snapshot, action
    )
    VALUES (%s, 'Chapter 1', 'global', 'added')
    RETURNING question_label_history_id
"""

_INSERT_ENTRY_AT = """
    INSERT INTO question_label_history (
        question_id, label_name_snapshot, label_scope_snapshot, action, changed_at
    )
    VALUES (%s, 'Chapter 1', 'global', 'added', %s)
    RETURNING question_label_history_id
"""


def _migration_sql():
    return migration_sql(_MIGRATION_SUFFIX)


def _changed_at(cursor, history_id):
    cursor.execute(
        "SELECT changed_at FROM question_label_history "
        "WHERE question_label_history_id = %s",
        (history_id,),
    )
    return cursor.fetchone()[0]


@pytest.fixture
def labelled_question(db_connection, instructor_user):
    """A course + bank + question owned by instructor_user.

    Yields (bank_id, question_id).
    """
    suffix = uuid.uuid4().hex[:5].upper()
    course_id = bank_id = question_id = None
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "Label History Course", f"LH{suffix}"),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id, instructor_user, "Label History Bank"),
        )
        bank_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Label history question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )
    db_connection.commit()

    try:
        yield bank_id, question_id
    finally:
        # Roll back whatever the test left open before cleaning up, so the
        # session-scoped connection is never handed to the next test inside a
        # failed transaction.
        try:
            db_connection.rollback()
            with db_connection.cursor() as cursor:
                # question_label_history cascades from question.
                cursor.execute(
                    "DELETE FROM question_bank_question WHERE bank_id = %s", (bank_id,)
                )
                cursor.execute(
                    "DELETE FROM question WHERE question_id = %s", (question_id,)
                )
                cursor.execute(
                    "DELETE FROM question_bank WHERE bank_id = %s", (bank_id,)
                )
                cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
            db_connection.commit()
        except Exception:
            db_connection.rollback()
            raise


def test_migration_keeps_existing_naive_values_at_the_same_utc_instant(
    db_connection, labelled_question
):
    _, question_id = labelled_question
    written = datetime(2026, 2, 20, 14, 5, 0)
    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "ALTER TABLE question_label_history "
                "ALTER COLUMN changed_at TYPE TIMESTAMP"
            )
            cursor.execute(_INSERT_ENTRY_AT, (question_id, written))
            history_id = cursor.fetchone()[0]
            assert _changed_at(cursor, history_id).tzinfo is None

            cursor.execute(_migration_sql())

            migrated = _changed_at(cursor, history_id)

        assert migrated.tzinfo is not None
        assert migrated == written.replace(tzinfo=timezone.utc)
    finally:
        db_connection.rollback()


def test_rerunning_the_migration_is_safe_on_a_non_utc_session(
    db_connection, labelled_question
):
    _, question_id = labelled_question
    try:
        with db_connection.cursor() as cursor:
            cursor.execute("SET LOCAL TimeZone = 'America/Vancouver'")
            cursor.execute(_INSERT_ENTRY, (question_id,))
            history_id = cursor.fetchone()[0]
            before = _changed_at(cursor, history_id)

            cursor.execute(_migration_sql())
            after = _changed_at(cursor, history_id)

            cursor.execute(
                "SELECT data_type FROM information_schema.columns "
                "WHERE table_name = 'question_label_history' "
                "AND column_name = 'changed_at'"
            )
            data_type = cursor.fetchone()[0]

        assert after == before
        assert data_type == "timestamp with time zone"
    finally:
        db_connection.rollback()


def test_new_rows_get_a_timezone_aware_changed_at(db_connection, labelled_question):
    _, question_id = labelled_question
    try:
        with db_connection.cursor() as cursor:
            cursor.execute(_INSERT_ENTRY, (question_id,))
            stored = _changed_at(cursor, cursor.fetchone()[0])

        assert stored.tzinfo is not None
        assert abs(stored - datetime.now(timezone.utc)) < timedelta(minutes=5)
    finally:
        db_connection.rollback()


def test_api_serializes_changed_at_with_an_offset(
    api_client, db_connection, labelled_question, instructor_user
):
    """QuestionLabels.jsx parses this value with a bare `new Date(...)`, so an
    offset-less string is read as local time. This is the assertion that keeps
    the panel showing the right instant."""
    bank_id, question_id = labelled_question
    with db_connection.cursor() as cursor:
        cursor.execute(_INSERT_ENTRY, (question_id,))
    db_connection.commit()

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/history",
        headers=auth_headers(instructor_user),
    )
    assert response.status_code == 200, response.text

    entries = response.json()
    assert entries, "expected the inserted history row to come back"

    raw = entries[0]["changed_at"]
    parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    assert parsed.tzinfo is not None, f"changed_at has no offset: {raw!r}"

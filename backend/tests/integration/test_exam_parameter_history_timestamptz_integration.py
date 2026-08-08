"""
Integration coverage for the exam_parameter_change_log.changed_at conversion
from TIMESTAMP to TIMESTAMPTZ.

This is a persistent schema *and* data conversion: the migration reinterprets
every existing naive value as UTC. Getting that assumption wrong would shift
stored Parameter History instants permanently rather than only changing how
they are displayed, so the conversion is exercised against a real database
here rather than a mocked one.

The migration is located by suffix rather than by its number, because the
number has already moved once (0015 collided with 0015_ta_role.sql) and
pinning it would silently skip these tests the next time it moves.
"""

from datetime import datetime, timedelta, timezone

import pytest

from app.migrations import MIGRATIONS_DIR
from tests.integration.conftest import auth_headers

_MIGRATION_SUFFIX = "_exam_parameter_change_log_timestamptz.sql"

_INSERT_CHANGE = """
    INSERT INTO exam_parameter_change_log (
        exam_id, changed_by_user_id, parameter_name, old_value, new_value
    )
    VALUES (%s, %s, 'questions_per_exam', '10', '20')
    RETURNING change_id
"""

_INSERT_CHANGE_AT = """
    INSERT INTO exam_parameter_change_log (
        exam_id, changed_by_user_id, changed_at, parameter_name, old_value, new_value
    )
    VALUES (%s, %s, %s, 'questions_per_exam', '10', '20')
    RETURNING change_id
"""


def _migration_sql():
    matches = sorted(MIGRATIONS_DIR.glob(f"*{_MIGRATION_SUFFIX}"))
    if not matches:
        pytest.skip(f"no migration matching *{_MIGRATION_SUFFIX} is mounted")
    assert len(matches) == 1, f"expected exactly one, found {[m.name for m in matches]}"
    return matches[0].read_text(encoding="utf-8")


def _changed_at(cursor, change_id):
    cursor.execute(
        "SELECT changed_at FROM exam_parameter_change_log WHERE change_id = %s",
        (change_id,),
    )
    return cursor.fetchone()[0]


@pytest.fixture
def history_exam(db_connection, instructor_user):
    """A course + offering + exam owned by instructor_user. Yields exam_id."""
    import uuid

    suffix = uuid.uuid4().hex[:5].upper()
    course_id = offering_id = exam_id = None
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "Timestamp Course", f"TZ{suffix}"),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) "
            "VALUES (%s, '001', 'Fall', 2026) RETURNING offering_id",
            (course_id,),
        )
        offering_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, status) "
            "VALUES (%s, %s, %s, 'draft') RETURNING exam_id",
            (offering_id, instructor_user, f"Timestamp Exam {suffix}"),
        )
        exam_id = cursor.fetchone()[0]
    db_connection.commit()

    try:
        yield exam_id
    finally:
        # Roll back anything the test left open first, so the cleanup
        # statements below don't run inside a poisoned transaction and leave
        # the session-scoped connection unusable for every later test.
        try:
            db_connection.rollback()
            with db_connection.cursor() as cursor:
                # exam_parameter_change_log cascades from exam.
                cursor.execute("DELETE FROM exam WHERE exam_id = %s", (exam_id,))
                cursor.execute(
                    "DELETE FROM course_offering WHERE offering_id = %s", (offering_id,)
                )
                cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
            db_connection.commit()
        except Exception:
            db_connection.rollback()
            raise


def test_migration_keeps_existing_naive_values_at_the_same_utc_instant(
    db_connection, history_exam, instructor_user
):
    """A row written before the migration, when changed_at was still a naive
    TIMESTAMP, must come back as exactly that wall-clock time read as UTC."""
    written = datetime(2026, 1, 15, 8, 30, 0)
    try:
        with db_connection.cursor() as cursor:
            # Put the column back the way it was before the migration.
            cursor.execute(
                "ALTER TABLE exam_parameter_change_log "
                "ALTER COLUMN changed_at TYPE TIMESTAMP"
            )
            cursor.execute(_INSERT_CHANGE_AT, (history_exam, instructor_user, written))
            change_id = cursor.fetchone()[0]
            assert _changed_at(cursor, change_id).tzinfo is None

            cursor.execute(_migration_sql())

            migrated = _changed_at(cursor, change_id)

        assert migrated.tzinfo is not None
        # Aware datetimes compare by instant, so this holds whatever offset
        # the connection's session timezone renders the value in.
        assert migrated == written.replace(tzinfo=timezone.utc)
    finally:
        db_connection.rollback()


def test_rerunning_the_migration_does_not_shift_stored_instants(
    db_connection, history_exam, instructor_user
):
    """The migration runs on every backend startup and reruns whenever the file
    is renamed, so applying it to an already-converted column must be a no-op."""
    try:
        with db_connection.cursor() as cursor:
            cursor.execute(_INSERT_CHANGE, (history_exam, instructor_user))
            change_id = cursor.fetchone()[0]
            before = _changed_at(cursor, change_id)

            cursor.execute(_migration_sql())
            once = _changed_at(cursor, change_id)
            cursor.execute(_migration_sql())
            twice = _changed_at(cursor, change_id)

            cursor.execute(
                "SELECT data_type FROM information_schema.columns "
                "WHERE table_name = 'exam_parameter_change_log' "
                "AND column_name = 'changed_at'"
            )
            data_type = cursor.fetchone()[0]

        assert once == before
        assert twice == before
        assert data_type == "timestamp with time zone"
    finally:
        db_connection.rollback()


def test_rerunning_the_migration_is_safe_on_a_non_utc_session(
    db_connection, history_exam, instructor_user
):
    """The rerun path must not depend on the session timezone. Applied to an
    already-converted column, an unguarded `AT TIME ZONE 'UTC'` yields a naive
    timestamp that is then read back in the session's own timezone, which
    shifts every stored instant by that offset."""
    try:
        with db_connection.cursor() as cursor:
            cursor.execute("SET LOCAL TimeZone = 'America/Vancouver'")
            cursor.execute(_INSERT_CHANGE, (history_exam, instructor_user))
            change_id = cursor.fetchone()[0]
            before = _changed_at(cursor, change_id)

            cursor.execute(_migration_sql())
            after = _changed_at(cursor, change_id)

        assert after == before
    finally:
        db_connection.rollback()


def test_new_rows_get_a_timezone_aware_changed_at(
    db_connection, history_exam, instructor_user
):
    """The column default has to produce an aware value, not a naive one."""
    try:
        with db_connection.cursor() as cursor:
            cursor.execute(_INSERT_CHANGE, (history_exam, instructor_user))
            stored = _changed_at(cursor, cursor.fetchone()[0])

        assert stored.tzinfo is not None
        assert abs(stored - datetime.now(timezone.utc)) < timedelta(minutes=5)
    finally:
        db_connection.rollback()


def test_api_serializes_changed_at_with_an_offset(
    api_client, db_connection, history_exam, instructor_user
):
    """The frontend converts changed_at to the browser's local timezone with
    `new Date(...)`, which reads an offset-less string as local time instead of
    UTC -- the original bug. The serialized value must carry an offset."""
    with db_connection.cursor() as cursor:
        cursor.execute(_INSERT_CHANGE, (history_exam, instructor_user))
    db_connection.commit()

    response = api_client.get(
        f"/api/v1/exams/{history_exam}/parameter-history",
        headers=auth_headers(instructor_user),
    )
    assert response.status_code == 200, response.text

    entries = response.json()
    assert entries, "expected the inserted change to come back"

    raw = entries[0]["changed_at"]
    parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    assert parsed.tzinfo is not None, f"changed_at has no offset: {raw!r}"
    assert parsed.utcoffset() is not None

"""
Integration test for the course archive/unarchive cascade bug: archiving a
course used to unconditionally archive every offering, and unarchiving it
unconditionally reactivated every offering -- including ones that were
already archived independently beforehand. Verifies against the real schema
that only offerings archived *by the course-level action* come back.
"""

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def course_id(db_connection, offering_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        return cursor.fetchone()[0]


def _create_offering(db_connection, course_id, *, section, status="active"):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO course_offering (course_id, section, term, year, status)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING offering_id
            """,
            (course_id, section, "Fall", 2026, status),
        )
        new_offering_id = cursor.fetchone()[0]
    db_connection.commit()
    return new_offering_id


def _offering_status(db_connection, offering_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT status FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        return cursor.fetchone()[0]


def test_unarchive_course_restores_only_cascade_archived_offerings(
    api_client, db_connection, instructor_user, course_id, offering_id
):
    headers = auth_headers(instructor_user)

    # A second, active offering alongside the one from the shared fixture.
    active_offering_id = _create_offering(db_connection, course_id, section="002")
    # A third offering that was already archived independently, before the
    # course itself is ever archived.
    pre_archived_offering_id = _create_offering(
        db_connection, course_id, section="003", status="archived"
    )

    try:
        response = api_client.patch(f"/api/v1/courses/{course_id}/archive", headers=headers)
        assert response.status_code == 200, response.text

        # Archiving the course cascades to every currently-active offering.
        assert _offering_status(db_connection, offering_id) == "archived"
        assert _offering_status(db_connection, active_offering_id) == "archived"
        assert _offering_status(db_connection, pre_archived_offering_id) == "archived"

        response = api_client.patch(f"/api/v1/courses/{course_id}/unarchive", headers=headers)
        assert response.status_code == 200, response.text

        # Only the offerings the cascade itself archived come back...
        assert _offering_status(db_connection, offering_id) == "active"
        assert _offering_status(db_connection, active_offering_id) == "active"
        # ...the one archived independently beforehand stays archived.
        assert _offering_status(db_connection, pre_archived_offering_id) == "archived"
    finally:
        # The shared offering_id fixture only tears down the single offering
        # it created itself, so the extras made here must be cleaned up
        # before that teardown tries (and fails) to delete the parent course.
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM course_offering WHERE offering_id IN (%s, %s)",
                (active_offering_id, pre_archived_offering_id),
            )
        db_connection.commit()

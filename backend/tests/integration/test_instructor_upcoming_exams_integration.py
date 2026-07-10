"""
Integration tests for GET /api/v1/instructor/exams/upcoming.

Each test creates a fresh instructor so state is isolated between runs.
Data is committed via psycopg2 and read by the asyncpg-backed API client.
"""

import datetime
import uuid

import pytest

from tests.integration.conftest import auth_headers


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def fresh_instructor(db_connection):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Fresh", "UpcomingInstructor", f"upcoming-fresh-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]
    db_connection.commit()

    yield user_id

    with db_connection.cursor() as cursor:
        cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
    db_connection.commit()


@pytest.fixture
def instructor_with_exams(db_connection):
    """
    Instructor with:
    - 1 upcoming exam (tomorrow)
    - 1 today's exam
    - 1 past exam (excluded by the endpoint)
    - 1 archived upcoming exam (excluded by the endpoint)
    """
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute("SELECT CURRENT_DATE")
        today = cursor.fetchone()[0]
        tomorrow = today + datetime.timedelta(days=1)
        next_week = today + datetime.timedelta(days=7)
        yesterday = today - datetime.timedelta(days=1)

        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Exams", "Instructor", f"upcoming-exams-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (user_id, f"Upcoming Course {suffix}", f"UP{suffix[:6].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) VALUES (%s, %s, %s, %s) RETURNING offering_id",
            (course_id, "001", "Summer", 2026),
        )
        offering_id = cursor.fetchone()[0]

        # today's exam (in-progress)
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, total_marks) VALUES (%s, %s, %s, %s, %s) RETURNING exam_id",
            (offering_id, user_id, "Today Exam", today, 50),
        )
        today_exam_id = cursor.fetchone()[0]

        # tomorrow's exam (scheduled)
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, total_marks) VALUES (%s, %s, %s, %s, %s)",
            (offering_id, user_id, "Tomorrow Exam", tomorrow, 100),
        )

        # next week exam (scheduled, used for ordering test)
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, total_marks) VALUES (%s, %s, %s, %s, %s)",
            (offering_id, user_id, "Next Week Exam", next_week, 75),
        )

        # past exam — must NOT appear in response
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, total_marks) VALUES (%s, %s, %s, %s, %s)",
            (offering_id, user_id, "Past Exam", yesterday, 100),
        )

        # archived upcoming exam — must NOT appear in response
        cursor.execute(
            """
            INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, total_marks, status)
            VALUES (%s, %s, %s, %s, %s, 'archived')
            """,
            (offering_id, user_id, "Archived Upcoming Exam", next_week, 80),
        )

    db_connection.commit()

    yield {"user_id": user_id, "today_exam_id": today_exam_id, "today": today}

    try:
        with db_connection.cursor() as cursor:
            # exam cascades from course_offering.
            cursor.execute("DELETE FROM course_offering WHERE offering_id = %s", (offering_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


def test_upcoming_empty_for_new_instructor(api_client, fresh_instructor):
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(fresh_instructor),
    )

    assert response.status_code == 200
    data = response.json()
    assert data["exams"] == []
    assert "timestamp" in data


def test_upcoming_excludes_past_exams(api_client, instructor_with_exams):
    user_id = instructor_with_exams["user_id"]
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    exams = response.json()["exams"]
    titles = [e["exam_title"] for e in exams]
    assert "Past Exam" not in titles


def test_upcoming_excludes_archived_exams(api_client, instructor_with_exams):
    user_id = instructor_with_exams["user_id"]
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    titles = [e["exam_title"] for e in response.json()["exams"]]
    assert "Archived Upcoming Exam" not in titles


def test_upcoming_exams_in_chronological_order(api_client, instructor_with_exams):
    user_id = instructor_with_exams["user_id"]
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    dates = [e["exam_date"] for e in response.json()["exams"] if e["exam_date"]]
    assert dates == sorted(dates)


def test_upcoming_today_exam_is_in_progress(api_client, instructor_with_exams):
    user_id = instructor_with_exams["user_id"]
    today_id = instructor_with_exams["today_exam_id"]
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    today_exam = next((e for e in response.json()["exams"] if e["exam_id"] == today_id), None)
    assert today_exam is not None
    assert today_exam["display_status"] == "in-progress"


def test_upcoming_future_exam_is_scheduled(api_client, instructor_with_exams):
    user_id = instructor_with_exams["user_id"]
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    future_exams = [e for e in response.json()["exams"] if e["exam_title"] in ("Tomorrow Exam", "Next Week Exam")]
    assert all(e["display_status"] == "scheduled" for e in future_exams)


def test_upcoming_isolation_between_instructors(api_client, fresh_instructor, instructor_with_exams):
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(fresh_instructor),
    )

    assert response.status_code == 200
    assert response.json()["exams"] == []


def test_upcoming_requires_auth(api_client):
    response = api_client.get("/api/v1/instructor/exams/upcoming")

    assert response.status_code == 403


def test_upcoming_date_format_is_iso(api_client, instructor_with_exams):
    user_id = instructor_with_exams["user_id"]
    response = api_client.get(
        "/api/v1/instructor/exams/upcoming",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    for exam in response.json()["exams"]:
        if exam["exam_date"]:
            # ISO format: YYYY-MM-DD
            parts = exam["exam_date"].split("-")
            assert len(parts) == 3
            assert len(parts[0]) == 4

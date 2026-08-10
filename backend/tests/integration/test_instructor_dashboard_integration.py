"""
Integration tests for GET /api/v1/instructor/dashboard.

Each test creates a brand new instructor (unique email via uuid) so that the
starting state of the data is always exactly zero so the order of the seed data doesnt matter.
Data is committed via psycopg2 and read by the asyncpg-backed API client.
"""

import datetime
import uuid

import pytest

from tests.integration.conftest import auth_headers



# Fixtures


@pytest.fixture
def fresh_instructor(db_connection):
    """Creates a new instructor with no data and returns their user_id."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Fresh", "Instructor", f"fresh-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]
    db_connection.commit()

    yield user_id

    with db_connection.cursor() as cursor:
        cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
    db_connection.commit()


@pytest.fixture
def instructor_with_data(db_connection):


    """
    Builds a standalone dataset for a completely separate instructor.
    """
    # 1. Create a distinct user first
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Data", "Instructor", f"data-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]
    
    # 2. Seed data exactly as before
    today = datetime.date.today()
    tomorrow = today + datetime.timedelta(days=2)
    yesterday = today - datetime.timedelta(days=2)
    
    
    with db_connection.cursor() as cursor:
        # two courses
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (user_id, "Dashboard Course A", "DCA001"),
        )
        course1_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (user_id, "Dashboard Course B", "DCB001"),
        )
        course2_id = cursor.fetchone()[0]

        # one question bank
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, %s) RETURNING bank_id",
            (course1_id, user_id, "Dashboard Bank"),
        )
        bank_id = cursor.fetchone()[0]

        # three questions linked to that bank
        question_ids = []
        for i in range(3):
            cursor.execute(
                "INSERT INTO question (question_text, difficulty, status) "
                "VALUES (%s, 'easy', 'active') RETURNING question_id",
                (f"Dashboard question {i + 1}",),
            )
            qid = cursor.fetchone()[0]
            question_ids.append(qid)
            cursor.execute(
                "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                (bank_id, qid),
            )

        # one course offering
        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) VALUES (%s, %s, %s, %s) RETURNING offering_id",
            (course1_id, "001", "Summer", 2026),
        )
        offering_id = cursor.fetchone()[0]

        # upcoming exam
        cursor.execute(
            """
            INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, total_marks)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (offering_id, user_id, "Upcoming Exam", tomorrow, 100),
        )

        # past exam (shouldn't count)
        cursor.execute(
            """
            INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, total_marks)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (offering_id, user_id, "Past Exam", yesterday, 100),
        )

    db_connection.commit()

    yield user_id

    try:
        with db_connection.cursor() as cursor:
            # exam cascades from course_offering; question_bank_question,
            # question_tag(_history) cascade from question.
            cursor.execute("DELETE FROM course_offering WHERE offering_id = %s", (offering_id,))
            cursor.execute("DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute(
                "DELETE FROM course WHERE course_id = ANY(%s)", ([course1_id, course2_id],)
            )
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise




# Tests


def test_dashboard_empty_state(api_client, fresh_instructor):
    """A brand-new instructor with no data should receive all-zero counts."""
    response = api_client.get(
        "/api/v1/instructor/dashboard",
        headers=auth_headers(fresh_instructor),
    )

    assert response.status_code == 200
    data = response.json()
    assert data["course_count"] == 0
    assert data["question_bank_count"] == 0
    assert data["total_question_count"] == 0
    assert data["upcoming_exam_count"] == 0
    assert "timestamp" in data


def test_dashboard_counts_are_correct(api_client, instructor_with_data):
    """
    Verifies all four aggregate counts match exactly the seeded dataset:
    2 courses, 1 bank, 3 questions, 1 upcoming exam.
    """
    user_id = instructor_with_data
    response = api_client.get(
        "/api/v1/instructor/dashboard",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    data = response.json()
    assert data["course_count"] == 2
    assert data["question_bank_count"] == 1
    assert data["total_question_count"] == 3
    assert data["upcoming_exam_count"] == 1


def test_dashboard_upcoming_exam_excludes_past(api_client, instructor_with_data):
    """
    Confirms that an exam with exam_date in the past does NOT increment
    upcoming_exam_count, while an exam dated tomorrow does.
    """
    user_id = instructor_with_data
    response = api_client.get(
        "/api/v1/instructor/dashboard",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    # dataset has 2 exams total: 1 future, 1 past → only the future one counts
    assert response.json()["upcoming_exam_count"] == 1


def test_dashboard_isolation_between_instructors(api_client, fresh_instructor, instructor_with_data):
    """
    Data belonging to instructor_with_data must not appear in fresh_instructor's dashboard.
    """
    response = api_client.get(
        "/api/v1/instructor/dashboard",
        headers=auth_headers(fresh_instructor),
    )

    assert response.status_code == 200
    data = response.json()
    assert data["course_count"] == 0
    assert data["question_bank_count"] == 0
    assert data["total_question_count"] == 0
    assert data["upcoming_exam_count"] == 0


def test_dashboard_bank_question_count_excludes_archived(
    api_client, db_connection, instructor_with_data
):
    """
    A bank's question_count should exclude archived questions, matching the
    dashboard's total_question_count behaviour.
    """
    user_id = instructor_with_data

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT bank_id FROM question_bank WHERE created_by_user_id = %s",
            (user_id,),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'archived') RETURNING question_id",
            ("Archived dashboard question",),
        )
        archived_question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, archived_question_id),
        )
    db_connection.commit()

    try:
        response = api_client.get(
            "/api/v1/instructor/dashboard",
            headers=auth_headers(user_id),
        )

        assert response.status_code == 200
        data = response.json()
        assert data["total_question_count"] == 3
        bank = next(b for b in data["question_banks"] if b["bank_id"] == bank_id)
        assert bank["question_count"] == 3
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM question WHERE question_id = %s", (archived_question_id,)
            )
        db_connection.commit()


def test_dashboard_requires_instructor_auth(api_client):
    """No token → the HTTPBearer dependency raises 403."""
    response = api_client.get("/api/v1/instructor/dashboard")

    assert response.status_code == 403


def test_dashboard_rejects_admin_role(api_client, fresh_instructor):
    """Admin role is rejected with 403 so they do not have an instructor dashboard."""
    response = api_client.get(
        "/api/v1/instructor/dashboard",
        headers=auth_headers(fresh_instructor, role="admin"),
    )

    assert response.status_code == 403

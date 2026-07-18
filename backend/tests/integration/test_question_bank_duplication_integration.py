"""
Integration tests for question bank duplication (Issue 16).

Endpoint under test:
    POST /api/v1/banks/{bank_id}/duplicate
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def source_bank_with_questions(db_connection, other_instructor):
    """
    Creates a course + bank (owned by other_instructor) with:
    - one active question (with tags, source metadata, two answer options)
    - one archived question
    """
    suffix = uuid.uuid4().hex[:8]
    question_ids = []
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (other_instructor, "Source Course", f"SRC{suffix[:5].upper()}"),
        )
        source_course_id = cursor.fetchone()[0]

        cursor.execute(
            """
            INSERT INTO question_bank (
                course_id, created_by_user_id, bank_name, description,
                difficulty, topics, learning_outcomes
            )
            VALUES (%s, %s, 'Original Bank', 'Original description', 'medium', %s, %s)
            RETURNING bank_id
            """,
            (source_course_id, other_instructor, ["algebra"], ["solve-equations"]),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            """
            INSERT INTO question (question_text, difficulty, topic, learning_outcome, status)
            VALUES ('Active question', 'easy', 'Arithmetic', 'Add numbers', 'active')
            RETURNING question_id
            """
        )
        active_question_id = cursor.fetchone()[0]
        question_ids.append(active_question_id)

        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) VALUES (%s, 'Three', 'A', FALSE)",
            (active_question_id,),
        )
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) VALUES (%s, 'Four', 'B', TRUE)",
            (active_question_id,),
        )
        cursor.execute(
            """
            INSERT INTO question_bank_question (
                bank_id, question_id, source_label, source_exam_name, source_year, notes
            )
            VALUES (%s, %s, 'Q1', '2024 Midterm', 2024, 'Reused often')
            """,
            (bank_id, active_question_id),
        )
        cursor.execute(
            "INSERT INTO question_tag (question_id, tag) VALUES (%s, 'algebra')",
            (active_question_id,),
        )

        cursor.execute(
            """
            INSERT INTO question (question_text, status)
            VALUES ('Archived question', 'archived')
            RETURNING question_id
            """
        )
        archived_question_id = cursor.fetchone()[0]
        question_ids.append(archived_question_id)

        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) VALUES (%s, 'Yes', 'A', TRUE)",
            (archived_question_id,),
        )
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) VALUES (%s, 'No', 'B', FALSE)",
            (archived_question_id,),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, archived_question_id),
        )

    db_connection.commit()

    yield source_course_id, bank_id, active_question_id, archived_question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM question_bank WHERE bank_id = %s OR source_bank_id = %s",
                (bank_id, bank_id),
            )
            cursor.execute("DELETE FROM answer_option WHERE question_id = ANY(%s)", (question_ids,))
            cursor.execute("DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (source_course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


@pytest.fixture
def requester_course(db_connection, instructor_user):
    """An active course owned by instructor_user, used as a duplicate target."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Target Course", f"TGT{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]
    db_connection.commit()

    yield course_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_bank WHERE course_id = %s", (course_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def _cleanup_bank_and_questions(db_connection, bank_id):
    """
    Deletes a duplicated bank and its copied questions.

    Wrapped in try/except/rollback so a FK ordering mistake here can't leave the
    shared session-scoped db_connection in an aborted-transaction state, which
    would silently break every other fixture's teardown for the rest of the run.
    """
    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT question_id FROM question_bank_question WHERE bank_id = %s",
                (bank_id,),
            )
            question_ids = [row[0] for row in cursor.fetchall()]
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            if question_ids:
                cursor.execute("DELETE FROM answer_option WHERE question_id = ANY(%s)", (question_ids,))
                cursor.execute("DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_duplicate_success_creates_owned_copy(
    db_connection, api_client, source_bank_with_questions, requester_course, instructor_user
):
    _, bank_id, _, _ = source_bank_with_questions

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/duplicate",
        headers=auth_headers(instructor_user),
        json={"new_name": "My Copy", "target_course_id": requester_course},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["created_by_user_id"] == instructor_user
    assert body["course_id"] == requester_course
    assert body["source_bank_id"] == bank_id
    assert body["status"] == "active"
    assert body["bank_name"] == "My Copy"
    assert body["description"] == "Original description"
    assert body["difficulty"] == "medium"

    _cleanup_bank_and_questions(db_connection, body["bank_id"])


def test_duplicate_deep_copies_questions_independently(
    db_connection, api_client, source_bank_with_questions, requester_course, instructor_user
):
    _, bank_id, active_question_id, archived_question_id = source_bank_with_questions

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/duplicate",
        headers=auth_headers(instructor_user),
        json={"new_name": "Deep Copy", "target_course_id": requester_course},
    )
    assert response.status_code == 201
    new_bank_id = response.json()["bank_id"]

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT question_id FROM question_bank_question WHERE bank_id = %s ORDER BY question_bank_question_id",
            (new_bank_id,),
        )
        new_question_ids = [row[0] for row in cursor.fetchall()]

        assert len(new_question_ids) == 2
        assert active_question_id not in new_question_ids
        assert archived_question_id not in new_question_ids

        cursor.execute(
            "SELECT question_text, status FROM question WHERE question_id = ANY(%s) ORDER BY question_id",
            (new_question_ids,),
        )
        copied = cursor.fetchall()
        assert all(status == "active" for _, status in copied)
        copied_texts = {text for text, _ in copied}
        assert copied_texts == {"Active question", "Archived question"}

        cursor.execute(
            """
            SELECT source_label, source_exam_name, source_year, notes
            FROM question_bank_question
            WHERE bank_id = %s AND question_id IN (
                SELECT question_id FROM question WHERE question_text = 'Active question'
                AND question_id = ANY(%s)
            )
            """,
            (new_bank_id, new_question_ids),
        )
        source_label, source_exam_name, source_year, notes = cursor.fetchone()
        assert (source_label, source_exam_name, source_year, notes) == (
            "Q1",
            "2024 Midterm",
            2024,
            "Reused often",
        )

        cursor.execute(
            """
            SELECT tag FROM question_tag
            WHERE question_id = (
                SELECT question_id FROM question
                WHERE question_text = 'Active question' AND question_id = ANY(%s)
            )
            """,
            (new_question_ids,),
        )
        tags = {row[0] for row in cursor.fetchall()}
        assert tags == {"algebra"}

        # Editing the copy must not affect the source question.
        cursor.execute(
            "UPDATE question SET question_text = 'Edited copy text' WHERE question_id = ANY(%s) AND question_text = 'Active question'",
            (new_question_ids,),
        )
        cursor.execute(
            "SELECT question_text FROM question WHERE question_id = %s",
            (active_question_id,),
        )
        assert cursor.fetchone()[0] == "Active question"
    db_connection.commit()

    _cleanup_bank_and_questions(db_connection, new_bank_id)


def test_duplicate_archived_source_bank_succeeds(
    db_connection, api_client, source_bank_with_questions, requester_course, instructor_user
):
    _, bank_id, _, _ = source_bank_with_questions

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE question_bank SET status = 'archived' WHERE bank_id = %s", (bank_id,))
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/duplicate",
        headers=auth_headers(instructor_user),
        json={"new_name": "From Archived", "target_course_id": requester_course},
    )
    assert response.status_code == 201
    assert response.json()["status"] == "active"

    _cleanup_bank_and_questions(db_connection, response.json()["bank_id"])


def test_duplicate_rejects_zero_question_bank(
    db_connection, api_client, requester_course, instructor_user, other_instructor
):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (other_instructor, "Empty Source Course", f"EMP{suffix[:5].upper()}"),
        )
        empty_course_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, 'Empty Bank') RETURNING bank_id",
            (empty_course_id, other_instructor),
        )
        empty_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    try:
        response = api_client.post(
            f"/api/v1/banks/{empty_bank_id}/duplicate",
            headers=auth_headers(instructor_user),
            json={"new_name": "Copy of Empty", "target_course_id": requester_course},
        )
        assert response.status_code == 409
    finally:
        try:
            with db_connection.cursor() as cursor:
                cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (empty_bank_id,))
                cursor.execute("DELETE FROM course WHERE course_id = %s", (empty_course_id,))
            db_connection.commit()
        except Exception:
            db_connection.rollback()
            raise


def test_duplicate_rejects_name_already_owned_case_insensitive(
    db_connection, api_client, source_bank_with_questions, requester_course, instructor_user
):
    _, bank_id, _, _ = source_bank_with_questions

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, 'existing bank') RETURNING bank_id",
            (requester_course, instructor_user),
        )
        existing_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    try:
        response = api_client.post(
            f"/api/v1/banks/{bank_id}/duplicate",
            headers=auth_headers(instructor_user),
            json={"new_name": "Existing Bank", "target_course_id": requester_course},
        )
        assert response.status_code == 409
    finally:
        try:
            with db_connection.cursor() as cursor:
                cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (existing_bank_id,))
            db_connection.commit()
        except Exception:
            db_connection.rollback()
            raise


def test_duplicate_rejects_target_course_not_owned(
    api_client, source_bank_with_questions, instructor_user
):
    """The source bank's own course belongs to other_instructor, not the requester."""
    source_course_id, bank_id, _, _ = source_bank_with_questions

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/duplicate",
        headers=auth_headers(instructor_user),
        json={"new_name": "Should Fail", "target_course_id": source_course_id},
    )
    assert response.status_code == 404


def test_duplicate_rejects_archived_target_course(
    db_connection, api_client, source_bank_with_questions, requester_course, instructor_user
):
    _, bank_id, _, _ = source_bank_with_questions

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE course SET status = 'archived' WHERE course_id = %s", (requester_course,))
    db_connection.commit()

    try:
        response = api_client.post(
            f"/api/v1/banks/{bank_id}/duplicate",
            headers=auth_headers(instructor_user),
            json={"new_name": "Should Fail Too", "target_course_id": requester_course},
        )
        assert response.status_code == 409
    finally:
        try:
            with db_connection.cursor() as cursor:
                cursor.execute("UPDATE course SET status = 'active' WHERE course_id = %s", (requester_course,))
            db_connection.commit()
        except Exception:
            db_connection.rollback()
            raise


def test_duplicate_rejects_unknown_source_bank(api_client, requester_course, instructor_user):
    response = api_client.post(
        "/api/v1/banks/999999999/duplicate",
        headers=auth_headers(instructor_user),
        json={"new_name": "Copy", "target_course_id": requester_course},
    )
    assert response.status_code == 404


def test_duplicate_rejects_unauthenticated(source_bank_with_questions, requester_course, api_client):
    _, bank_id, _, _ = source_bank_with_questions

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/duplicate",
        json={"new_name": "Copy", "target_course_id": requester_course},
    )
    assert response.status_code == 403


def test_duplicate_atomicity_no_partial_bank_on_failure(
    db_connection, api_client, source_bank_with_questions, requester_course, instructor_user
):
    """
    A duplicate request that fails validation (e.g. name conflict) must not leave
    a half-created bank behind.
    """
    _, bank_id, _, _ = source_bank_with_questions

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, 'Blocked Name') RETURNING bank_id",
            (requester_course, instructor_user),
        )
        blocking_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    try:
        response = api_client.post(
            f"/api/v1/banks/{bank_id}/duplicate",
            headers=auth_headers(instructor_user),
            json={"new_name": "Blocked Name", "target_course_id": requester_course},
        )
        assert response.status_code == 409

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT COUNT(*) FROM question_bank WHERE course_id = %s",
                (requester_course,),
            )
            assert cursor.fetchone()[0] == 1
    finally:
        try:
            with db_connection.cursor() as cursor:
                cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (blocking_bank_id,))
            db_connection.commit()
        except Exception:
            db_connection.rollback()
            raise

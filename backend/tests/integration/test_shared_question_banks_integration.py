"""
Integration tests for global question bank sharing (read-only for non-owners).

Endpoints under test:
    GET   /api/v1/banks/shared
    GET   /api/v1/banks/detail/{bank_id}
    GET   /api/v1/banks/{bank_id}/questions
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def owned_bank_with_question(db_connection, instructor_user):
    """Creates a course + active bank + one active question owned by instructor_user."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Shared Course", f"SHR{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id, instructor_user, "Owner Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, status) VALUES (%s, 'active') RETURNING question_id",
            ("Shared question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )
    db_connection.commit()

    yield course_id, bank_id, question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_non_owner_can_view_bank_detail_and_questions(
    api_client, owned_bank_with_question, other_instructor
):
    course_id, bank_id, question_id = owned_bank_with_question

    detail_response = api_client.get(
        f"/api/v1/banks/detail/{bank_id}",
        headers=auth_headers(other_instructor),
    )
    assert detail_response.status_code == 200
    assert detail_response.json()["is_owner"] is False

    questions_response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(other_instructor),
    )
    assert questions_response.status_code == 200
    assert len(questions_response.json()) == 1


def test_owner_sees_is_owner_true(api_client, owned_bank_with_question, instructor_user):
    _, bank_id, _ = owned_bank_with_question

    response = api_client.get(
        f"/api/v1/banks/detail/{bank_id}",
        headers=auth_headers(instructor_user),
    )
    assert response.status_code == 200
    assert response.json()["is_owner"] is True


def test_non_owner_write_endpoints_are_rejected(
    api_client, owned_bank_with_question, other_instructor
):
    course_id, bank_id, question_id = owned_bank_with_question
    headers = auth_headers(other_instructor)

    create_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "Intruder question",
            "answer_options": [
                {"option_text": "A"},
                {"option_text": "B"},
            ],
            "correct_option_indices": [0],
        },
    )
    assert create_response.status_code == 404

    update_response = api_client.patch(
        f"/api/v1/banks/{bank_id}",
        headers=headers,
        params={"course_id": course_id},
        json={"bank_name": "Hijacked Bank"},
    )
    assert update_response.status_code == 404

    delete_response = api_client.delete(
        f"/api/v1/banks/{bank_id}",
        headers=headers,
        params={"course_id": course_id},
    )
    assert delete_response.status_code == 404


def test_shared_banks_excludes_own_and_empty_banks(
    db_connection, api_client, owned_bank_with_question, other_instructor, instructor_user
):
    course_id, bank_id, question_id = owned_bank_with_question

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id, instructor_user, "Empty Bank"),
        )
        empty_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    try:
        response = api_client.get(
            "/api/v1/banks/shared",
            headers=auth_headers(other_instructor),
        )
        assert response.status_code == 200
        shared_bank_ids = {b["bank_id"] for b in response.json()}
        assert bank_id in shared_bank_ids
        assert empty_bank_id not in shared_bank_ids
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (empty_bank_id,))
        db_connection.commit()


def test_shared_banks_excludes_callers_own_bank(
    api_client, owned_bank_with_question, instructor_user
):
    _, bank_id, _ = owned_bank_with_question

    response = api_client.get(
        "/api/v1/banks/shared",
        headers=auth_headers(instructor_user),
    )
    assert response.status_code == 200
    assert bank_id not in {b["bank_id"] for b in response.json()}


def test_shared_banks_includes_archived_bank_with_questions(
    db_connection, api_client, owned_bank_with_question, other_instructor
):
    course_id, bank_id, question_id = owned_bank_with_question

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE question_bank SET status = 'archived' WHERE bank_id = %s",
            (bank_id,),
        )
    db_connection.commit()

    response = api_client.get(
        "/api/v1/banks/shared",
        headers=auth_headers(other_instructor),
    )
    assert response.status_code == 200
    shared_bank = next(b for b in response.json() if b["bank_id"] == bank_id)
    assert shared_bank["status"] == "archived"
    assert shared_bank["course_name"] == "Shared Course"


def test_non_owner_can_view_archived_bank_detail_and_questions(
    db_connection, api_client, owned_bank_with_question, other_instructor
):
    course_id, bank_id, question_id = owned_bank_with_question

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE question_bank SET status = 'archived' WHERE bank_id = %s",
            (bank_id,),
        )
    db_connection.commit()

    detail_response = api_client.get(
        f"/api/v1/banks/detail/{bank_id}",
        headers=auth_headers(other_instructor),
    )
    assert detail_response.status_code == 200
    assert detail_response.json()["is_owner"] is False

    questions_response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(other_instructor),
    )
    assert questions_response.status_code == 200
    assert len(questions_response.json()) == 1

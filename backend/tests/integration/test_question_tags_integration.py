"""
Integration tests for question tags and their history.

Endpoints under test:
    POST   /api/v1/banks/{bank_id}/questions/{question_id}/tags
    DELETE /api/v1/banks/{bank_id}/questions/{question_id}/tags/{tag}
    GET    /api/v1/banks/{bank_id}/questions/{question_id}/tags/history
    GET    /api/v1/banks/{bank_id}/questions?tag=...
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def question_in_bank(db_connection):
    """Creates an instructor, course, bank, and one active question."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Tag", "Instructor", f"tag-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (user_id, "Tag Course", f"TAG{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, user_id, "Tag Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Tagged question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )

    db_connection.commit()

    yield user_id, bank_id, question_id

    try:
        with db_connection.cursor() as cursor:
            # question_bank_question, question_tag(_history) cascade from question.
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_add_tag_returns_updated_tag_list(api_client, question_in_bank):
    user_id, bank_id, question_id = question_in_bank

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(user_id),
        json={"tag": "Algebra"},
    )

    assert response.status_code == 201
    assert response.json() == ["algebra"]


def test_adding_same_tag_twice_is_idempotent(api_client, question_in_bank):
    user_id, bank_id, question_id = question_in_bank

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(user_id),
        json={"tag": "algebra"},
    )
    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(user_id),
        json={"tag": "algebra"},
    )

    assert response.status_code == 201
    assert response.json() == ["algebra"]


def test_remove_tag_returns_updated_tag_list(api_client, question_in_bank):
    user_id, bank_id, question_id = question_in_bank

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(user_id),
        json={"tag": "algebra"},
    )

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags/algebra",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_remove_unknown_tag_returns_404(api_client, question_in_bank):
    user_id, bank_id, question_id = question_in_bank

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags/does-not-exist",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 404


def test_tag_history_records_add_and_remove_in_order(api_client, question_in_bank):
    user_id, bank_id, question_id = question_in_bank

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(user_id),
        json={"tag": "algebra"},
    )
    api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags/algebra",
        headers=auth_headers(user_id),
    )

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags/history",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    history = response.json()
    assert len(history) == 2
    # newest first
    assert history[0]["action"] == "removed"
    assert history[0]["tag"] == "algebra"
    assert history[0]["changed_by_user_id"] == user_id
    assert history[1]["action"] == "added"
    assert history[1]["tag"] == "algebra"


def test_list_questions_filters_by_tag(api_client, question_in_bank):
    user_id, bank_id, question_id = question_in_bank

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(user_id),
        json={"tag": "algebra"},
    )

    matching = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={"tag": "algebra"},
    )
    non_matching = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={"tag": "geometry"},
    )

    assert matching.status_code == 200
    assert len(matching.json()) == 1
    assert matching.json()[0]["question_id"] == question_id
    assert matching.json()[0]["tags"] == ["algebra"]

    assert non_matching.status_code == 200
    assert non_matching.json() == []

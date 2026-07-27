"""
Integration tests for question CRUD (create/update/archive) and tagging
under a bank shared via question_bank_share, gated by can_edit_bank
(UR2.27 / FR3.6-3.8).
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers

VALID_PAYLOAD = {
    "question_text": "What is 2 + 2?",
    "difficulty": "easy",
    "topic": "Arithmetic",
    "learning_outcome": "Basic addition",
    "status": "active",
    "answer_options": [
        {"option_text": "3"},
        {"option_text": "4"},
    ],
    "correct_option_indices": [1],
}


@pytest.fixture
def shared_bank_fixture(db_connection, instructor_user):
    """
    A course + bank owned by instructor_user, with one active question.

    Yields (bank_id, question_id).
    """
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Share CRUD Course", f"SCC{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, instructor_user, "Shared Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Existing question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, '3', 'A', FALSE), (%s, '4', 'B', TRUE)",
            (question_id, question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )
    db_connection.commit()

    yield bank_id, question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_bank_share WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM answer_option WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def _share(db_connection, bank_id, user_id, permission):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) VALUES (%s, %s, %s)",
            (bank_id, user_id, permission),
        )
    db_connection.commit()


@pytest.mark.parametrize("permission", ["edit", "manage"])
def test_edit_or_manage_share_can_create_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, _question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(other_instructor),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 201


@pytest.mark.parametrize("permission", ["edit", "manage"])
def test_edit_or_manage_share_can_update_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(other_instructor),
        json={"question_text": "Updated by share holder"},
    )

    assert response.status_code == 200
    assert response.json()["question_text"] == "Updated by share holder"


@pytest.mark.parametrize("permission", ["edit", "manage"])
def test_edit_or_manage_share_can_archive_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(other_instructor),
    )

    assert response.status_code == 204


@pytest.mark.parametrize("permission", ["edit", "manage"])
def test_edit_or_manage_share_can_tag_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    add_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(other_instructor),
        json={"tag": "review"},
    )
    assert add_response.status_code == 201
    assert "review" in add_response.json()

    remove_response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags/review",
        headers=auth_headers(other_instructor),
    )
    assert remove_response.status_code == 200
    assert "review" not in remove_response.json()


@pytest.mark.parametrize("permission", ["view", "copy"])
def test_view_or_copy_share_cannot_create_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, _question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(other_instructor),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 404


@pytest.mark.parametrize("permission", ["view", "copy"])
def test_view_or_copy_share_cannot_update_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(other_instructor),
        json={"question_text": "Should not be allowed"},
    )

    assert response.status_code == 404


@pytest.mark.parametrize("permission", ["view", "copy"])
def test_view_or_copy_share_cannot_archive_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(other_instructor),
    )

    assert response.status_code == 404


@pytest.mark.parametrize("permission", ["view", "copy"])
def test_view_or_copy_share_cannot_tag_question(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    bank_id, question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=auth_headers(other_instructor),
        json={"tag": "review"},
    )

    assert response.status_code == 404


@pytest.mark.parametrize("permission", ["view", "copy", "edit", "manage"])
def test_any_share_permission_can_read_tag_history(
    api_client, db_connection, shared_bank_fixture, other_instructor, permission
):
    """Reading tag history is read-only and should not require edit access."""
    bank_id, question_id = shared_bank_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_tag (question_id, tag) VALUES (%s, %s)",
            (question_id, "algebra"),
        )
        cursor.execute(
            "INSERT INTO question_tag_history (question_id, tag, action, changed_by_user_id) "
            "VALUES (%s, %s, 'added', %s)",
            (question_id, "algebra", other_instructor),
        )
    db_connection.commit()

    _share(db_connection, bank_id, other_instructor, permission)

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags/history",
        headers=auth_headers(other_instructor),
    )

    assert response.status_code == 200
    assert len(response.json()) == 1


def test_access_is_removed_immediately_after_share_revocation(
    api_client, db_connection, shared_bank_fixture, other_instructor
):
    bank_id, question_id = shared_bank_fixture
    _share(db_connection, bank_id, other_instructor, "edit")

    granted = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(other_instructor),
        json={"question_text": "While shared"},
    )
    assert granted.status_code == 200

    with db_connection.cursor() as cursor:
        cursor.execute(
            "DELETE FROM question_bank_share WHERE bank_id = %s AND user_id = %s",
            (bank_id, other_instructor),
        )
    db_connection.commit()

    revoked = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(other_instructor),
        json={"question_text": "After revocation"},
    )
    assert revoked.status_code == 404

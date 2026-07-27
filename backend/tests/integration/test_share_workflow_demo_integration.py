"""
UR2.27 integration tests mirroring the local "Share Workflow Demo" bank:
instructor1 owns a bank with multiple questions, shares it with instructor2,
and instructor2's access depends on view vs edit permission.
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers

DEMO_QUESTIONS = [
    ("Share demo Q1: What is 2 + 2?", "easy"),
    ("Share demo Q2: Which HTTP status means success?", "medium"),
    ("Share demo Q3: What does CPU stand for?", "easy"),
]

VALID_PAYLOAD = {
    "question_text": "New question from share holder",
    "difficulty": "easy",
    "topic": "Share workflow",
    "learning_outcome": "UR2.27",
    "status": "active",
    "answer_options": [
        {"option_text": "Wrong"},
        {"option_text": "Right"},
    ],
    "correct_option_indices": [1],
}


@pytest.fixture
def share_workflow_demo_fixture(db_connection, instructor_user, instructor2_user):
    """
    Bank owned by instructor1 with three questions, shared with instructor2.

    Yields dict with bank_id, course_id, question_ids, owner_id, invitee_id.
    """
    suffix = uuid.uuid4().hex[:8]
    question_ids = []

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "Share Workflow Demo Course", f"SWD{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, description, status) "
            "VALUES (%s, %s, %s, %s, 'active') RETURNING bank_id",
            (
                course_id,
                instructor_user,
                "Share Workflow Demo",
                "Integration test mirror of local demo seed",
            ),
        )
        bank_id = cursor.fetchone()[0]

        for text, difficulty in DEMO_QUESTIONS:
            cursor.execute(
                "INSERT INTO question (question_text, difficulty, status) "
                "VALUES (%s, %s, 'active') RETURNING question_id",
                (text, difficulty),
            )
            question_id = cursor.fetchone()[0]
            question_ids.append(question_id)
            cursor.execute(
                "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
                "VALUES (%s, 'A', 'A', FALSE), (%s, 'B', 'B', TRUE)",
                (question_id, question_id),
            )
            cursor.execute(
                "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                (bank_id, question_id),
            )

        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) "
            "VALUES (%s, %s, %s)",
            (bank_id, instructor2_user, "view"),
        )

    db_connection.commit()

    yield {
        "bank_id": bank_id,
        "course_id": course_id,
        "question_ids": question_ids,
        "owner_id": instructor_user,
        "invitee_id": instructor2_user,
    }

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_bank_share WHERE bank_id = %s", (bank_id,))
            for question_id in question_ids:
                cursor.execute("DELETE FROM answer_option WHERE question_id = %s", (question_id,))
                cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_instructor2_view_share_lists_demo_questions(
    api_client, share_workflow_demo_fixture, instructor2_user
):
    bank_id = share_workflow_demo_fixture["bank_id"]

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(instructor2_user),
    )

    assert response.status_code == 200
    body = response.json()
    assert len(body) == 3
    texts = {item["question_text"] for item in body}
    assert texts == {text for text, _ in DEMO_QUESTIONS}


def test_instructor2_view_share_bank_detail_is_read_only(
    api_client, share_workflow_demo_fixture, instructor2_user
):
    bank_id = share_workflow_demo_fixture["bank_id"]

    response = api_client.get(
        f"/api/v1/banks/detail/{bank_id}",
        headers=auth_headers(instructor2_user),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["bank_name"] == "Share Workflow Demo"
    assert body["question_count"] == 3
    assert body["can_edit"] is False
    assert body["can_copy"] is False
    assert body["can_manage_shares"] is False


def test_instructor2_view_share_appears_in_shared_with_me(
    api_client, share_workflow_demo_fixture, instructor2_user
):
    bank_id = share_workflow_demo_fixture["bank_id"]

    response = api_client.get(
        "/api/v1/banks/shared-with-me",
        headers=auth_headers(instructor2_user),
    )

    assert response.status_code == 200
    match = [bank for bank in response.json() if bank["bank_id"] == bank_id]
    assert len(match) == 1
    bank = match[0]
    assert bank["permission"] == "view"
    assert bank["question_count"] == 3
    assert bank["can_edit"] is False
    assert bank["can_copy"] is False


def test_instructor2_view_share_cannot_mutate_demo_questions(
    api_client, share_workflow_demo_fixture, instructor2_user
):
    bank_id = share_workflow_demo_fixture["bank_id"]
    question_id = share_workflow_demo_fixture["question_ids"][0]
    headers = auth_headers(instructor2_user)

    create = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json=VALID_PAYLOAD,
    )
    assert create.status_code == 404

    update = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=headers,
        json={"question_text": "Blocked edit"},
    )
    assert update.status_code == 404

    archive = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=headers,
    )
    assert archive.status_code == 404


def test_instructor2_gains_edit_access_after_permission_upgrade(
    api_client, db_connection, share_workflow_demo_fixture, instructor2_user
):
    bank_id = share_workflow_demo_fixture["bank_id"]
    question_id = share_workflow_demo_fixture["question_ids"][0]

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE question_bank_share SET permission = 'edit' "
            "WHERE bank_id = %s AND user_id = %s",
            (bank_id, instructor2_user),
        )
    db_connection.commit()

    detail = api_client.get(
        f"/api/v1/banks/detail/{bank_id}",
        headers=auth_headers(instructor2_user),
    )
    assert detail.status_code == 200
    assert detail.json()["can_edit"] is True
    assert detail.json()["can_copy"] is True

    create = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(instructor2_user),
        json=VALID_PAYLOAD,
    )
    assert create.status_code == 201

    update = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(instructor2_user),
        json={"question_text": "Updated by instructor2 with edit share"},
    )
    assert update.status_code == 200
    assert update.json()["question_text"] == "Updated by instructor2 with edit share"


def test_co_instructor_view_share_cannot_edit_despite_course_access(
    api_client, db_connection, instructor_user, instructor2_user
):
    """UR2.27: an explicit view share caps edit even when invitee is a co-instructor."""
    suffix = __import__("uuid").uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "Collab Share Course", f"CSC{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO course_member (course_id, user_id, role) VALUES (%s, %s, 'co_instructor')",
            (course_id, instructor2_user),
        )
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id, instructor_user, "Collab View Share Bank"),
        )
        bank_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) VALUES (%s, 'easy', 'active') "
            "RETURNING question_id",
            ("Co-instructor view-share question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'A', 'A', TRUE), (%s, 'B', 'B', FALSE)",
            (question_id, question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) VALUES (%s, %s, 'view')",
            (bank_id, instructor2_user),
        )
    db_connection.commit()

    try:
        detail = api_client.get(
            f"/api/v1/banks/detail/{bank_id}",
            headers=auth_headers(instructor2_user),
        )
        assert detail.status_code == 200
        assert detail.json()["can_edit"] is False
        assert detail.json()["can_delete_bank"] is False

        blocked = api_client.patch(
            f"/api/v1/banks/{bank_id}/questions/{question_id}",
            headers=auth_headers(instructor2_user),
            json={"question_text": "Should be blocked"},
        )
        assert blocked.status_code == 404

        archive = api_client.delete(
            f"/api/v1/banks/{bank_id}/questions/{question_id}",
            headers=auth_headers(instructor2_user),
        )
        assert archive.status_code == 404

        bank_archive = api_client.delete(
            f"/api/v1/banks/{bank_id}",
            params={"course_id": course_id},
            headers=auth_headers(instructor2_user),
        )
        assert bank_archive.status_code == 404
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_bank_share WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM answer_option WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course_member WHERE course_id = %s", (course_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()

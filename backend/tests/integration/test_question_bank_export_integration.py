"""
Integration tests for GET /api/v1/banks/{bank_id}/export.
"""
import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def bank_with_export_questions(db_connection, instructor_user):
    """
    Creates a course + bank with one MC (active) and one MC (archived)
    question, returning (course_id, bank_id, active_question_id, archived_question_id).
    """
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Export Course", f"EXP{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, instructor_user, "Export Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("What is 2+2?",),
        )
        active_question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, '3', 'A', false), (%s, '4', 'B', true)",
            (active_question_id, active_question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, active_question_id),
        )

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'archived') RETURNING question_id",
            ("Archived question",),
        )
        archived_question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'Yes', 'A', true), (%s, 'No', 'B', false)",
            (archived_question_id, archived_question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, archived_question_id),
        )
    db_connection.commit()

    yield course_id, bank_id, active_question_id, archived_question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM answer_option WHERE question_id IN (%s, %s)",
                (active_question_id, archived_question_id),
            )
            cursor.execute(
                "DELETE FROM question WHERE question_id IN (%s, %s)",
                (active_question_id, archived_question_id),
            )
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_exports_active_questions_as_aiken_by_default(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "aiken"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert "attachment" in response.headers["content-disposition"]
    text = response.text
    assert "What is 2+2?" in text
    assert "Archived question" not in text


def test_status_all_includes_archived_questions(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "aiken", "status": "all"},
    )

    assert response.status_code == 200
    assert "Archived question" in response.text


def test_respondus_csv_extension_returns_csv_content_type(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "respondus", "extension": "csv"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert response.text.startswith("MC,")


def test_rejects_non_txt_extension_for_aiken(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "aiken", "extension": "docx"},
    )

    assert response.status_code == 400


def test_returns_404_for_a_bank_owned_by_another_instructor(
    api_client, other_instructor, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(other_instructor),
        params={"format": "aiken"},
    )

    assert response.status_code == 404

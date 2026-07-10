"""
Integration tests for GET /api/v1/banks/{course_id} question counts.
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def bank_with_mixed_questions(db_connection):
    """
    Creates an instructor, a course, and a bank with 3 active and 1 archived
    question attached, returning (user_id, course_id, bank_id).
    """
    suffix = uuid.uuid4().hex[:8]
    question_ids = []
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Bank", "Instructor", f"bank-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (user_id, "Bank Count Course", f"BCC{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, user_id, "Mixed Bank"),
        )
        bank_id = cursor.fetchone()[0]

        for i in range(3):
            cursor.execute(
                "INSERT INTO question (question_text, status) VALUES (%s, 'active') RETURNING question_id",
                (f"Active question {i + 1}",),
            )
            qid = cursor.fetchone()[0]
            question_ids.append(qid)
            cursor.execute(
                "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                (bank_id, qid),
            )

        cursor.execute(
            "INSERT INTO question (question_text, status) VALUES (%s, 'archived') RETURNING question_id",
            ("Archived question",),
        )
        archived_qid = cursor.fetchone()[0]
        question_ids.append(archived_qid)
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, archived_qid),
        )

    db_connection.commit()

    yield user_id, course_id, bank_id

    try:
        with db_connection.cursor() as cursor:
            # question_bank_question, question_tag(_history) cascade from question.
            cursor.execute("DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_list_question_banks_question_count_excludes_archived(
    api_client, bank_with_mixed_questions
):
    user_id, course_id, bank_id = bank_with_mixed_questions

    response = api_client.get(
        f"/api/v1/banks/{course_id}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    banks = response.json()
    bank = next(b for b in banks if b["bank_id"] == bank_id)
    assert bank["question_count"] == 3

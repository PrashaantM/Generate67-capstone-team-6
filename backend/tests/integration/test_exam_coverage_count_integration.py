"""
FR3.1 — live exam coverage frequency on GET /banks/{bank_id}/questions.

exam_coverage_count = COUNT(DISTINCT exam_id) via exam_question for
non-archived exams where the question is not excluded (is_excluded = FALSE).
Detaching a question, excluding it, or archiving an exam must drop the count
(unlike stale question.usage_count).
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def coverage_bank(db_connection, instructor_user):
    """One bank with one active question; caller attaches exams as needed."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "Coverage Course", f"COV{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) "
            "VALUES (%s, '001', 'Fall', 2026) RETURNING offering_id",
            (course_id,),
        )
        offering_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id, instructor_user, "Coverage Bank"),
        )
        bank_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Coverage tracking question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'A', 'A', TRUE), (%s, 'B', 'B', FALSE)",
            (question_id, question_id),
        )
    db_connection.commit()

    yield {
        "course_id": course_id,
        "offering_id": offering_id,
        "bank_id": bank_id,
        "question_id": question_id,
        "user_id": instructor_user,
    }

    with db_connection.cursor() as cursor:
        cursor.execute(
            "DELETE FROM exam_question WHERE question_id = %s", (question_id,)
        )
        cursor.execute(
            "DELETE FROM exam WHERE offering_id = %s", (offering_id,)
        )
        cursor.execute("DELETE FROM answer_option WHERE question_id = %s", (question_id,))
        cursor.execute(
            "DELETE FROM question_bank_question WHERE bank_id = %s", (bank_id,)
        )
        cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
        cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
        cursor.execute("DELETE FROM course_offering WHERE offering_id = %s", (offering_id,))
        cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
    db_connection.commit()


def _create_exam(db_connection, offering_id, user_id, title, status="draft"):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO exam (
                offering_id, created_by_user_id, exam_title, exam_date,
                instructions, total_marks, status
            )
            VALUES (%s, %s, %s, '2026-10-15', 'Answer all.', 100, %s)
            RETURNING exam_id
            """,
            (offering_id, user_id, title, status),
        )
        exam_id = cursor.fetchone()[0]
    db_connection.commit()
    return exam_id


def _attach(db_connection, exam_id, question_id, number=1, is_excluded=False):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO exam_question (
                exam_id, question_id, question_number, marks, is_mandatory, is_excluded
            )
            VALUES (%s, %s, %s, 1, FALSE, %s)
            """,
            (exam_id, question_id, number, is_excluded),
        )
    db_connection.commit()


def _set_excluded(db_connection, exam_id, question_id, is_excluded):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            UPDATE exam_question
            SET is_excluded = %s
            WHERE exam_id = %s AND question_id = %s
            """,
            (is_excluded, exam_id, question_id),
        )
    db_connection.commit()


def _detach(db_connection, exam_id, question_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "DELETE FROM exam_question WHERE exam_id = %s AND question_id = %s",
            (exam_id, question_id),
        )
    db_connection.commit()


def test_coverage_zero_when_question_not_on_any_exam(api_client, coverage_bank):
    headers = auth_headers(coverage_bank["user_id"])
    response = api_client.get(
        f"/api/v1/banks/{coverage_bank['bank_id']}/questions",
        headers=headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert len(body) == 1
    assert body[0]["exam_coverage_count"] == 0


def test_coverage_increments_when_attached_to_two_exams(api_client, db_connection, coverage_bank):
    headers = auth_headers(coverage_bank["user_id"])
    qid = coverage_bank["question_id"]
    offering_id = coverage_bank["offering_id"]
    user_id = coverage_bank["user_id"]

    exam1 = _create_exam(db_connection, offering_id, user_id, "Coverage Exam 1")
    exam2 = _create_exam(db_connection, offering_id, user_id, "Coverage Exam 2")
    _attach(db_connection, exam1, qid)
    _attach(db_connection, exam2, qid)

    response = api_client.get(
        f"/api/v1/banks/{coverage_bank['bank_id']}/questions",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()[0]["exam_coverage_count"] == 2


def test_coverage_decrements_when_detached(api_client, db_connection, coverage_bank):
    headers = auth_headers(coverage_bank["user_id"])
    qid = coverage_bank["question_id"]
    offering_id = coverage_bank["offering_id"]
    user_id = coverage_bank["user_id"]

    exam1 = _create_exam(db_connection, offering_id, user_id, "Detach Exam A")
    exam2 = _create_exam(db_connection, offering_id, user_id, "Detach Exam B")
    _attach(db_connection, exam1, qid)
    _attach(db_connection, exam2, qid)
    _detach(db_connection, exam2, qid)

    response = api_client.get(
        f"/api/v1/banks/{coverage_bank['bank_id']}/questions",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()[0]["exam_coverage_count"] == 1


def test_archived_exam_does_not_count_toward_coverage(api_client, db_connection, coverage_bank):
    headers = auth_headers(coverage_bank["user_id"])
    qid = coverage_bank["question_id"]
    offering_id = coverage_bank["offering_id"]
    user_id = coverage_bank["user_id"]

    active = _create_exam(db_connection, offering_id, user_id, "Active Coverage", "draft")
    archived = _create_exam(db_connection, offering_id, user_id, "Archived Coverage", "archived")
    _attach(db_connection, active, qid)
    _attach(db_connection, archived, qid)

    response = api_client.get(
        f"/api/v1/banks/{coverage_bank['bank_id']}/questions",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()[0]["exam_coverage_count"] == 1


def test_excluded_exam_question_does_not_count_toward_coverage(
    api_client, db_connection, coverage_bank
):
    """Excluded exam_question rows stay linked but are not shown to students."""
    headers = auth_headers(coverage_bank["user_id"])
    qid = coverage_bank["question_id"]
    offering_id = coverage_bank["offering_id"]
    user_id = coverage_bank["user_id"]

    included = _create_exam(db_connection, offering_id, user_id, "Included Coverage")
    excluded = _create_exam(db_connection, offering_id, user_id, "Excluded Coverage")
    _attach(db_connection, included, qid, is_excluded=False)
    _attach(db_connection, excluded, qid, is_excluded=True)

    response = api_client.get(
        f"/api/v1/banks/{coverage_bank['bank_id']}/questions",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()[0]["exam_coverage_count"] == 1

    _set_excluded(db_connection, included, qid, True)
    response = api_client.get(
        f"/api/v1/banks/{coverage_bank['bank_id']}/questions",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()[0]["exam_coverage_count"] == 0

    _set_excluded(db_connection, included, qid, False)
    response = api_client.get(
        f"/api/v1/banks/{coverage_bank['bank_id']}/questions",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()[0]["exam_coverage_count"] == 1

"""
Integration tests for GET /banks/{bank_id}/questions/{question_id}/exam-usage.

Uses direct SQL to set up exam_question / exam_variant / variant_question /
student_question_response rows rather than the full generate-variants +
results-upload API flow, since the endpoint only cares about the aggregated
shape of that data, not how it was produced.
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers, create_exam_via_api


@pytest.fixture
def bank_and_question(db_connection, offering_id, instructor_user):
    """Creates a question bank + one active question on offering_id's course."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, instructor_user, f"Exam Usage Bank {suffix}"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            (f"Exam usage question {suffix}",),
        )
        question_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )
    db_connection.commit()

    # Cleanup rides on the offering_id fixture: it deletes question_bank by
    # course_id and any question reachable through exam_question or
    # question_bank_question.
    return bank_id, question_id


@pytest.fixture
def response_students(db_connection):
    """Tracks student rows created by tests so they can be cleaned up.

    student isn't reachable from the offering_id/course cascade (the FK runs
    the other way: student_exam_result -> student), so it needs its own
    teardown.
    """
    created_ids = []
    yield created_ids
    try:
        if created_ids:
            with db_connection.cursor() as cursor:
                cursor.execute(
                    "DELETE FROM student WHERE student_id = ANY(%s)", (created_ids,)
                )
            db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def _add_question_to_exam(
    db_connection,
    exam_id,
    question_id,
    *,
    question_number=1,
    marks=2,
    is_mandatory=True,
    is_excluded=False,
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO exam_question
                (exam_id, question_id, question_number, marks, is_mandatory, is_excluded)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING exam_question_id
            """,
            (exam_id, question_id, question_number, marks, is_mandatory, is_excluded),
        )
        exam_question_id = cursor.fetchone()[0]
    db_connection.commit()
    return exam_question_id


def _seed_variant_question(db_connection, exam_id, exam_question_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO exam_variant (exam_id, variant_label) VALUES (%s, %s) "
            "RETURNING variant_id",
            (exam_id, f"A-{uuid.uuid4().hex[:6]}"),
        )
        variant_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO variant_question (variant_id, exam_question_id, question_number) "
            "VALUES (%s, %s, %s) RETURNING variant_question_id",
            (variant_id, exam_question_id, 1),
        )
        variant_question_id = cursor.fetchone()[0]
    db_connection.commit()
    return variant_id, variant_question_id


def _record_student_response(
    db_connection,
    response_students,
    exam_id,
    instructor_user,
    variant_id,
    variant_question_id,
    is_correct,
):
    suffix = uuid.uuid4().hex[:10]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO student (student_number) VALUES (%s) RETURNING student_id",
            (f"STU{suffix}",),
        )
        student_id = cursor.fetchone()[0]
        response_students.append(student_id)

        cursor.execute(
            "INSERT INTO result_upload (exam_id, uploaded_by_user_id, file_name) "
            "VALUES (%s, %s, %s) RETURNING upload_id",
            (exam_id, instructor_user, "results.csv"),
        )
        upload_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO student_exam_result (upload_id, student_id, variant_id, total_score) "
            "VALUES (%s, %s, %s, %s) RETURNING student_exam_result_id",
            (upload_id, student_id, variant_id, 0),
        )
        result_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO student_question_response "
            "(student_exam_result_id, variant_question_id, is_correct) "
            "VALUES (%s, %s, %s)",
            (result_id, variant_question_id, is_correct),
        )
    db_connection.commit()


def test_returns_empty_list_when_question_not_used_on_any_exam(
    api_client, instructor_user, bank_and_question
):
    bank_id, question_id = bank_and_question

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=auth_headers(instructor_user),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_returns_exam_metadata_with_no_results_uploaded(
    api_client, db_connection, instructor_user, offering_id, bank_and_question
):
    bank_id, question_id = bank_and_question
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, title="Midterm Exam")
    _add_question_to_exam(
        db_connection, exam["exam_id"], question_id, marks=2.5, is_mandatory=True
    )

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=headers,
    )

    assert response.status_code == 200
    entries = response.json()
    assert len(entries) == 1
    entry = entries[0]
    assert entry["exam_id"] == exam["exam_id"]
    assert entry["exam_title"] == "Midterm Exam"
    assert entry["marks"] == 2.5
    assert entry["is_mandatory"] is True
    assert entry["response_count"] == 0
    assert entry["correct_percentage"] is None
    assert entry["term"] == "Winter"
    assert entry["year"] == 2026


def test_orders_multiple_exams_by_date_descending(
    api_client, db_connection, instructor_user, offering_id, bank_and_question
):
    bank_id, question_id = bank_and_question
    headers = auth_headers(instructor_user)

    older = create_exam_via_api(api_client, headers, offering_id, title="Quiz 1")
    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE exam SET exam_date = %s WHERE exam_id = %s",
            ("2025-09-01", older["exam_id"]),
        )
    db_connection.commit()
    _add_question_to_exam(db_connection, older["exam_id"], question_id, question_number=1)

    newer = create_exam_via_api(api_client, headers, offering_id, title="Final Exam")
    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE exam SET exam_date = %s WHERE exam_id = %s",
            ("2025-12-10", newer["exam_id"]),
        )
    db_connection.commit()
    _add_question_to_exam(db_connection, newer["exam_id"], question_id, question_number=1)

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=headers,
    )

    assert response.status_code == 200
    titles = [entry["exam_title"] for entry in response.json()]
    assert titles == ["Final Exam", "Quiz 1"]


def test_excludes_archived_exam(
    api_client, db_connection, instructor_user, offering_id, bank_and_question
):
    bank_id, question_id = bank_and_question
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, title="Archived Exam")
    _add_question_to_exam(db_connection, exam["exam_id"], question_id)

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE exam SET status = 'archived' WHERE exam_id = %s", (exam["exam_id"],)
        )
    db_connection.commit()

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json() == []


def test_excludes_question_marked_excluded_on_exam(
    api_client, db_connection, instructor_user, offering_id, bank_and_question
):
    bank_id, question_id = bank_and_question
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, title="Excluded Usage Exam")
    _add_question_to_exam(db_connection, exam["exam_id"], question_id, is_excluded=True)

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json() == []


def test_computes_correct_percentage_from_student_responses(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
    bank_and_question,
    response_students,
):
    bank_id, question_id = bank_and_question
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, title="Graded Exam")
    exam_question_id = _add_question_to_exam(db_connection, exam["exam_id"], question_id)
    variant_id, variant_question_id = _seed_variant_question(
        db_connection, exam["exam_id"], exam_question_id
    )

    # 3 correct, 1 incorrect -> 75.0%
    for is_correct in (True, True, True, False):
        _record_student_response(
            db_connection,
            response_students,
            exam["exam_id"],
            instructor_user,
            variant_id,
            variant_question_id,
            is_correct,
        )

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=headers,
    )

    assert response.status_code == 200
    entries = response.json()
    assert len(entries) == 1
    assert entries[0]["response_count"] == 4
    assert entries[0]["correct_percentage"] == 75.0


def test_returns_404_for_unknown_question(api_client, instructor_user, bank_and_question):
    bank_id, _question_id = bank_and_question

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/999999999/exam-usage",
        headers=auth_headers(instructor_user),
    )

    assert response.status_code == 404


def test_returns_404_when_not_owner(api_client, other_instructor, bank_and_question):
    bank_id, question_id = bank_and_question

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=auth_headers(other_instructor),
    )

    assert response.status_code == 404


def test_shared_view_only_instructor_does_not_see_exam_usage_from_a_course_they_cant_access(
    api_client, db_connection, instructor_user, other_instructor, offering_id, bank_and_question
):
    """A bank share is a grant on the bank/question, not on the course whose
    exams use them. other_instructor gets view access to the bank (so the
    request isn't a 404 -- they can see the question) but was never added to
    offering_id's course, so the exam's title/date/marks and student
    response/correctness data must not leak through."""
    bank_id, question_id = bank_and_question
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, title="Private Course Exam")
    _add_question_to_exam(db_connection, exam["exam_id"], question_id)

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) "
            "VALUES (%s, %s, 'view')",
            (bank_id, other_instructor),
        )
    db_connection.commit()

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage",
        headers=auth_headers(other_instructor),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_requires_authentication(api_client, bank_and_question):
    bank_id, question_id = bank_and_question

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/exam-usage"
    )

    assert response.status_code == 403

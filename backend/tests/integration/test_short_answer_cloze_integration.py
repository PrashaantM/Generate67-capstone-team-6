"""FR3.5 short-answer / cloze create + list + exam gate."""

import uuid

from tests.integration.conftest import auth_headers


def _bank(db_connection, instructor_user):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "SA Cloze Course", f"SAC{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id, instructor_user, "SA Cloze Bank"),
        )
        bank_id = cursor.fetchone()[0]
    db_connection.commit()
    return course_id, bank_id


def test_create_short_answer_stores_hidden_accepted_answers(
    api_client, db_connection, instructor_user
):
    _, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "What is the capital of France?",
            "difficulty": "easy",
            "question_type": "short_answer",
            "accepted_answers": [
                {"answer_text": "Paris"},
                {"answer_text": "paris"},
            ],
        },
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["question_type"] == "short_answer"
    assert body["exam_eligible"] is False
    assert len(body["answer_options"]) == 2
    assert all(opt["is_displayed"] is False for opt in body["answer_options"])
    assert all(opt["is_correct"] is True for opt in body["answer_options"])


def test_create_cloze_with_blank_keys(api_client, db_connection, instructor_user):
    _, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "[a] is the capital of [b].",
            "difficulty": "medium",
            "question_type": "cloze",
            "accepted_answers": [
                {"answer_text": "Paris", "blank_key": "a"},
                {"answer_text": "France", "blank_key": "b"},
            ],
        },
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["question_type"] == "cloze"
    keys = {opt["blank_key"] for opt in body["answer_options"]}
    assert keys == {"a", "b"}


def test_short_answer_not_in_exam_available_questions(
    api_client, db_connection, instructor_user
):
    course_id, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    created = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "Name H2O.",
            "difficulty": "easy",
            "question_type": "short_answer",
            "accepted_answers": [{"answer_text": "water"}],
        },
    )
    assert created.status_code == 201
    qid = created.json()["question_id"]

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) "
            "VALUES (%s, '001', 'Fall', 2026) RETURNING offering_id",
            (course_id,),
        )
        offering_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO offering_question_bank (offering_id, bank_id) VALUES (%s, %s)",
            (offering_id, bank_id),
        )
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, total_marks, status) "
            "VALUES (%s, %s, 'SA Gate Exam', 10, 'draft') RETURNING exam_id",
            (offering_id, instructor_user),
        )
        exam_id = cursor.fetchone()[0]
    db_connection.commit()

    available = api_client.get(
        f"/api/v1/exams/{exam_id}/available-questions",
        headers=headers,
    )
    assert available.status_code == 200
    ids = {row["question_id"] for row in available.json()}
    assert qid not in ids


def test_update_short_answer_replaces_accepted_answers(
    api_client, db_connection, instructor_user
):
    _, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    created = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "Capital of Japan?",
            "difficulty": "easy",
            "question_type": "short_answer",
            "accepted_answers": [{"answer_text": "Tokyo"}],
        },
    )
    assert created.status_code == 201, created.text
    qid = created.json()["question_id"]

    updated = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{qid}",
        headers=headers,
        json={
            "question_text": "Capital of Japan?",
            "accepted_answers": [
                {"answer_text": "Tokyo"},
                {"answer_text": "tokyo"},
            ],
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["question_type"] == "short_answer"
    assert body["exam_eligible"] is False
    texts = {opt["option_text"] for opt in body["answer_options"]}
    assert texts == {"Tokyo", "tokyo"}
    assert all(opt["is_displayed"] is False for opt in body["answer_options"])

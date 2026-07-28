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


def test_reject_type_change_without_replacement_answers(
    api_client, db_connection, instructor_user
):
    _, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    created = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "2+2?",
            "difficulty": "easy",
            "answer_options": [
                {"option_text": "3"},
                {"option_text": "4"},
            ],
            "correct_option_indices": [1],
        },
    )
    assert created.status_code == 201, created.text
    qid = created.json()["question_id"]

    bare_type_change = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{qid}",
        headers=headers,
        json={"question_type": "short_answer"},
    )
    assert bare_type_change.status_code == 422, bare_type_change.text

    converted = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{qid}",
        headers=headers,
        json={
            "question_type": "short_answer",
            "accepted_answers": [{"answer_text": "4"}],
        },
    )
    assert converted.status_code == 200, converted.text
    body = converted.json()
    assert body["question_type"] == "short_answer"
    assert all(opt["is_displayed"] is False for opt in body["answer_options"])
    assert {opt["option_text"] for opt in body["answer_options"]} == {"4"}


def test_reject_mixed_accepted_answers_and_mc_options(
    api_client, db_connection, instructor_user
):
    _, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    created = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "Capital?",
            "difficulty": "easy",
            "question_type": "short_answer",
            "accepted_answers": [{"answer_text": "Paris"}],
        },
    )
    assert created.status_code == 201, created.text
    qid = created.json()["question_id"]

    mixed = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{qid}",
        headers=headers,
        json={
            "accepted_answers": [{"answer_text": "Paris"}],
            "answer_options": [
                {"option_text": "Paris"},
                {"option_text": "London"},
            ],
            "correct_option_indices": [0],
        },
    )
    assert mixed.status_code == 422, mixed.text


def test_cloze_patch_without_question_type_still_enforces_blank_key_rule(
    api_client, db_connection, instructor_user
):
    """Ishaan: cloze blank-key validation must use the effective stored type."""
    _, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    created = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "[a] is capital of [b]",
            "difficulty": "medium",
            "question_type": "cloze",
            "accepted_answers": [
                {"answer_text": "Paris", "blank_key": "a"},
                {"answer_text": "France", "blank_key": "b"},
            ],
        },
    )
    assert created.status_code == 201, created.text
    qid = created.json()["question_id"]
    original_options = {
        (opt["option_text"], opt.get("blank_key"))
        for opt in created.json()["answer_options"]
    }

    # Omit question_type — previously bypassed cloze blank-key validation.
    mixed = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{qid}",
        headers=headers,
        json={
            "accepted_answers": [
                {"answer_text": "Paris", "blank_key": "a"},
                {"answer_text": "France"},
            ],
        },
    )
    assert mixed.status_code == 422, mixed.text
    assert "blank_key" in mixed.text.lower()

    listed = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
    )
    assert listed.status_code == 200, listed.text
    body = next(q for q in listed.json() if q["question_id"] == qid)
    assert {
        (opt["option_text"], opt.get("blank_key"))
        for opt in body["answer_options"]
    } == original_options


def test_duplicate_preserves_short_answer_and_cloze_fields(
    api_client, db_connection, instructor_user
):
    course_id, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    sa = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "Capital of France?",
            "difficulty": "easy",
            "question_type": "short_answer",
            "accepted_answers": [
                {"answer_text": "Paris"},
                {"answer_text": "paris"},
            ],
        },
    )
    assert sa.status_code == 201, sa.text

    cloze = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "[a] is capital of [b]",
            "difficulty": "medium",
            "question_type": "cloze",
            "accepted_answers": [
                {"answer_text": "Paris", "blank_key": "a"},
                {"answer_text": "France", "blank_key": "b"},
            ],
        },
    )
    assert cloze.status_code == 201, cloze.text

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "Dup Target", f"DUP{course_id}"),
        )
        target_course_id = cursor.fetchone()[0]
    db_connection.commit()

    duplicated = api_client.post(
        f"/api/v1/banks/{bank_id}/duplicate",
        headers=headers,
        json={"target_course_id": target_course_id},
    )
    assert duplicated.status_code == 201, duplicated.text
    new_bank_id = duplicated.json()["bank_id"]

    listed = api_client.get(
        f"/api/v1/banks/{new_bank_id}/questions",
        headers=headers,
    )
    assert listed.status_code == 200, listed.text
    by_type = {q["question_type"]: q for q in listed.json()}
    assert set(by_type) == {"short_answer", "cloze"}

    sa_copy = by_type["short_answer"]
    assert all(opt["is_displayed"] is False for opt in sa_copy["answer_options"])
    assert {opt["option_text"] for opt in sa_copy["answer_options"]} == {
        "Paris",
        "paris",
    }

    cloze_copy = by_type["cloze"]
    assert {opt["blank_key"] for opt in cloze_copy["answer_options"]} == {"a", "b"}
    assert all(opt["is_displayed"] is False for opt in cloze_copy["answer_options"])


def test_export_skips_short_answer_instead_of_emitting_mc(
    api_client, db_connection, instructor_user
):
    _, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "2+2?",
            "difficulty": "easy",
            "answer_options": [
                {"option_text": "3"},
                {"option_text": "4"},
            ],
            "correct_option_indices": [1],
        },
    )
    api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "Capital of France?",
            "difficulty": "easy",
            "question_type": "short_answer",
            "accepted_answers": [{"answer_text": "Paris"}],
        },
    )

    exported = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=headers,
        params={"format": "blackboard", "extension": "txt"},
    )
    assert exported.status_code == 200, exported.text
    body = exported.content.decode("utf-8")
    assert "2+2?" in body
    assert "Capital of France?" not in body
    assert "Paris" not in body
    # Filename uses included count (1 MC question), not total bank size.
    disposition = exported.headers.get("content-disposition", "")
    assert "_1_question_" in disposition or "_1_questions_" in disposition


def test_auto_generate_skips_short_answer_and_cloze_in_pools(
    api_client, db_connection, instructor_user
):
    """FR3.5: pool-based auto-generate must not attach fill-in types (#512/#517)."""
    import json

    course_id, bank_id = _bank(db_connection, instructor_user)
    headers = auth_headers(instructor_user)

    mc = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "2+2?",
            "difficulty": "easy",
            "answer_options": [{"option_text": "3"}, {"option_text": "4"}],
            "correct_option_indices": [1],
        },
    )
    assert mc.status_code == 201, mc.text
    mc_id = mc.json()["question_id"]

    sa = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "Capital?",
            "difficulty": "easy",
            "question_type": "short_answer",
            "accepted_answers": [{"answer_text": "Paris"}],
        },
    )
    assert sa.status_code == 201, sa.text
    sa_id = sa.json()["question_id"]

    cloze = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "[a] blank",
            "difficulty": "easy",
            "question_type": "cloze",
            "accepted_answers": [{"answer_text": "x", "blank_key": "a"}],
        },
    )
    assert cloze.status_code == 201, cloze.text
    cloze_id = cloze.json()["question_id"]

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) "
            "VALUES (%s, 'AG', 'Fall', 2026) RETURNING offering_id",
            (course_id,),
        )
        offering_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO offering_question_bank (offering_id, bank_id) VALUES (%s, %s)",
            (offering_id, bank_id),
        )
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, total_marks, status) "
            "VALUES (%s, %s, 'AutoGen FillIn Gate', 1, 'draft') RETURNING exam_id",
            (offering_id, instructor_user),
        )
        exam_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO exam_construction_config (
                exam_id, number_of_versions, questions_per_exam,
                shuffle_questions, shuffle_answers, difficulty_distribution
            )
            VALUES (%s, 1, 1, FALSE, FALSE, %s::jsonb)
            """,
            (exam_id, json.dumps({"easy": 1, "medium": 0, "hard": 0})),
        )
        cursor.execute(
            """
            INSERT INTO exam_question_pool (
                exam_id, bank_id, questions_to_draw, difficulty_distribution
            )
            VALUES (%s, %s, 1, '{}'::jsonb)
            """,
            (exam_id, bank_id),
        )
    db_connection.commit()

    generated = api_client.post(
        f"/api/v1/exams/{exam_id}/auto-generate",
        headers=headers,
        json={"randomization_seed": 7},
    )
    assert generated.status_code == 201, generated.text

    attached = api_client.get(f"/api/v1/exams/{exam_id}/questions", headers=headers)
    assert attached.status_code == 200, attached.text
    attached_ids = {row["question_id"] for row in attached.json()}
    assert mc_id in attached_ids
    assert sa_id not in attached_ids
    assert cloze_id not in attached_ids

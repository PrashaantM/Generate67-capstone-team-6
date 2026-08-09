import uuid
from decimal import Decimal

from tests.integration.conftest import auth_headers, create_exam_via_api


def test_list_exams_returns_created_exam(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "List Test Exam")

    response = api_client.get("/api/v1/exams", headers=headers)

    assert response.status_code == 200
    exam_ids = [exam["exam_id"] for exam in response.json()]
    assert created["exam_id"] in exam_ids


def test_get_exam_returns_exam_details(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "Get Test Exam")

    response = api_client.get(f"/api/v1/exams/{created['exam_id']}", headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["exam_id"] == created["exam_id"]
    assert body["exam_title"] == "Get Test Exam"
    assert body["status"] == "draft"
    assert body["created_by_user_id"] == instructor_user


def test_update_exam_persists_changes(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "Before Update")

    patch_response = api_client.patch(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
        json={
            "exam_title": "After Update",
            "total_marks": 75,
            "instructions": "Updated instructions.",
        },
    )
    assert patch_response.status_code == 200

    get_response = api_client.get(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
    )
    assert get_response.status_code == 200
    body = get_response.json()
    assert body["exam_title"] == "After Update"
    assert body["total_marks"] == 75
    assert body["instructions"] == "Updated instructions."


def test_archive_exam_sets_archived_status(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "Archive Me")

    archive_response = api_client.patch(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
        json={"status": "archived"},
    )
    assert archive_response.status_code == 200
    assert archive_response.json()["status"] == "archived"

    get_response = api_client.get(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
    )
    assert get_response.status_code == 200
    assert get_response.json()["status"] == "archived"


def test_list_exams_filters_by_archived_status(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    active = create_exam_via_api(api_client, headers, offering_id, "Active Exam")
    archived = create_exam_via_api(api_client, headers, offering_id, "Archived Exam")

    api_client.patch(
        f"/api/v1/exams/{archived['exam_id']}",
        headers=headers,
        json={"status": "archived"},
    )

    response = api_client.get("/api/v1/exams?status=archived", headers=headers)

    assert response.status_code == 200
    archived_ids = {exam["exam_id"] for exam in response.json()}
    assert archived["exam_id"] in archived_ids
    assert active["exam_id"] not in archived_ids


def test_other_instructor_cannot_view_exam(
    api_client, instructor_user, other_instructor, offering_id
):
    owner_headers = auth_headers(instructor_user)
    other_headers = auth_headers(other_instructor)
    created = create_exam_via_api(api_client, owner_headers, offering_id, "Private Exam")

    response = api_client.get(
        f"/api/v1/exams/{created['exam_id']}",
        headers=other_headers,
    )

    assert response.status_code == 404


def test_reorder_exam_questions_returns_200_against_postgres(
    api_client, db_connection, instructor_user, offering_id
):
    """
    Regression: reorder used to pass instructor_id as exam_question_ids into
    _fetch_exam_question_rows, which breaks asyncpg ANY($2::int[]) after a
    successful commit. This exercises the real Postgres argument shape.
    """
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, "Reorder Integration")

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

        suffix = uuid.uuid4().hex[:8]
        cursor.execute(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status)
            VALUES (%s, %s, %s, 'active')
            RETURNING bank_id
            """,
            (course_id, instructor_user, f"Reorder Bank {suffix}"),
        )
        bank_id = cursor.fetchone()[0]

        question_ids = []
        for label in ("A", "B"):
            cursor.execute(
                "INSERT INTO question (question_text, difficulty, status) "
                "VALUES (%s, 'easy', 'active') RETURNING question_id",
                (f"Reorder Q {label} {suffix}",),
            )
            question_id = cursor.fetchone()[0]
            question_ids.append(question_id)
            cursor.execute(
                "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                (bank_id, question_id),
            )
            cursor.execute(
                """
                INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
                VALUES (%s, %s, 'A', TRUE)
                """,
                (question_id, f"Answer {label}"),
            )

    db_connection.commit()

    attach = api_client.post(
        f"/api/v1/exams/{exam['exam_id']}/questions/bulk",
        headers=headers,
        json={
            "questions": [
                {
                    "question_id": question_ids[0],
                    "question_number": 1,
                    "marks": 2,
                },
                {
                    "question_id": question_ids[1],
                    "question_number": 2,
                    "marks": 3,
                },
            ]
        },
    )
    assert attach.status_code == 201, attach.text
    attached = attach.json()
    assert len(attached) == 2

    reorder = api_client.patch(
        f"/api/v1/exams/{exam['exam_id']}/questions/reorder",
        headers=headers,
        json={
            "questions": [
                {
                    "exam_question_id": attached[0]["exam_question_id"],
                    "question_number": 2,
                },
                {
                    "exam_question_id": attached[1]["exam_question_id"],
                    "question_number": 1,
                },
            ]
        },
    )
    assert reorder.status_code == 200, reorder.text
    body = reorder.json()
    assert [row["exam_question_id"] for row in body] == [
        attached[1]["exam_question_id"],
        attached[0]["exam_question_id"],
    ]
    assert [row["question_number"] for row in body] == [1, 2]


def test_edited_duplicate_clones_question_options_and_bank_membership(
    api_client, db_connection, instructor_user, offering_id
):
    headers = auth_headers(instructor_user)
    source_exam = create_exam_via_api(
        api_client,
        headers,
        offering_id,
        f"Edited Copy Source {uuid.uuid4().hex[:8]}",
    )

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]
        suffix = uuid.uuid4().hex[:8]
        cursor.execute(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status)
            VALUES (%s, %s, %s, 'active')
            RETURNING bank_id
            """,
            (course_id, instructor_user, f"Edited Copy Bank {suffix}"),
        )
        bank_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO question (question_text, difficulty, status)
            VALUES (%s, 'easy', 'active')
            RETURNING question_id
            """,
            (f"Original prompt {suffix}",),
        )
        source_question_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO question_bank_question (bank_id, question_id)
            VALUES (%s, %s)
            """,
            (bank_id, source_question_id),
        )
        cursor.execute(
            """
            INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
            VALUES
                (%s, 'Original correct', 'A', TRUE),
                (%s, 'Original incorrect', 'B', FALSE)
            RETURNING answer_option_id, default_label
            """,
            (source_question_id, source_question_id),
        )
        option_ids = {label: option_id for option_id, label in cursor.fetchall()}
    db_connection.commit()

    attach_response = api_client.post(
        f"/api/v1/exams/{source_exam['exam_id']}/questions/bulk",
        headers=headers,
        json={
            "questions": [
                {
                    "question_id": source_question_id,
                    "question_number": 1,
                    "marks": 2,
                }
            ]
        },
    )
    assert attach_response.status_code == 201, attach_response.text
    source_exam_question_id = attach_response.json()[0]["exam_question_id"]

    duplicate_response = api_client.post(
        f"/api/v1/exams/{source_exam['exam_id']}/duplicate",
        headers=headers,
        json={
            "edited_questions": {
                str(source_exam_question_id): {
                    "question_text": "Edited prompt",
                    "answer_options": [
                        {
                            "answer_option_id": option_ids["A"],
                            "option_text": "Edited correct",
                        },
                        {
                            "answer_option_id": option_ids["B"],
                            "option_text": "Edited incorrect",
                        },
                    ],
                }
            }
        },
    )
    assert duplicate_response.status_code == 201, duplicate_response.text
    copied_exam_id = duplicate_response.json()["exam_id"]

    copied_questions_response = api_client.get(
        f"/api/v1/exams/{copied_exam_id}/questions",
        headers=headers,
    )
    assert copied_questions_response.status_code == 200
    copied_question = copied_questions_response.json()[0]
    assert copied_question["question_id"] != source_question_id
    assert copied_question["question_text"] == "Edited prompt"
    assert copied_question["bank_id"] == bank_id

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT ao.option_text, ao.is_correct
            FROM answer_option ao
            WHERE ao.question_id = %s
            ORDER BY ao.default_label
            """,
            (copied_question["question_id"],),
        )
        assert cursor.fetchall() == [
            ("Edited correct", True),
            ("Edited incorrect", False),
        ]
        cursor.execute(
            """
            SELECT COUNT(*)
            FROM question_bank_question
            WHERE bank_id = %s AND question_id = %s
            """,
            (bank_id, copied_question["question_id"]),
        )
        assert cursor.fetchone()[0] == 1


def test_edited_duplicate_keeps_a_fill_in_the_blank_question_hand_graded(
    api_client, db_connection, instructor_user, offering_id
):
    """
    A cloned fill in the blank question must stay one.

    Its accepted answers live on is_displayed = FALSE answer_option rows, keyed
    to a blank by blank_key. A clone that drops question_type, is_displayed or
    blank_key takes the table defaults ('mc' and TRUE), which turns those
    accepted answers into displayed, lettered choices: the export then prints
    the answers on the students' copy and draws no write-in area, since both are
    keyed off the question having no displayed choices.
    """
    headers = auth_headers(instructor_user)
    source_exam = create_exam_via_api(
        api_client,
        headers,
        offering_id,
        f"Fill In Copy Source {uuid.uuid4().hex[:8]}",
    )

    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO question (
                    question_text, question_type, difficulty, status,
                    points, general_feedback_correct
                )
                VALUES (%s, 'cloze', 'easy', 'active', 4, 'Well spotted')
                RETURNING question_id
                """,
                (
                    "Tokyo is a capital of (a) , and (b) is a capital of "
                    f"France. {uuid.uuid4().hex[:8]}",
                ),
            )
            source_question_id = cursor.fetchone()[0]
            cursor.execute(
                """
                INSERT INTO answer_option (
                    question_id, option_text, default_label, is_correct,
                    is_displayed, blank_key, feedback
                )
                VALUES
                    (%s, 'Japan', 'A', TRUE, FALSE, 'a', 'Accepts Nippon too'),
                    (%s, 'Paris', 'B', TRUE, FALSE, 'b', NULL)
                """,
                (source_question_id, source_question_id),
            )
            # Bank membership in the exam's own course is what makes a question
            # eligible to attach.
            cursor.execute(
                """
                WITH created AS (
                    INSERT INTO question_bank (
                        course_id, created_by_user_id, bank_name, status
                    )
                    SELECT course_id, %s, %s, 'active'
                    FROM course_offering WHERE offering_id = %s
                    RETURNING bank_id
                )
                INSERT INTO question_bank_question (bank_id, question_id)
                SELECT bank_id, %s FROM created
                """,
                (
                    instructor_user,
                    f"Fill In Copy Bank {uuid.uuid4().hex[:8]}",
                    offering_id,
                    source_question_id,
                ),
            )
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise

    attach_response = api_client.post(
        f"/api/v1/exams/{source_exam['exam_id']}/questions/bulk",
        headers=headers,
        json={
            "questions": [
                {
                    "question_id": source_question_id,
                    "question_number": 1,
                    "marks": 2,
                }
            ]
        },
    )
    assert attach_response.status_code == 201, attach_response.text
    source_exam_question_id = attach_response.json()[0]["exam_question_id"]

    # Editing only the prompt is the realistic edit for a hand-graded question:
    # it has no displayed choices for the caller to send back.
    duplicate_response = api_client.post(
        f"/api/v1/exams/{source_exam['exam_id']}/duplicate",
        headers=headers,
        json={
            "edited_questions": {
                str(source_exam_question_id): {
                    "question_text": "Tokyo is a capital of (a) , and (b) is a capital of Spain.",
                }
            }
        },
    )
    assert duplicate_response.status_code == 201, duplicate_response.text

    copied_questions_response = api_client.get(
        f"/api/v1/exams/{duplicate_response.json()['exam_id']}/questions",
        headers=headers,
    )
    assert copied_questions_response.status_code == 200
    copied_question_id = copied_questions_response.json()[0]["question_id"]
    assert copied_question_id != source_question_id

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT question_type, points, general_feedback_correct
            FROM question WHERE question_id = %s
            """,
            (copied_question_id,),
        )
        assert cursor.fetchone() == ("cloze", Decimal("4.00"), "Well spotted")

        cursor.execute(
            """
            SELECT option_text, is_displayed, blank_key, feedback
            FROM answer_option
            WHERE question_id = %s
            ORDER BY default_label
            """,
            (copied_question_id,),
        )
        assert cursor.fetchall() == [
            ("Japan", False, "a", "Accepts Nippon too"),
            ("Paris", False, "b", None),
        ]

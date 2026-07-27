"""Real PostgreSQL integration coverage for Issue #328 result import."""

import uuid

from tests.integration.conftest import auth_headers
from tests.integration.test_variant_generation import _advance_exam_to_completed


def _create_result_exam(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    suffix = uuid.uuid4().hex[:8]
    headers = auth_headers(instructor_user)

    response = api_client.post(
        "/api/v1/exams",
        headers=headers,
        json={
            "offering_id": offering_id,
            "exam_title": f"Result Import Integration {suffix}",
            "exam_date": "2026-10-15",
            "instructions": "Answer all questions.",
            "total_marks": 2,
        },
    )
    assert response.status_code == 201, response.text
    exam_id = response.json()["exam_id"]

    question_ids = []

    with db_connection.cursor() as cursor:
        for number in range(1, 3):
            cursor.execute(
                """
                INSERT INTO question (
                    question_text,
                    difficulty,
                    status
                )
                VALUES (%s, %s, %s)
                RETURNING question_id
                """,
                (
                    f"Result integration question {suffix}-{number}",
                    "easy",
                    "active",
                ),
            )
            question_id = cursor.fetchone()[0]
            question_ids.append(question_id)

            for label in ("A", "B", "C", "D"):
                cursor.execute(
                    """
                    INSERT INTO answer_option (
                        question_id,
                        option_text,
                        default_label,
                        is_correct
                    )
                    VALUES (%s, %s, %s, %s)
                    """,
                    (
                        question_id,
                        f"Question {number} option {label}",
                        label,
                        label == "A",
                    ),
                )

            cursor.execute(
                """
                INSERT INTO exam_question (
                    exam_id,
                    question_id,
                    question_number,
                    marks,
                    is_mandatory
                )
                VALUES (%s, %s, %s, %s, %s)
                """,
                (
                    exam_id,
                    question_id,
                    number,
                    1,
                    True,
                ),
            )

    db_connection.commit()

    finalize_response = api_client.patch(
        f"/api/v1/exams/{exam_id}",
        headers=headers,
        json={"status": "finalized"},
    )
    assert finalize_response.status_code == 200, finalize_response.text

    variant_response = api_client.post(
        f"/api/v1/exams/{exam_id}/generate-variants",
        headers=headers,
        json={
            "count": 2,
            "strategy": "answers",
        },
    )
    assert variant_response.status_code == 201, variant_response.text

    _advance_exam_to_completed(api_client, headers, exam_id)

    return headers, exam_id, question_ids


def _create_roster_students(
    db_connection,
    offering_id,
):
    suffix = uuid.uuid4().hex[:8]

    students = [
        {
            "student_number": f"V2{suffix}",
            "first_name": "Variant",
            "last_name": "Two",
            "email": f"variant-two-{suffix}@example.com",
        },
        {
            "student_number": f"BL{suffix}",
            "first_name": "Blank",
            "last_name": "Answer",
            "email": f"blank-answer-{suffix}@example.com",
        },
    ]

    with db_connection.cursor() as cursor:
        for student in students:
            cursor.execute(
                """
                INSERT INTO student (
                    student_number,
                    first_name,
                    last_name,
                    email
                )
                VALUES (%s, %s, %s, %s)
                RETURNING student_id
                """,
                (
                    student["student_number"],
                    student["first_name"],
                    student["last_name"],
                    student["email"],
                ),
            )
            student["student_id"] = cursor.fetchone()[0]

            cursor.execute(
                """
                INSERT INTO offering_roster (
                    offering_id,
                    student_id
                )
                VALUES (%s, %s)
                """,
                (
                    offering_id,
                    student["student_id"],
                ),
            )

    db_connection.commit()
    return students


def _correct_printed_labels(
    db_connection,
    exam_id,
    variant_label,
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT
                vq.question_number,
                vao.option_label
            FROM exam_variant ev
            JOIN variant_question vq
              ON vq.variant_id = ev.variant_id
            JOIN variant_answer_option vao
              ON vao.variant_question_id = vq.variant_question_id
            JOIN answer_option ao
              ON ao.answer_option_id = vao.answer_option_id
            WHERE ev.exam_id = %s
              AND ev.variant_label = %s
              AND ao.is_correct = TRUE
            ORDER BY vq.question_number
            """,
            (
                exam_id,
                variant_label,
            ),
        )
        rows = cursor.fetchall()

    assert len(rows) == 2
    assert [row[0] for row in rows] == [1, 2]
    return [row[1] for row in rows]


def test_result_import_grades_shuffled_variant_and_persists_blank_answer(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    headers, exam_id, _ = _create_result_exam(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
    )
    students = _create_roster_students(
        db_connection,
        offering_id,
    )

    try:
        variant_one_labels = _correct_printed_labels(
            db_connection,
            exam_id,
            "1",
        )
        variant_two_labels = _correct_printed_labels(
            db_connection,
            exam_id,
            "2",
        )

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            f"{students[0]['student_number']},"
            f"{students[0]['first_name']},"
            f"{students[0]['last_name']},"
            f"{students[0]['email']},"
            f"2,{variant_two_labels[0]},{variant_two_labels[1]}\n"
            f"{students[1]['student_number']},"
            f"{students[1]['first_name']},"
            f"{students[1]['last_name']},"
            f"{students[1]['email']},"
            f"1,,{variant_one_labels[1]}\n"
        )

        response = api_client.post(
            f"/api/v1/results/exams/{exam_id}/upload",
            headers=headers,
            files={
                "file": (
                    "integration-results.csv",
                    csv_data,
                    "text/csv",
                )
            },
        )

        assert response.status_code == 200, response.text
        body = response.json()

        assert body["exam_id"] == exam_id
        assert body["status"] == "processed"
        assert body["students_imported"] == 2
        assert body["responses_imported"] == 4

        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    s.student_number,
                    ev.variant_label,
                    ser.total_score,
                    ser.percentage
                FROM student_exam_result ser
                JOIN student s
                  ON s.student_id = ser.student_id
                JOIN result_upload ru
                  ON ru.upload_id = ser.upload_id
                JOIN exam_variant ev
                  ON ev.variant_id = ser.variant_id
                WHERE ru.exam_id = %s
                  AND s.student_id = ANY(%s)
                ORDER BY s.student_number
                """,
                (
                    exam_id,
                    [
                        students[0]["student_id"],
                        students[1]["student_id"],
                    ],
                ),
            )
            result_rows = {
                row[0]: row[1:]
                for row in cursor.fetchall()
            }

            assert result_rows[students[0]["student_number"]] == (
                "2",
                2,
                100,
            )
            assert result_rows[students[1]["student_number"]] == (
                "1",
                1,
                50,
            )

            cursor.execute(
                """
                SELECT
                    vq.question_number,
                    COUNT(srso.variant_answer_option_id) AS selected_option_count,
                    sqr.is_correct,
                    sqr.marks_awarded
                FROM student_question_response sqr
                JOIN student_exam_result ser
                ON ser.student_exam_result_id =
                    sqr.student_exam_result_id
                JOIN variant_question vq
                ON vq.variant_question_id =
                    sqr.variant_question_id
                LEFT JOIN student_response_selected_option srso
                ON srso.student_question_response_id =
                    sqr.student_question_response_id
                WHERE ser.student_id = %s
                GROUP BY
                    sqr.student_question_response_id,
                    vq.question_number,
                    sqr.is_correct,
                    sqr.marks_awarded
                ORDER BY vq.question_number
                """,
                (students[1]["student_id"],),
            )
            blank_student_responses = cursor.fetchall()

            assert blank_student_responses[0][0] == 1
            assert blank_student_responses[0][1] == 0
            assert blank_student_responses[0][2] is False
            assert blank_student_responses[0][3] == 0

            assert blank_student_responses[1][0] == 2
            assert blank_student_responses[1][1] == 1
            assert blank_student_responses[1][2] is True
            assert blank_student_responses[1][3] == 1

        summary_response = api_client.get(
            f"/api/v1/analysis/exams/{exam_id}/summary",
            headers=headers,
        )

        assert summary_response.status_code == 200, summary_response.text
        summary = summary_response.json()

        assert summary["student_count"] == 2
        assert summary["average_percentage"] == 75.0

        variants = {
            row["variant_label"]: row
            for row in summary["variants"]
        }
        assert variants["1"]["average_percentage"] == 50.0
        assert variants["2"]["average_percentage"] == 100.0

        duplicate_csv = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            f"{students[0]['student_number']},"
            f"{students[0]['first_name']},"
            f"{students[0]['last_name']},"
            f"{students[0]['email']},"
            f"2,{variant_two_labels[0]},{variant_two_labels[1]}\n"
        )

        duplicate_response = api_client.post(
            f"/api/v1/results/exams/{exam_id}/upload",
            headers=headers,
            files={
                "file": (
                    "duplicate-results.csv",
                    duplicate_csv,
                    "text/csv",
                )
            },
        )

        assert duplicate_response.status_code == 409
        detail = duplicate_response.json()["detail"]
        detail_text = detail["message"] if isinstance(detail, dict) else detail
        assert detail_text == (
            f"Row 2: Student "
            f"{students[0]['student_number']} already has "
            "a result for this exam."
        )

        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT status, COUNT(*)
                FROM result_upload
                WHERE exam_id = %s
                GROUP BY status
                """,
                (exam_id,),
            )
            upload_counts = dict(cursor.fetchall())
            assert upload_counts == {
                "failed": 1,
                "processed": 1,
            }

            cursor.execute(
                """
                SELECT COUNT(*)
                FROM student_exam_result ser
                JOIN result_upload ru
                  ON ru.upload_id = ser.upload_id
                WHERE ru.exam_id = %s
                """,
                (exam_id,),
            )
            assert cursor.fetchone()[0] == 2

    finally:
        db_connection.rollback()

        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                DELETE FROM student
                WHERE student_id = ANY(%s)
                """,
                (
                    [
                        students[0]["student_id"],
                        students[1]["student_id"],
                    ],
                ),
            )

        db_connection.commit()

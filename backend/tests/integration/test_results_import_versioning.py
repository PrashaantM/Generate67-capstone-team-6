"""Integration tests for version-aware result import."""

from tests.integration.conftest import auth_headers, create_exam_via_api
from tests.integration.test_variant_generation import (
    _advance_exam_to_completed,
    _attach_questions_to_exam,
    _create_question_with_options,
    _finalize_exam,
)


def _seed_single_question_exam(api_client, db_connection, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(
        api_client,
        headers,
        offering_id,
        "Results Import Versioning Exam",
    )
    question_id = _create_question_with_options(
        db_connection,
        "Import versioning question",
        ["A", "B", "C", "D"],
    )
    _attach_questions_to_exam(db_connection, exam["exam_id"], [question_id])

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE exam SET total_marks = %s WHERE exam_id = %s",
            (1, exam["exam_id"]),
        )
    db_connection.commit()

    _finalize_exam(api_client, headers, exam["exam_id"])
    return headers, exam["exam_id"]


def _generate_variants(api_client, headers, exam_id, *, count=1):
    response = api_client.post(
        f"/api/v1/exams/{exam_id}/generate-variants",
        headers=headers,
        json={"count": count, "strategy": "answers"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _fetch_generation_ids(db_connection, exam_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT generation_id
            FROM variant_generation_session
            WHERE exam_id = %s
            ORDER BY generated_at ASC, generation_id ASC
            """,
            (exam_id,),
        )
        return [row[0] for row in cursor.fetchall()]


def _fetch_generation_variants(db_connection, exam_id, generation_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT variant_id, variant_label
            FROM exam_variant
            WHERE exam_id = %s
              AND generation_id = %s
            ORDER BY variant_label
            """,
            (exam_id, generation_id),
        )
        return cursor.fetchall()


def _correct_option_label(db_connection, variant_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT vao.option_label
            FROM variant_answer_option vao
            JOIN answer_option ao ON ao.answer_option_id = vao.answer_option_id
            JOIN variant_question vq ON vq.variant_question_id = vao.variant_question_id
            WHERE vq.variant_id = %s
              AND ao.is_correct = TRUE
            """,
            (variant_id,),
        )
        row = cursor.fetchone()
    assert row is not None
    return row[0]


def _upload_results(api_client, headers, exam_id, csv_data):
    return api_client.post(
        f"/api/v1/results/exams/{exam_id}/upload",
        headers=headers,
        files={"file": ("results.csv", csv_data, "text/csv")},
    )


def _upsert_and_enroll_student(
    db_connection,
    offering_id,
    student_number,
    first_name,
    last_name,
    email,
):
    """Create or update a student and enroll them in the exam offering."""
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO student (
                student_number,
                first_name,
                last_name,
                email
            )
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (student_number) DO UPDATE
            SET first_name = EXCLUDED.first_name,
                last_name = EXCLUDED.last_name,
                email = EXCLUDED.email
            RETURNING student_id
            """,
            (
                student_number,
                first_name,
                last_name,
                email,
            ),
        )
        student_id = cursor.fetchone()[0]

        cursor.execute(
            """
            INSERT INTO offering_roster (offering_id, student_id)
            VALUES (%s, %s)
            ON CONFLICT (offering_id, student_id) DO NOTHING
            """,
            (offering_id, student_id),
        )

    db_connection.commit()
    return student_id


def test_result_import_rejects_ambiguous_variant_label_after_second_generation(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    headers, exam_id = _seed_single_question_exam(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
    )
    _upsert_and_enroll_student(
        db_connection,
        offering_id,
        "100001",
        "Asha",
        "Patel",
        "asha@example.com",
    )

    _generate_variants(api_client, headers, exam_id)
    _generate_variants(api_client, headers, exam_id)
    _advance_exam_to_completed(api_client, headers, exam_id)

    csv_data = (
        "student_number,first_name,last_name,email,variant_label,q1\n"
        "100001,Asha,Patel,asha@example.com,1,A\n"
    )
    response = _upload_results(api_client, headers, exam_id, csv_data)

    assert response.status_code == 400
    detail = response.json()["detail"]
    issues = detail["validation_summary"]["issues"]
    assert any(
        issue["code"] == "variant_mismatch"
        and "matches 2 generations" in issue["message"]
        for issue in issues
    )


def test_result_import_resolves_older_generation_via_generation_id(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    headers, exam_id = _seed_single_question_exam(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
    )

    _upsert_and_enroll_student(
        db_connection,
        offering_id,
        "100001",
        "Asha",
        "Patel",
        "asha@example.com",
    )
    _upsert_and_enroll_student(
        db_connection,
        offering_id,
        "100002",
        "Noah",
        "Lee",
        "noah@example.com",
    )

    _generate_variants(api_client, headers, exam_id)
    _generate_variants(api_client, headers, exam_id)
    _advance_exam_to_completed(api_client, headers, exam_id)

    first_generation_id, second_generation_id = _fetch_generation_ids(db_connection, exam_id)
    assert first_generation_id != second_generation_id

    first_variant_id = _fetch_generation_variants(
        db_connection,
        exam_id,
        first_generation_id,
    )[0][0]
    second_variant_id = _fetch_generation_variants(
        db_connection,
        exam_id,
        second_generation_id,
    )[0][0]
    assert first_variant_id != second_variant_id

    first_correct = _correct_option_label(db_connection, first_variant_id)
    wrong_for_first = next(
        label
        for label in ("A", "B", "C", "D")
        if label != first_correct
    )

    csv_data = (
        "student_number,first_name,last_name,email,variant_label,generation_id,q1\n"
        f"100001,Asha,Patel,asha@example.com,1,{first_generation_id},{first_correct}\n"
    )
    response = _upload_results(api_client, headers, exam_id, csv_data)
    assert response.status_code == 200, response.text

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT ser.variant_id, ser.total_score
            FROM student_exam_result ser
            JOIN student s ON s.student_id = ser.student_id
            WHERE s.student_number = %s
            ORDER BY ser.student_exam_result_id DESC
            LIMIT 1
            """,
            ("100001",),
        )
        variant_id, total_score = cursor.fetchone()

    assert variant_id == first_variant_id
    assert float(total_score) == 1.0

    wrong_generation_csv = (
        "student_number,first_name,last_name,email,variant_label,generation_id,q1\n"
        f"100002,Noah,Lee,noah@example.com,1,{first_generation_id},{wrong_for_first}\n"
    )
    wrong_response = _upload_results(api_client, headers, exam_id, wrong_generation_csv)
    assert wrong_response.status_code == 200, wrong_response.text

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT ser.total_score
            FROM student_exam_result ser
            JOIN student s ON s.student_id = ser.student_id
            WHERE s.student_number = %s
            ORDER BY ser.student_exam_result_id DESC
            LIMIT 1
            """,
            ("100002",),
        )
        total_score = cursor.fetchone()[0]

    assert float(total_score) == 0.0


def test_result_import_uses_csv_variant_id_and_ignores_assignment(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    headers, exam_id = _seed_single_question_exam(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
    )

    _generate_variants(api_client, headers, exam_id)
    _generate_variants(api_client, headers, exam_id)
    _advance_exam_to_completed(api_client, headers, exam_id)

    first_generation_id, _second_generation_id = _fetch_generation_ids(db_connection, exam_id)

    first_variant_id = _fetch_generation_variants(
        db_connection,
        exam_id,
        first_generation_id,
    )[0][0]
    second_variant_id = _fetch_generation_variants(
        db_connection,
        exam_id,
        _second_generation_id,
    )[0][0]
    first_correct = _correct_option_label(db_connection, first_variant_id)

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO student (student_number, first_name, last_name, email)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (student_number) DO UPDATE
            SET first_name = EXCLUDED.first_name,
                last_name = EXCLUDED.last_name,
                email = EXCLUDED.email
            RETURNING student_id
            """,
            ("100003", "Maya", "Singh", "maya@example.com"),
        )
        student_id = cursor.fetchone()[0]

        cursor.execute(
            """
            INSERT INTO offering_roster (offering_id, student_id)
            VALUES (%s, %s)
            ON CONFLICT (offering_id, student_id) DO NOTHING
            """,
            (offering_id, student_id),
        )

        cursor.execute(
            """
            INSERT INTO student_variant_assignment (exam_id, student_id, variant_id)
            VALUES (%s, %s, %s)
            ON CONFLICT (exam_id, student_id) DO UPDATE
            SET variant_id = EXCLUDED.variant_id
            """,
            (exam_id, student_id, second_variant_id),
        )
    db_connection.commit()

    csv_data = (
        "student_number,first_name,last_name,email,variant_label,variant_id,q1\n"
        f"100003,Maya,Singh,maya@example.com,1,{first_variant_id},{first_correct}\n"
    )
    response = _upload_results(api_client, headers, exam_id, csv_data)
    assert response.status_code == 200, response.text

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT ser.variant_id, ser.total_score
            FROM student_exam_result ser
            JOIN student s ON s.student_id = ser.student_id
            WHERE s.student_number = %s
            ORDER BY ser.student_exam_result_id DESC
            LIMIT 1
            """,
            ("100003",),
        )
        variant_id, total_score = cursor.fetchone()

    assert variant_id == first_variant_id
    assert variant_id != second_variant_id
    assert float(total_score) == 1.0

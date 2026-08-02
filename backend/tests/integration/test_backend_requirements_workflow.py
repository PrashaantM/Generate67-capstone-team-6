"""End-to-end backend acceptance coverage for the implemented requirements flow.

This test follows one connected assessment lifecycle through the real FastAPI
application and PostgreSQL test database:

Instructor -> Course -> Offering -> Roster -> Question Bank -> Questions
-> Exam Construction -> Variants -> Result Import -> Grading -> Analysis

The uploaded result CSV's variant_label is authoritative. No student variant
assignment is created or required.
"""

from __future__ import annotations

import uuid

from tests.integration.conftest import auth_headers
from tests.integration.test_variant_generation import _advance_exam_to_completed


def _assert_response(response, expected_status: int):
    assert response.status_code == expected_status, response.text
    return response.json() if response.content else None


def _variant_correct_labels(
    api_client,
    headers: dict[str, str],
    exam_id: int,
    variants: list[dict],
) -> dict[str, list[str]]:
    """Read printed correct labels from each generated variant answer key."""

    labels_by_variant: dict[str, list[str]] = {}

    for variant in variants:
        response = api_client.get(
            (
                f"/api/v1/exams/{exam_id}/variants/"
                f"{variant['variant_id']}/answer-key"
            ),
            headers=headers,
        )
        answer_key = _assert_response(response, 200)

        assert answer_key["exam_id"] == exam_id
        assert answer_key["variant_id"] == variant["variant_id"]
        assert answer_key["variant_label"] == variant["variant_label"]
        assert answer_key["is_valid"] is True
        assert answer_key["issue_count"] == 0
        assert len(answer_key["questions"]) == 2

        ordered_questions = sorted(
            answer_key["questions"],
            key=lambda question: question["question_number"],
        )

        # This workflow deliberately creates single-correct MCQs.
        assert all(
            len(question["correct_labels"]) == 1
            for question in ordered_questions
        )

        labels_by_variant[variant["variant_label"]] = [
            question["correct_labels"][0]
            for question in ordered_questions
        ]

    return labels_by_variant


def test_complete_backend_requirements_workflow(
    api_client,
    db_connection,
    instructor_user,
    other_instructor,
):
    suffix = uuid.uuid4().hex[:8]
    numeric_seed = uuid.uuid4().int % 9_000_000

    owner_headers = auth_headers(instructor_user)
    other_headers = auth_headers(other_instructor)

    students = [
        {
            "student_number": f"{10_000_000 + numeric_seed:08d}",
            "first_name": "Variant",
            "last_name": "Two",
            "email": f"variant-two-{suffix}@example.com",
        },
        {
            "student_number": f"{20_000_000 + numeric_seed:08d}",
            "first_name": "Partial",
            "last_name": "Credit",
            "email": f"partial-credit-{suffix}@example.com",
        },
    ]

    course_id: int | None = None
    offering_id: int | None = None
    bank_id: int | None = None
    exam_id: int | None = None
    question_ids: list[int] = []
    student_ids: list[int] = []

    try:
        # ------------------------------------------------------------------
        # Authentication, ownership, course, and offering connectivity
        # ------------------------------------------------------------------
        course_response = api_client.post(
            "/api/v1/courses",
            headers=owner_headers,
            json={
                "course_name": f"Requirements Workflow {suffix}",
                "course_code": f"REQ{suffix[:6].upper()}",
                "course_description": (
                    "Real-database backend acceptance workflow."
                ),
            },
        )
        course = _assert_response(course_response, 201)
        course_id = course["course_id"]

        assert course["created_by_user_id"] == instructor_user
        assert course["status"] == "active"

        unauthorized_course = api_client.get(
            f"/api/v1/courses/{course_id}",
            headers=other_headers,
        )
        _assert_response(unauthorized_course, 404)

        offering_response = api_client.post(
            f"/api/v1/courses/{course_id}/offerings",
            headers=owner_headers,
            json={
                "course_id": course_id,
                "start_date": "2026-09-01",
                "end_date": "2026-12-15",
                "section": "001",
                "term": "Winter",
                "year": 2026,
            },
        )
        offering = _assert_response(offering_response, 201)
        offering_id = offering["offering_id"]

        assert offering["course_id"] == course_id
        assert offering["status"] == "active"

        offering_lookup = api_client.get(
            f"/api/v1/courses/{course_id}/offerings/{offering_id}",
            headers=owner_headers,
        )
        assert _assert_response(offering_lookup, 200)["course_id"] == course_id

        # ------------------------------------------------------------------
        # Atomic roster CSV import connected to the selected offering
        # ------------------------------------------------------------------
        roster_csv = (
            "student_number,first_name,last_name,email\n"
            f"{students[0]['student_number']},"
            f"{students[0]['first_name']},"
            f"{students[0]['last_name']},"
            f"{students[0]['email']}\n"
            f"{students[1]['student_number']},"
            f"{students[1]['first_name']},"
            f"{students[1]['last_name']},"
            f"{students[1]['email']}\n"
        )

        roster_import_response = api_client.post(
            f"/api/v1/offerings/{offering_id}/roster/import",
            headers=owner_headers,
            files={
                "file": (
                    "requirements-roster.csv",
                    roster_csv,
                    "text/csv",
                )
            },
        )
        roster_import = _assert_response(roster_import_response, 201)

        assert roster_import == {"added": 2, "errors": []}

        roster_response = api_client.get(
            f"/api/v1/offerings/{offering_id}/roster",
            headers=owner_headers,
        )
        roster = _assert_response(roster_response, 200)

        assert len(roster) == 2
        assert {row["student_number"] for row in roster} == {
            student["student_number"] for student in students
        }
        assert all(row["offering_id"] == offering_id for row in roster)

        student_ids = [row["student_id"] for row in roster]

        unauthorized_roster = api_client.get(
            f"/api/v1/offerings/{offering_id}/roster",
            headers=other_headers,
        )
        _assert_response(unauthorized_roster, 404)

        # ------------------------------------------------------------------
        # Question bank, direct question creation, and atomic CSV import
        # ------------------------------------------------------------------
        bank_response = api_client.post(
            "/api/v1/banks",
            headers=owner_headers,
            json={
                "course_id": course_id,
                "bank_name": f"Requirements Bank {suffix}",
                "description": "Questions for the complete workflow.",
                "status": "active",
            },
        )
        bank = _assert_response(bank_response, 201)
        bank_id = bank["bank_id"]

        assert bank["course_id"] == course_id
        assert bank["created_by_user_id"] == instructor_user

        assign_bank_response = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks",
            headers=owner_headers,
            json={"bank_id": bank_id},
        )
        _assert_response(assign_bank_response, 201)

        direct_question_response = api_client.post(
            f"/api/v1/banks/{bank_id}/questions",
            headers=owner_headers,
            json={
                "question_text": "What is two plus two?",
                "difficulty": "easy",
                "topic": "Arithmetic",
                "learning_outcome": "Perform basic addition",
                "status": "active",
                "answer_options": [
                    {"option_text": "Three"},
                    {"option_text": "Four"},
                    {"option_text": "Five"},
                    {"option_text": "Six"},
                ],
                "correct_option_indices": [1],
            },
        )
        direct_question = _assert_response(
            direct_question_response,
            201,
        )
        question_ids.append(direct_question["question_id"])

        assert direct_question["bank_id"] == bank_id
        assert direct_question["topic"] == "Arithmetic"
        assert direct_question["labels"] == []
        assert direct_question["answer_options"][1]["is_correct"] is True

        question_csv = (
            "prompt,option_a,option_b,option_c,option_d,correct,"
            "topic,labels,difficulty,learning_outcome,status,"
            "source_label,source_exam_name,source_year,notes\n"
            "Which value is even?,Three,Four,Five,Seven,B,"
            "Number Theory,Number Theory,medium,Identify even numbers,active,"
            f"Q2,Requirements Exam {suffix},2026,"
            "Imported by the backend acceptance test\n"
        )

        question_import_response = api_client.post(
            f"/api/v1/banks/{bank_id}/questions/import",
            headers=owner_headers,
            files={
                "file": (
                    "requirements-questions.csv",
                    question_csv,
                    "text/csv",
                )
            },
        )
        question_import = _assert_response(
            question_import_response,
            201,
        )

        assert question_import == {
            "added": 1,
            "errors": [],
            "skipped": [],
            "warnings": [],
            "file_warnings": [],
        }

        questions_response = api_client.get(
            f"/api/v1/banks/{bank_id}/questions",
            headers=owner_headers,
        )
        questions = _assert_response(questions_response, 200)

        assert len(questions) == 2
        assert all(question["bank_id"] == bank_id for question in questions)

        question_ids = [question["question_id"] for question in questions]

        imported_question = next(
            question
            for question in questions
            if question["question_text"] == "Which value is even?"
        )
        assert imported_question["difficulty"] == "medium"
        assert imported_question["topic"] == "Number Theory"
        assert [label["name"] for label in imported_question["labels"]] == ["Number Theory"]
        assert imported_question["learning_outcome"] == (
            "Identify even numbers"
        )
        assert next(
            option
            for option in imported_question["answer_options"]
            if option["is_correct"]
        )["option_text"] == "Four"

        # ------------------------------------------------------------------
        # Exam shell, requirement configuration, pool, and question linkage
        # ------------------------------------------------------------------
        exam_response = api_client.post(
            "/api/v1/exams",
            headers=owner_headers,
            json={
                "offering_id": offering_id,
                "exam_title": f"Requirements Exam {suffix}",
                "exam_date": "2026-10-15",
                "instructions": "Answer every question.",
                "total_marks": 4,
            },
        )
        exam = _assert_response(exam_response, 201)
        exam_id = exam["exam_id"]

        assert exam["offering_id"] == offering_id
        assert exam["created_by_user_id"] == instructor_user
        assert exam["status"] == "draft"

        filtered_exams_response = api_client.get(
            (
                "/api/v1/exams"
                f"?course_id={course_id}"
                f"&offering_id={offering_id}"
            ),
            headers=owner_headers,
        )
        filtered_exams = _assert_response(filtered_exams_response, 200)

        assert [row["exam_id"] for row in filtered_exams] == [exam_id]

        available_response = api_client.get(
            f"/api/v1/exams/{exam_id}/available-questions",
            headers=owner_headers,
        )
        available_questions = _assert_response(available_response, 200)

        assert {row["question_id"] for row in available_questions} == set(
            question_ids
        )
        assert all(row["bank_id"] == bank_id for row in available_questions)
        assert all(row["option_count"] == 4 for row in available_questions)

        config_response = api_client.put(
            f"/api/v1/exams/{exam_id}/construction-config",
            headers=owner_headers,
            json={
                "number_of_versions": 2,
                "questions_per_exam": 2,
                "shuffle_questions": False,
                "shuffle_answers": True,
                "difficulty_distribution": {
                    "easy": 1,
                    "medium": 1,
                },
            },
        )
        config = _assert_response(config_response, 200)

        assert config["exam_id"] == exam_id
        assert config["number_of_versions"] == 2
        assert config["questions_per_exam"] == 2
        assert config["shuffle_answers"] is True
        assert config["difficulty_distribution"] == {
            "easy": 1,
            "medium": 1,
        }

        pool_response = api_client.post(
            f"/api/v1/exams/{exam_id}/question-pools",
            headers=owner_headers,
            json={
                "bank_id": bank_id,
                "questions_to_draw": 2,
                "difficulty_distribution": {
                    "easy": 1,
                    "medium": 1,
                },
            },
        )
        pool = _assert_response(pool_response, 201)

        assert pool["exam_id"] == exam_id
        assert pool["bank_id"] == bank_id
        assert pool["questions_to_draw"] == 2

        attach_response = api_client.post(
            f"/api/v1/exams/{exam_id}/questions/bulk",
            headers=owner_headers,
            json={
                "questions": [
                    {
                        "question_id": question_ids[0],
                        "question_number": 1,
                        "marks": 2,
                        "is_mandatory": True,
                    },
                    {
                        "question_id": question_ids[1],
                        "question_number": 2,
                        "marks": 2,
                        "is_mandatory": False,
                    },
                ]
            },
        )
        attached_questions = _assert_response(attach_response, 201)

        assert len(attached_questions) == 2
        assert [row["question_number"] for row in attached_questions] == [
            1,
            2,
        ]
        assert [row["marks"] for row in attached_questions] == [2.0, 2.0]
        assert attached_questions[0]["is_mandatory"] is True
        assert all(row["exam_id"] == exam_id for row in attached_questions)
        assert all(row["bank_id"] == bank_id for row in attached_questions)

        # Variant generation must stop while the exam remains draft.
        premature_generation = api_client.post(
            f"/api/v1/exams/{exam_id}/generate-variants",
            headers=owner_headers,
            json={"count": 2, "strategy": "answers"},
        )
        premature_body = _assert_response(premature_generation, 400)
        assert premature_body["detail"] == (
            "Variants can only be generated for finalized exams"
        )

        finalize_response = api_client.patch(
            f"/api/v1/exams/{exam_id}",
            headers=owner_headers,
            json={"status": "finalized"},
        )
        finalized_exam = _assert_response(finalize_response, 200)
        assert finalized_exam["status"] == "finalized"

        # Finalization must freeze structural exam-question mutation.
        frozen_structure_response = api_client.patch(
            (
                f"/api/v1/exams/{exam_id}/questions/"
                f"{attached_questions[0]['exam_question_id']}"
            ),
            headers=owner_headers,
            json={"marks": 3},
        )
        frozen_structure = _assert_response(
            frozen_structure_response,
            409,
        )
        assert frozen_structure["detail"] == "Exam must be in draft status"

        # ------------------------------------------------------------------
        # Generate two variants and validate their printed answer keys
        # ------------------------------------------------------------------
        generation_response = api_client.post(
            f"/api/v1/exams/{exam_id}/generate-variants",
            headers=owner_headers,
            json={"count": 2, "strategy": "answers"},
        )
        generation = _assert_response(generation_response, 201)

        assert generation["exam_id"] == exam_id
        assert generation["count"] == 2
        assert generation["strategy"] == "answers"
        assert len(generation["variants"]) == 2

        variants_response = api_client.get(
            f"/api/v1/exams/{exam_id}/variants",
            headers=owner_headers,
        )
        variants = _assert_response(variants_response, 200)

        assert len(variants) == 2
        assert {variant["variant_label"] for variant in variants} == {
            "1",
            "2",
        }
        assert all(variant["exam_id"] == exam_id for variant in variants)

        correct_labels = _variant_correct_labels(
            api_client,
            owner_headers,
            exam_id,
            variants,
        )

        assert set(correct_labels) == {"1", "2"}

        _advance_exam_to_completed(api_client, owner_headers, exam_id)

        # ------------------------------------------------------------------
        # A failed upload preserves one failed history row while rolling back
        # all student result and response rows created inside the savepoint.
        # ------------------------------------------------------------------
        invalid_results_csv = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            f"{students[0]['student_number']},"
            f"{students[0]['first_name']},"
            f"{students[0]['last_name']},"
            f"{students[0]['email']},"
            "999,A,A\n"
        )

        invalid_upload_response = api_client.post(
            f"/api/v1/results/exams/{exam_id}/upload",
            headers=owner_headers,
            files={
                "file": (
                    "invalid-requirements-results.csv",
                    invalid_results_csv,
                    "text/csv",
                )
            },
        )
        invalid_upload = _assert_response(invalid_upload_response, 400)

        invalid_detail = invalid_upload["detail"]
        invalid_message = (
            invalid_detail["message"]
            if isinstance(invalid_detail, dict)
            else invalid_detail
        )
        assert invalid_message == (
            "Row 2: Variant 999 does not exist for this exam."
        )

        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT status, file_name
                FROM result_upload
                WHERE exam_id = %s
                ORDER BY upload_id
                """,
                (exam_id,),
            )
            assert cursor.fetchall() == [
                ("failed", "invalid-requirements-results.csv")
            ]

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
            assert cursor.fetchone()[0] == 0

        # ------------------------------------------------------------------
        # CSV variant labels drive grading; no assignment rows are required
        # ------------------------------------------------------------------
        valid_results_csv = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            f"{students[0]['student_number']},"
            f"{students[0]['first_name']},"
            f"{students[0]['last_name']},"
            f"{students[0]['email']},"
            f"2,{correct_labels['2'][0]},{correct_labels['2'][1]}\n"
            f"{students[1]['student_number']},"
            f"{students[1]['first_name']},"
            f"{students[1]['last_name']},"
            f"{students[1]['email']},"
            f"1,{correct_labels['1'][0]},\n"
        )

        upload_response = api_client.post(
            f"/api/v1/results/exams/{exam_id}/upload",
            headers=owner_headers,
            files={
                "file": (
                    "requirements-results.csv",
                    valid_results_csv,
                    "text/csv",
                )
            },
        )
        upload = _assert_response(upload_response, 200)

        assert upload["exam_id"] == exam_id
        assert upload["file_name"] == "requirements-results.csv"
        assert upload["status"] == "processed"
        assert upload["students_imported"] == 2
        assert upload["responses_imported"] == 4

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
                JOIN exam_variant ev
                  ON ev.variant_id = ser.variant_id
                JOIN result_upload ru
                  ON ru.upload_id = ser.upload_id
                WHERE ru.exam_id = %s
                ORDER BY s.student_number
                """,
                (exam_id,),
            )
            persisted_results = {
                row[0]: row[1:]
                for row in cursor.fetchall()
            }

            assert persisted_results[students[0]["student_number"]] == (
                "2",
                4,
                100,
            )
            assert persisted_results[students[1]["student_number"]] == (
                "1",
                2,
                50,
            )

            cursor.execute(
                """
                SELECT COUNT(*)
                FROM student_variant_assignment
                WHERE exam_id = %s
                """,
                (exam_id,),
            )
            assert cursor.fetchone()[0] == 0

            cursor.execute(
                """
                SELECT
                    COUNT(*),
                    COUNT(*) FILTER (
                        WHERE NOT EXISTS (
                            SELECT 1
                            FROM student_response_selected_option srso
                            WHERE srso.student_question_response_id =
                                sqr.student_question_response_id
                        )
                    )
                FROM student_question_response sqr
                JOIN student_exam_result ser
                ON ser.student_exam_result_id =
                    sqr.student_exam_result_id
                JOIN result_upload ru
                ON ru.upload_id = ser.upload_id
                WHERE ru.exam_id = %s
                """,
                (exam_id,),
            )
            response_count, blank_count = cursor.fetchone()

            assert response_count == 4
            assert blank_count == 1

        # ------------------------------------------------------------------
        # Analysis must consume the same persisted workflow data
        # ------------------------------------------------------------------
        summary_response = api_client.get(
            f"/api/v1/analysis/exams/{exam_id}/summary",
            headers=owner_headers,
        )
        summary = _assert_response(summary_response, 200)

        assert summary["exam_id"] == exam_id
        assert summary["student_count"] == 2
        assert summary["average_percentage"] == 75.0
        assert summary["median_percentage"] == 75.0
        assert summary["min_percentage"] == 50.0
        assert summary["max_percentage"] == 100.0
        assert len(summary["questions"]) == 2

        variant_summary = {
            row["variant_label"]: row
            for row in summary["variants"]
        }

        assert variant_summary["1"]["student_count"] == 1
        assert variant_summary["1"]["average_percentage"] == 50.0
        assert variant_summary["2"]["student_count"] == 1
        assert variant_summary["2"]["average_percentage"] == 100.0

                # FR7.3: Exam analysis can be filtered to one generated variant.
        variant_two = next(
            variant
            for variant in variants
            if variant["variant_label"] == "2"
        )

        filtered_summary_response = api_client.get(
            f"/api/v1/analysis/exams/{exam_id}/summary",
            headers=owner_headers,
            params={"variant_id": variant_two["variant_id"]},
        )
        filtered_summary = _assert_response(
            filtered_summary_response,
            200,
        )

        assert filtered_summary["exam_id"] == exam_id
        assert filtered_summary["selected_variant_id"] == (
            variant_two["variant_id"]
        )
        assert filtered_summary["student_count"] == 1
        assert filtered_summary["average_percentage"] == 100.0
        assert filtered_summary["median_percentage"] == 100.0
        assert filtered_summary["min_percentage"] == 100.0
        assert filtered_summary["max_percentage"] == 100.0
        assert len(filtered_summary["questions"]) == 2
        assert len(filtered_summary["variants"]) == 1
        assert filtered_summary["variants"][0]["variant_id"] == (
            variant_two["variant_id"]
        )
        assert filtered_summary["variants"][0]["variant_label"] == "2"
        assert filtered_summary["variants"][0]["student_count"] == 1
        assert filtered_summary["variants"][0][
            "average_percentage"
        ] == 100.0

        # UR2.18: Course performance uses the results persisted by this
        # connected workflow and supports filtering by exam title.
        course_performance_response = api_client.get(
            f"/api/v1/analysis/courses/{course_id}/performance",
            headers=owner_headers,
        )
        course_performance = _assert_response(
            course_performance_response,
            200,
        )

        assert course_performance["course_id"] == course_id
        assert course_performance["exam_count"] == 1

        performance_exam = course_performance["exams"][0]

        assert performance_exam["exam_id"] == exam_id
        assert performance_exam["exam_title"] == (
            f"Requirements Exam {suffix}"
        )
        assert performance_exam["offering_id"] == offering_id
        assert performance_exam["section"] == "001"
        assert performance_exam["term"] == "Winter"
        assert performance_exam["year"] == 2026
        assert performance_exam["student_count"] == 2
        assert performance_exam["average_percentage"] == 75.0
        assert performance_exam["median_percentage"] == 75.0
        assert performance_exam["min_percentage"] == 50.0
        assert performance_exam["max_percentage"] == 100.0

        filtered_performance_response = api_client.get(
            f"/api/v1/analysis/courses/{course_id}/performance",
            headers=owner_headers,
            params={
                "section": "001",
                "term": "Winter",
                "year": 2026,
                "exam_title": f"Requirements Exam {suffix}",
            },
        )
        filtered_performance = _assert_response(
            filtered_performance_response,
            200,
        )

        assert filtered_performance["course_id"] == course_id
        assert filtered_performance["exam_count"] == 1
        assert filtered_performance["exams"][0]["exam_id"] == exam_id
        assert filtered_performance["exams"][0][
            "average_percentage"
        ] == 75.0

        unmatched_performance_response = api_client.get(
            f"/api/v1/analysis/courses/{course_id}/performance",
            headers=owner_headers,
            params={"exam_title": "Exam That Does Not Exist"},
        )
        unmatched_performance = _assert_response(
            unmatched_performance_response,
            200,
        )

        assert unmatched_performance == {
            "course_id": course_id,
            "exam_count": 0,
            "exams": [],
        }

        similarity_response = api_client.get(
            f"/api/v1/analysis/exams/{exam_id}/similarity",
            headers=owner_headers,
        )
        similarity = _assert_response(similarity_response, 200)

        assert similarity["exam_id"] == exam_id
        assert similarity["variant_count"] == 2
        assert similarity["question_count"] == 2
        assert len(similarity["questions"]) == 2

        unauthorized_analysis = api_client.get(
            f"/api/v1/analysis/exams/{exam_id}/summary",
            headers=other_headers,
        )
        _assert_response(unauthorized_analysis, 404)

    finally:
        # API requests use independent committed asyncpg transactions, so
        # cleanup is explicit and ordered around the current FK constraints.
        db_connection.rollback()

        try:
            with db_connection.cursor() as cursor:
                if offering_id is not None:
                    # Cascades through exams, variants, uploads, results,
                    # responses, construction config, pools, and roster links.
                    cursor.execute(
                        """
                        DELETE FROM course_offering
                        WHERE offering_id = %s
                        """,
                        (offering_id,),
                    )

                if bank_id is not None:
                    # Cascades question_bank_question links.
                    cursor.execute(
                        """
                        DELETE FROM question_bank
                        WHERE bank_id = %s
                        """,
                        (bank_id,),
                    )

                if question_ids:
                    # answer_option does not currently cascade from question.
                    cursor.execute(
                        """
                        DELETE FROM answer_option
                        WHERE question_id = ANY(%s)
                        """,
                        (question_ids,),
                    )
                    cursor.execute(
                        """
                        DELETE FROM question
                        WHERE question_id = ANY(%s)
                        """,
                        (question_ids,),
                    )

                if student_ids:
                    cursor.execute(
                        """
                        DELETE FROM student
                        WHERE student_id = ANY(%s)
                        """,
                        (student_ids,),
                    )

                if course_id is not None:
                    # Question creation/import dual-writes a course-scoped
                    # question_label for topic; it doesn't cascade from
                    # question, so clear it before the course FK allows deletion.
                    cursor.execute(
                        """
                        DELETE FROM question_label
                        WHERE course_id = %s
                        """,
                        (course_id,),
                    )
                    cursor.execute(
                        """
                        DELETE FROM course
                        WHERE course_id = %s
                        """,
                        (course_id,),
                    )

            db_connection.commit()
        except Exception:
            db_connection.rollback()
            raise

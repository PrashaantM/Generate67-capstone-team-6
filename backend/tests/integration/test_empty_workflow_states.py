"""Connected empty-state API contracts for issues #329 and #332."""

import uuid

from tests.integration.conftest import auth_headers, create_exam_via_api


def test_connected_empty_workflow_returns_stable_responses(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    suffix = uuid.uuid4().hex[:8]
    headers = auth_headers(instructor_user)

    empty_course_id = None
    empty_bank_id = None

    try:
        with db_connection.cursor() as cursor:
            # A separate course with no offerings.
            cursor.execute(
                """
                INSERT INTO course (
                    created_by_user_id,
                    course_name,
                    course_code
                )
                VALUES (%s, %s, %s)
                RETURNING course_id
                """,
                (
                    instructor_user,
                    f"Empty State Course {suffix}",
                    f"EMP{suffix[:5].upper()}",
                ),
            )
            empty_course_id = cursor.fetchone()[0]

            # Use the fixture offering's parent course for the remaining
            # connected empty states.
            cursor.execute(
                """
                SELECT course_id
                FROM course_offering
                WHERE offering_id = %s
                """,
                (offering_id,),
            )
            parent_course_id = cursor.fetchone()[0]

            cursor.execute(
                """
                INSERT INTO question_bank (
                    course_id,
                    created_by_user_id,
                    bank_name,
                    status
                )
                VALUES (%s, %s, %s, 'active')
                RETURNING bank_id
                """,
                (
                    parent_course_id,
                    instructor_user,
                    f"Empty Bank {suffix}",
                ),
            )
            empty_bank_id = cursor.fetchone()[0]

        db_connection.commit()

        exam = create_exam_via_api(
            api_client,
            headers,
            offering_id,
            f"Empty Workflow Exam {suffix}",
        )
        exam_id = exam["exam_id"]

        # Course exists, but has no offerings.
        offerings_response = api_client.get(
            f"/api/v1/courses/{empty_course_id}/offerings",
            headers=headers,
        )
        assert offerings_response.status_code == 200
        assert offerings_response.json() == []

        # Course performance remains stable when the owned course has no exams.
        course_performance_response = api_client.get(
            f"/api/v1/analysis/courses/{empty_course_id}/performance",
            headers=headers,
        )
        assert course_performance_response.status_code == 200
        assert course_performance_response.json() == {
            "course_id": empty_course_id,
            "exam_count": 0,
            "exams": [],
        }

        # Offering exists, but has no roster entries.
        roster_response = api_client.get(
            f"/api/v1/offerings/{offering_id}/roster",
            headers=headers,
        )
        assert roster_response.status_code == 200
        assert roster_response.json() == []

        # Bank exists, but has no questions.
        questions_response = api_client.get(
            f"/api/v1/banks/{empty_bank_id}/questions",
            headers=headers,
        )
        assert questions_response.status_code == 200
        assert questions_response.json() == []

        # Exam exists, but has no attached questions.
        exam_questions_response = api_client.get(
            f"/api/v1/exams/{exam_id}/questions",
            headers=headers,
        )
        assert exam_questions_response.status_code == 200
        assert exam_questions_response.json() == []

        # Exam exists, but no variants have been generated.
        variants_response = api_client.get(
            f"/api/v1/exams/{exam_id}/variants",
            headers=headers,
        )
        assert variants_response.status_code == 200
        assert variants_response.json() == []

        # Analysis before any result upload must return a stable zero summary.
        summary_response = api_client.get(
            f"/api/v1/analysis/exams/{exam_id}/summary",
            headers=headers,
        )
        assert summary_response.status_code == 200

        summary = summary_response.json()
        assert summary["exam_id"] == exam_id
        assert summary["student_count"] == 0
        assert summary["average_percentage"] == 0.0
        assert summary["median_percentage"] == 0.0
        assert summary["min_percentage"] == 0.0
        assert summary["max_percentage"] == 0.0
        assert summary["questions"] == []
        assert summary["variants"] == []
        assert isinstance(summary["score_distribution"], list)

        # Similarity analysis before variants/results must also remain stable.
        similarity_response = api_client.get(
            f"/api/v1/analysis/exams/{exam_id}/similarity",
            headers=headers,
        )
        assert similarity_response.status_code == 200

        similarity = similarity_response.json()
        assert similarity == {
            "exam_id": exam_id,
            "variant_count": 0,
            "question_count": 0,
            "questions_awaiting_grading": 0,
            "overall_similarity_score": 0.0,
            "questions": [],
        }

    finally:
        db_connection.rollback()

        with db_connection.cursor() as cursor:
            if empty_bank_id is not None:
                cursor.execute(
                    """
                    DELETE FROM question_bank
                    WHERE bank_id = %s
                    """,
                    (empty_bank_id,),
                )

            if empty_course_id is not None:
                cursor.execute(
                    """
                    DELETE FROM course
                    WHERE course_id = %s
                    """,
                    (empty_course_id,),
                )

        db_connection.commit()

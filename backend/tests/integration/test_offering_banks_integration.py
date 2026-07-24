"""
Integration tests for question-bank-to-course-offering assignment against a
real Postgres schema: assignment, removal, duplicate/archived rejection,
exam-builder eligibility filtering, and unauthorized access.
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers, create_exam_via_api


@pytest.fixture
def course_id(db_connection, offering_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        return cursor.fetchone()[0]


def _create_bank(db_connection, instructor_id, course_id, *, status="active", with_question=False):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status)
            VALUES (%s, %s, %s, %s)
            RETURNING bank_id
            """,
            (course_id, instructor_id, f"Bank {suffix}", status),
        )
        bank_id = cursor.fetchone()[0]

        question_id = None
        if with_question:
            cursor.execute(
                "INSERT INTO question (question_text, difficulty, status) "
                "VALUES (%s, 'easy', 'active') RETURNING question_id",
                (f"Question for {suffix}",),
            )
            question_id = cursor.fetchone()[0]
            cursor.execute(
                "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                (bank_id, question_id),
            )
    db_connection.commit()
    return bank_id, question_id


def _create_bank_with_difficulty_questions(db_connection, instructor_id, course_id):
    """Create an active bank with enough easy/medium/hard questions for auto-generation."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status)
            VALUES (%s, %s, %s, 'active')
            RETURNING bank_id
            """,
            (course_id, instructor_id, f"Gen Bank {suffix}"),
        )
        bank_id = cursor.fetchone()[0]

        for difficulty, count in (("easy", 3), ("medium", 3), ("hard", 3)):
            for index in range(count):
                cursor.execute(
                    """
                    INSERT INTO question (question_text, difficulty, status)
                    VALUES (%s, %s, 'active')
                    RETURNING question_id
                    """,
                    (f"{difficulty.title()} question {index} {suffix}", difficulty),
                )
                question_id = cursor.fetchone()[0]
                cursor.execute(
                    "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                    (bank_id, question_id),
                )
    db_connection.commit()
    return bank_id


class TestAssignAndListOfferingBanks:
    def test_assign_list_and_remove_round_trip(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, _ = _create_bank(db_connection, instructor_user, course_id)
        headers = auth_headers(instructor_user)

        assign_response = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks",
            headers=headers,
            json={"bank_id": bank_id},
        )
        assert assign_response.status_code == 201
        assert assign_response.json()["bank_id"] == bank_id

        list_response = api_client.get(f"/api/v1/offerings/{offering_id}/banks", headers=headers)
        assert list_response.status_code == 200
        assert [b["bank_id"] for b in list_response.json()] == [bank_id]

        remove_response = api_client.delete(
            f"/api/v1/offerings/{offering_id}/banks/{bank_id}", headers=headers
        )
        assert remove_response.status_code == 204

        list_after_remove = api_client.get(f"/api/v1/offerings/{offering_id}/banks", headers=headers)
        assert list_after_remove.json() == []

    def test_duplicate_assignment_returns_409(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, _ = _create_bank(db_connection, instructor_user, course_id)
        headers = auth_headers(instructor_user)

        first = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )
        assert first.status_code == 201

        second = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )
        assert second.status_code == 409

    def test_archived_bank_cannot_be_assigned(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, _ = _create_bank(db_connection, instructor_user, course_id, status="archived")
        headers = auth_headers(instructor_user)

        response = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )
        assert response.status_code == 409

    def test_bank_from_different_course_rejected(
        self, api_client, db_connection, instructor_user, offering_id
    ):
        suffix = uuid.uuid4().hex[:8]
        with db_connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
                (instructor_user, f"Other Course {suffix}", f"OTH{suffix[:5].upper()}"),
            )
            other_course_id = cursor.fetchone()[0]
        db_connection.commit()

        bank_id, _ = _create_bank(db_connection, instructor_user, other_course_id)
        headers = auth_headers(instructor_user)

        response = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )
        assert response.status_code == 400

        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_bank WHERE course_id = %s", (other_course_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (other_course_id,))
        db_connection.commit()

    def test_unassigned_bank_removal_returns_404(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, _ = _create_bank(db_connection, instructor_user, course_id)
        headers = auth_headers(instructor_user)

        response = api_client.delete(
            f"/api/v1/offerings/{offering_id}/banks/{bank_id}", headers=headers
        )
        assert response.status_code == 404

    def test_other_instructor_cannot_assign_or_list(
        self, api_client, db_connection, instructor_user, other_instructor, offering_id, course_id
    ):
        bank_id, _ = _create_bank(db_connection, instructor_user, course_id)
        headers = auth_headers(other_instructor)

        assign_response = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )
        assert assign_response.status_code == 404

        list_response = api_client.get(f"/api/v1/offerings/{offering_id}/banks", headers=headers)
        assert list_response.status_code == 404


class TestExamBuilderEligibilityRespectsAssignment:
    def test_unassigned_bank_excluded_from_available_questions(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, _question_id = _create_bank(
            db_connection, instructor_user, course_id, with_question=True
        )
        headers = auth_headers(instructor_user)
        exam = create_exam_via_api(api_client, headers, offering_id)

        response = api_client.get(
            f"/api/v1/exams/{exam['exam_id']}/available-questions", headers=headers
        )
        assert response.status_code == 200
        assert response.json() == []

        api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )

        response_after_assign = api_client.get(
            f"/api/v1/exams/{exam['exam_id']}/available-questions", headers=headers
        )
        assert response_after_assign.status_code == 200
        assert len(response_after_assign.json()) == 1

    def test_unassigned_bank_cannot_be_linked_as_question_pool(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, _ = _create_bank(db_connection, instructor_user, course_id, with_question=True)
        headers = auth_headers(instructor_user)
        exam = create_exam_via_api(api_client, headers, offering_id)

        response = api_client.post(
            f"/api/v1/exams/{exam['exam_id']}/question-pools",
            headers=headers,
            json={"bank_id": bank_id, "difficulty_distribution": {}},
        )
        assert response.status_code == 400

        api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )

        response_after_assign = api_client.post(
            f"/api/v1/exams/{exam['exam_id']}/question-pools",
            headers=headers,
            json={"bank_id": bank_id, "difficulty_distribution": {}},
        )
        assert response_after_assign.status_code == 201

    def test_unassigned_bank_questions_cannot_be_bulk_attached(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, question_id = _create_bank(
            db_connection, instructor_user, course_id, with_question=True
        )
        headers = auth_headers(instructor_user)
        exam = create_exam_via_api(api_client, headers, offering_id)

        response = api_client.post(
            f"/api/v1/exams/{exam['exam_id']}/questions/bulk",
            headers=headers,
            json={"questions": [{"question_id": question_id, "question_number": 1, "marks": 2}]},
        )
        assert response.status_code == 400

    def test_existing_exam_questions_remain_visible_after_bank_unassigned(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id, question_id = _create_bank(
            db_connection, instructor_user, course_id, with_question=True
        )
        headers = auth_headers(instructor_user)
        exam = create_exam_via_api(api_client, headers, offering_id)

        api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )

        attach_response = api_client.post(
            f"/api/v1/exams/{exam['exam_id']}/questions/bulk",
            headers=headers,
            json={"questions": [{"question_id": question_id, "question_number": 1, "marks": 2}]},
        )
        assert attach_response.status_code == 201

        unassign_response = api_client.delete(
            f"/api/v1/offerings/{offering_id}/banks/{bank_id}", headers=headers
        )
        assert unassign_response.status_code == 204

        questions_response = api_client.get(
            f"/api/v1/exams/{exam['exam_id']}/questions", headers=headers
        )
        assert questions_response.status_code == 200
        assert [q["question_id"] for q in questions_response.json()] == [question_id]


class TestExamBuilderEligibilityRespectsAssignmentAfterLinking:
    """
    A bank that was assigned and linked as an exam question pool must stop
    being usable for pool listing, availability, preview, and generation as
    soon as it is unassigned or archived — even though the link row itself
    (exam_question_pool) still exists.
    """

    def _link_pool_via_api(self, api_client, headers, exam_id, offering_id, bank_id):
        assign_response = api_client.post(
            f"/api/v1/offerings/{offering_id}/banks", headers=headers, json={"bank_id": bank_id}
        )
        assert assign_response.status_code == 201

        pool_response = api_client.post(
            f"/api/v1/exams/{exam_id}/question-pools",
            headers=headers,
            json={"bank_id": bank_id, "difficulty_distribution": {}},
        )
        assert pool_response.status_code == 201

        config_response = api_client.put(
            f"/api/v1/exams/{exam_id}/construction-config",
            headers=headers,
            json={
                "number_of_versions": 1,
                "questions_per_exam": 6,
                "difficulty_distribution": {"easy": 2, "medium": 3, "hard": 1},
            },
        )
        assert config_response.status_code == 200

    def test_unassigned_bank_pool_blocks_preview_and_generation(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id = _create_bank_with_difficulty_questions(db_connection, instructor_user, course_id)
        headers = auth_headers(instructor_user)
        exam = create_exam_via_api(api_client, headers, offering_id)
        exam_id = exam["exam_id"]

        self._link_pool_via_api(api_client, headers, exam_id, offering_id, bank_id)

        preview_before = api_client.post(f"/api/v1/exams/{exam_id}/preview-selection", headers=headers)
        assert preview_before.status_code == 200
        assert preview_before.json()["is_valid"] is True

        unassign_response = api_client.delete(
            f"/api/v1/offerings/{offering_id}/banks/{bank_id}", headers=headers
        )
        assert unassign_response.status_code == 204

        pools_response = api_client.get(f"/api/v1/exams/{exam_id}/question-pools", headers=headers)
        assert pools_response.status_code == 200
        assert pools_response.json() == []

        availability_response = api_client.get(
            f"/api/v1/exams/{exam_id}/pool-availability", headers=headers
        )
        assert availability_response.status_code == 200
        availability_body = availability_response.json()
        assert availability_body["linked_pools"] == []
        assert availability_body["is_valid"] is False

        preview_after = api_client.post(f"/api/v1/exams/{exam_id}/preview-selection", headers=headers)
        assert preview_after.status_code == 200
        assert preview_after.json()["is_valid"] is False

        generate_response = api_client.post(f"/api/v1/exams/{exam_id}/auto-generate", headers=headers)
        assert generate_response.status_code in (400, 422)

    def test_archived_bank_pool_blocks_preview_and_generation(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id = _create_bank_with_difficulty_questions(db_connection, instructor_user, course_id)
        headers = auth_headers(instructor_user)
        exam = create_exam_via_api(api_client, headers, offering_id)
        exam_id = exam["exam_id"]

        self._link_pool_via_api(api_client, headers, exam_id, offering_id, bank_id)

        with db_connection.cursor() as cursor:
            cursor.execute(
                "UPDATE question_bank SET status = 'archived' WHERE bank_id = %s",
                (bank_id,),
            )
        db_connection.commit()

        pools_response = api_client.get(f"/api/v1/exams/{exam_id}/question-pools", headers=headers)
        assert pools_response.status_code == 200
        assert pools_response.json() == []

        availability_response = api_client.get(
            f"/api/v1/exams/{exam_id}/pool-availability", headers=headers
        )
        assert availability_response.status_code == 200
        assert availability_response.json()["linked_pools"] == []

        preview_after = api_client.post(f"/api/v1/exams/{exam_id}/preview-selection", headers=headers)
        assert preview_after.status_code == 200
        assert preview_after.json()["is_valid"] is False

        generate_response = api_client.post(f"/api/v1/exams/{exam_id}/auto-generate", headers=headers)
        assert generate_response.status_code in (400, 422)

    def test_generated_questions_remain_visible_after_bank_unassigned(
        self, api_client, db_connection, instructor_user, offering_id, course_id
    ):
        bank_id = _create_bank_with_difficulty_questions(db_connection, instructor_user, course_id)
        headers = auth_headers(instructor_user)
        exam = create_exam_via_api(api_client, headers, offering_id)
        exam_id = exam["exam_id"]

        self._link_pool_via_api(api_client, headers, exam_id, offering_id, bank_id)

        generate_response = api_client.post(f"/api/v1/exams/{exam_id}/auto-generate", headers=headers)
        assert generate_response.status_code == 201
        generated_question_ids = {q["question_id"] for q in generate_response.json()["questions"]}
        assert len(generated_question_ids) == 6

        unassign_response = api_client.delete(
            f"/api/v1/offerings/{offering_id}/banks/{bank_id}", headers=headers
        )
        assert unassign_response.status_code == 204

        questions_response = api_client.get(f"/api/v1/exams/{exam_id}/questions", headers=headers)
        assert questions_response.status_code == 200
        assert {q["question_id"] for q in questions_response.json()} == generated_question_ids

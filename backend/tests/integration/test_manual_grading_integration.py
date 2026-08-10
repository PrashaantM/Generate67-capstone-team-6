"""Manual grading of written answers, end to end against a real database.

Covers the two things the design rests on and cannot be checked with mocks:
concurrent graders never receive the same response, and every mark change
rewrites the stored score that analytics and grade exports read.
"""

from datetime import datetime, timezone
import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def ta_user(db_connection):
    """A teaching assistant with no offering access of its own yet.

    Access is granted per test via _grant_ta, since what these tests are
    checking is which flag lets a TA grade.
    """
    email = f"ta_{uuid.uuid4().hex[:8]}@example.com"
    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                'INSERT INTO "user" '
                "(email, password_hash, first_name, last_name, role, is_active) "
                "VALUES (%s, 'x', 'Grading', 'Assistant', 'ta', TRUE) "
                "RETURNING user_id",
                (email,),
            )
            user_id = cursor.fetchone()[0]
        db_connection.commit()
    except Exception:
        # db_connection is shared across the module, so a failed statement here
        # would otherwise leave every later test erroring on an aborted
        # transaction rather than reporting its own result.
        db_connection.rollback()
        raise
    return user_id


def _seed_graded_exam(
    db_connection,
    instructor_user,
    *,
    manual_marks=4,
    mc_marks=2,
    student_count=3,
    question_type="short_answer",
    blank_keys=(),
):
    """An exam with one scanned and one hand-graded question, already imported.

    Built directly in SQL rather than through the upload endpoint so the test
    starts from the state grading actually begins in, without depending on the
    worker (not mounted in this container) to generate variants.
    """
    suffix = uuid.uuid4().hex[:6].upper()
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING course_id",
            (instructor_user, "Grading Course", f"GRD{suffix[:5]}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) "
            "VALUES (%s, %s, 'Fall', 2026) RETURNING offering_id",
            (course_id, suffix[:3]),
        )
        offering_id = cursor.fetchone()[0]

        total_marks = manual_marks + mc_marks
        cursor.execute(
            "INSERT INTO exam (offering_id, created_by_user_id, exam_title, total_marks, status) "
            "VALUES (%s, %s, %s, %s, 'analytics_available') RETURNING exam_id",
            (offering_id, instructor_user, f"Grading Exam {suffix}", total_marks),
        )
        exam_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id, instructor_user, f"Grading Bank {suffix}"),
        )
        bank_id = cursor.fetchone()[0]

        # Scanned multiple choice question, with two lettered options.
        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status, question_type) "
            "VALUES ('Pick one.', 'easy', 'active', 'mc') RETURNING question_id",
        )
        mc_question_id = cursor.fetchone()[0]
        mc_option_ids = []
        for label, is_correct in (("A", True), ("B", False)):
            cursor.execute(
                "INSERT INTO answer_option (question_id, option_text, default_label, is_correct, is_displayed) "
                "VALUES (%s, %s, %s, %s, TRUE) RETURNING answer_option_id",
                (mc_question_id, f"Option {label}", label, is_correct),
            )
            mc_option_ids.append(cursor.fetchone()[0])

        # Hand-graded question, whose accepted answers are hidden rows.
        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status, question_type) "
            "VALUES ('Explain it.', 'easy', 'active', %s) RETURNING question_id",
            (question_type,),
        )
        manual_question_id = cursor.fetchone()[0]
        # Accepted answers are hidden rows but still carry a positional
        # default_label, which the column requires -- see questions.py's
        # _default_label, used for these the same way it is for real choices.
        for index, blank_key in enumerate(blank_keys or (None,)):
            cursor.execute(
                "INSERT INTO answer_option "
                "(question_id, option_text, default_label, is_correct, is_displayed, blank_key) "
                "VALUES (%s, %s, %s, TRUE, FALSE, %s)",
                (
                    manual_question_id,
                    f"accepted {blank_key or 'answer'}",
                    chr(ord("A") + index),
                    blank_key,
                ),
            )

        for question_id in (mc_question_id, manual_question_id):
            cursor.execute(
                "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                (bank_id, question_id),
            )

        exam_question_ids = {}
        for number, (question_id, marks) in enumerate(
            ((mc_question_id, mc_marks), (manual_question_id, manual_marks)),
            start=1,
        ):
            cursor.execute(
                "INSERT INTO exam_question (exam_id, question_id, question_number, marks) "
                "VALUES (%s, %s, %s, %s) RETURNING exam_question_id",
                (exam_id, question_id, number, marks),
            )
            exam_question_ids[question_id] = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO exam_variant (exam_id, variant_label, status) "
            "VALUES (%s, '1', 'generated') RETURNING variant_id",
            (exam_id,),
        )
        variant_id = cursor.fetchone()[0]

        variant_question_ids = {}
        for question_id, exam_question_id in exam_question_ids.items():
            cursor.execute(
                "INSERT INTO variant_question (variant_id, exam_question_id, question_number) "
                "VALUES (%s, %s, %s) RETURNING variant_question_id",
                (variant_id, exam_question_id, 1 if question_id == mc_question_id else 2),
            )
            variant_question_ids[question_id] = cursor.fetchone()[0]

        for index, answer_option_id in enumerate(mc_option_ids):
            cursor.execute(
                "INSERT INTO variant_answer_option (variant_question_id, answer_option_id, option_label) "
                "VALUES (%s, %s, %s)",
                (variant_question_ids[mc_question_id], answer_option_id, "AB"[index]),
            )

        cursor.execute(
            "INSERT INTO result_upload (exam_id, uploaded_by_user_id, file_name, status) "
            "VALUES (%s, %s, 'grading.csv', 'processed') RETURNING upload_id",
            (exam_id, instructor_user),
        )
        upload_id = cursor.fetchone()[0]

        students = []
        for index in range(student_count):
            student_number = f"{suffix}{index:03d}"
            cursor.execute(
                "INSERT INTO student (student_number, first_name, last_name, email) "
                "VALUES (%s, %s, 'Tester', %s) RETURNING student_id",
                (student_number, f"Student{index}", f"s{student_number}@example.com"),
            )
            student_id = cursor.fetchone()[0]

            # Scanned question correct, hand-graded question imported unscored.
            cursor.execute(
                "INSERT INTO student_exam_result "
                "(upload_id, student_id, variant_id, total_score, percentage) "
                "VALUES (%s, %s, %s, %s, %s) RETURNING student_exam_result_id",
                (
                    upload_id,
                    student_id,
                    variant_id,
                    mc_marks,
                    round(mc_marks / total_marks * 100, 2),
                ),
            )
            student_exam_result_id = cursor.fetchone()[0]

            cursor.execute(
                "INSERT INTO student_question_response "
                "(student_exam_result_id, variant_question_id, is_correct, marks_awarded, grading_status) "
                "VALUES (%s, %s, TRUE, %s, 'auto')",
                (student_exam_result_id, variant_question_ids[mc_question_id], mc_marks),
            )
            cursor.execute(
                "INSERT INTO student_question_response "
                "(student_exam_result_id, variant_question_id, is_correct, marks_awarded, grading_status) "
                "VALUES (%s, %s, FALSE, 0, 'pending') RETURNING student_question_response_id",
                (student_exam_result_id, variant_question_ids[manual_question_id]),
            )
            response_id = cursor.fetchone()[0]

            students.append(
                {
                    "student_id": student_id,
                    "student_number": student_number,
                    "student_exam_result_id": student_exam_result_id,
                    "response_id": response_id,
                }
            )

    db_connection.commit()

    return {
        "exam_id": exam_id,
        "offering_id": offering_id,
        "manual_exam_question_id": exam_question_ids[manual_question_id],
        "mc_exam_question_id": exam_question_ids[mc_question_id],
        "manual_marks": manual_marks,
        "mc_marks": mc_marks,
        "total_marks": total_marks,
        "students": students,
    }


def _stored_score(db_connection, student_exam_result_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT total_score, percentage FROM student_exam_result "
            "WHERE student_exam_result_id = %s",
            (student_exam_result_id,),
        )
        total_score, percentage = cursor.fetchone()
    return float(total_score), float(percentage)


def _grant_ta(db_connection, offering_id, ta_user_id, instructor_user, **flags):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO offering_ta_assignment (
                offering_id, ta_user_id, assigned_by_user_id,
                can_view_results, can_view_analytics, can_grade
            )
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (offering_id, ta_user_id) DO UPDATE
            SET can_view_results = EXCLUDED.can_view_results,
                can_view_analytics = EXCLUDED.can_view_analytics,
                can_grade = EXCLUDED.can_grade
            """,
            (
                offering_id,
                ta_user_id,
                instructor_user,
                flags.get("can_view_results", False),
                flags.get("can_view_analytics", False),
                flags.get("can_grade", False),
            ),
        )
    db_connection.commit()


class TestGradingQueue:
    def test_queue_lists_only_hand_graded_questions(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user)
        headers = auth_headers(instructor_user)

        response = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/questions",
            headers=headers,
        )
        assert response.status_code == 200, response.text
        body = response.json()

        assert [q["exam_question_id"] for q in body["questions"]] == [
            exam["manual_exam_question_id"]
        ]
        question = body["questions"][0]
        assert question["awaiting_count"] == 3
        assert question["graded_count"] == 0
        assert question["status"] == "Not started"
        assert question["grader_progress"] == []

    def test_queue_counts_what_each_grader_has_done(
        self, api_client, db_connection, instructor_user
    ):
        """What replaced the reservation label.

        Nothing here blocks anyone. It is what two graders on one question use
        to divide the rest between them, which is the only coordination left
        now that nothing is locked.
        """
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=2)
        headers = auth_headers(instructor_user)

        responses = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"]

        api_client.put(
            f"/api/v1/grading/responses"
            f"/{responses[0]['student_question_response_id']}/marks",
            headers=headers,
            json={"marks": 2},
        )

        question = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/questions",
            headers=headers,
        ).json()["questions"][0]

        assert len(question["grader_progress"]) == 1
        assert question["grader_progress"][0]["graded_count"] == 1
        # A name, not an email address.
        assert "@" not in question["grader_progress"][0]["name"]
        assert question["awaiting_count"] == 1


class TestQuestionResponses:
    def test_opening_a_question_reserves_nothing(
        self, api_client, db_connection, instructor_user
    ):
        """Two graders may hold the same question and neither is turned away.

        Under the claim model the second request came back 409, and a grader
        who merely reloaded was locked out of their own work for an hour.
        """
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=3)
        headers = auth_headers(instructor_user)
        url = (
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses"
        )

        first = api_client.get(url, headers=headers)
        second = api_client.get(url, headers=headers)

        assert first.status_code == 200, first.text
        assert second.status_code == 200, second.text
        assert len(second.json()["responses"]) == 3

    def test_it_carries_the_accepted_answers_to_compare_against(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)

        body = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()

        assert body["accepted_answers"][0]["answers"] == ["accepted answer"]

    def test_a_graded_response_comes_back_with_the_grader_on_it(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=2)
        headers = auth_headers(instructor_user)
        url = (
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses"
        )

        response_id = api_client.get(url, headers=headers).json()["responses"][0][
            "student_question_response_id"
        ]
        api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 2},
        )

        reloaded = api_client.get(url, headers=headers).json()["responses"]
        graded = next(
            r for r in reloaded if r["student_question_response_id"] == response_id
        )
        assert graded["grading_status"] == "graded"
        assert graded["marks_awarded"] == 2.0
        assert graded["graded_by_name"]
        # Read by the browser as local time without an offset on it.
        assert datetime.fromisoformat(graded["graded_at"]).tzinfo is not None


class TestSaveResponse:
    def _responses(self, api_client, exam, headers):
        return api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"]

    def test_saving_one_response_leaves_the_rest_pending(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=3)
        headers = auth_headers(instructor_user)
        responses = self._responses(api_client, exam, headers)
        response_id = responses[0]["student_question_response_id"]

        saved = api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 2},
        )
        assert saved.status_code == 200, saved.text
        body = saved.json()
        assert body["marks_awarded"] == 2.0
        assert body["graded_count"] == 1
        assert body["awaiting_count"] == 2
        assert body["is_fully_graded"] is False

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT grading_status FROM student_question_response "
                "WHERE student_question_response_id = ANY(%s)",
                ([r["student_question_response_id"] for r in responses[1:]],),
            )
            assert [row[0] for row in cursor.fetchall()] == ["pending", "pending"]

    def test_it_rewrites_the_stored_score(
        self, api_client, db_connection, instructor_user
    ):
        """Analytics and grade exports read the stored total, not a live sum."""
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)
        response_id = self._responses(api_client, exam, headers)[0][
            "student_question_response_id"
        ]

        api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 2},
        )

        student = exam["students"][0]
        assert _stored_score(db_connection, student["student_exam_result_id"]) == (
            4.0,
            66.67,
        )

    def test_saving_the_same_values_twice_adds_no_history_row(
        self, api_client, db_connection, instructor_user
    ):
        """A grader moving back over their own rows is not a change."""
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)
        response_id = self._responses(api_client, exam, headers)[0][
            "student_question_response_id"
        ]
        url = f"/api/v1/grading/responses/{response_id}/marks"

        first = api_client.put(url, headers=headers, json={"marks": 2})
        second = api_client.put(url, headers=headers, json={"marks": 2})

        assert first.status_code == 200, first.text
        assert second.status_code == 200, second.text

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT COUNT(*) FROM student_response_grade_history "
                "WHERE student_question_response_id = %s",
                (response_id,),
            )
            assert cursor.fetchone()[0] == 0

    def test_the_same_grader_may_correct_their_own_entry(
        self, api_client, db_connection, instructor_user
    ):
        """And it is recorded, the same as anybody else's correction.

        A mark that was recorded and is now different has moved, whoever moved
        it. What the history answers months later is that the student's mark
        changed, when, and by whom -- not whether the two graders were the
        same person.
        """
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)
        response_id = self._responses(api_client, exam, headers)[0][
            "student_question_response_id"
        ]
        url = f"/api/v1/grading/responses/{response_id}/marks"

        api_client.put(url, headers=headers, json={"marks": 2})
        corrected = api_client.put(url, headers=headers, json={"marks": 1})

        assert corrected.status_code == 200, corrected.text
        assert corrected.json()["marks_awarded"] == 1.0

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT previous_marks, new_marks FROM "
                "student_response_grade_history "
                "WHERE student_question_response_id = %s",
                (response_id,),
            )
            rows = cursor.fetchall()

        assert len(rows) == 1
        assert float(rows[0][0]) == 2.0
        assert float(rows[0][1]) == 1.0

    def test_another_grader_may_change_it_and_the_change_is_recorded(
        self, api_client, db_connection, instructor_user, ta_user
    ):
        """The rule that replaced the lock.

        Nobody is stopped from changing a mark somebody else entered: two
        people splitting a question is the ordinary case, and the one who
        spots a slip in the other's row is the one who should be able to fix
        it. What keeps that answerable is the history row, not a refusal.
        """
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)
        _grant_ta(
            db_connection,
            exam["offering_id"],
            ta_user,
            instructor_user,
            can_grade=True,
        )

        response_id = self._responses(api_client, exam, headers)[0][
            "student_question_response_id"
        ]
        url = f"/api/v1/grading/responses/{response_id}/marks"
        api_client.put(url, headers=headers, json={"marks": 2})

        changed = api_client.put(
            url, headers=auth_headers(ta_user), json={"marks": 0}
        )

        assert changed.status_code == 200, changed.text
        assert changed.json()["marks_awarded"] == 0.0

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT marks_awarded FROM student_question_response "
                "WHERE student_question_response_id = %s",
                (response_id,),
            )
            assert float(cursor.fetchone()[0]) == 0.0

            # No reason: that is what separates a grid change from a Regrade,
            # which asks for one. Everything needed to answer for the change
            # months later is here without it.
            cursor.execute(
                "SELECT previous_marks, new_marks, reason, changed_by_user_id "
                "FROM student_response_grade_history "
                "WHERE student_question_response_id = %s",
                (response_id,),
            )
            rows = cursor.fetchall()

        assert len(rows) == 1
        previous_marks, new_marks, reason, changed_by = rows[0]
        assert float(previous_marks) == 2.0
        assert float(new_marks) == 0.0
        assert reason is None
        assert changed_by == ta_user

    def test_marks_above_the_question_total_are_rejected(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)
        response_id = self._responses(api_client, exam, headers)[0][
            "student_question_response_id"
        ]

        rejected = api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 99},
        )
        assert rejected.status_code == 400, rejected.text


class TestFillInTheBlankMarks:
    def _response_id(self, api_client, exam, headers):
        return api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"][0]["student_question_response_id"]

    def test_blank_marks_add_up_to_the_response_total(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(
            db_connection,
            instructor_user,
            student_count=1,
            question_type="cloze",
            blank_keys=("a", "b"),
        )
        headers = auth_headers(instructor_user)
        response_id = self._response_id(api_client, exam, headers)

        saved = api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={
                "blanks": [
                    {"blank_key": "a", "marks": 1},
                    {"blank_key": "b", "marks": 2.5},
                ]
            },
        )
        assert saved.status_code == 200, saved.text

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT marks_awarded FROM student_question_response "
                "WHERE student_question_response_id = %s",
                (response_id,),
            )
            assert float(cursor.fetchone()[0]) == 3.5
            cursor.execute(
                "SELECT blank_key, marks_awarded FROM student_response_blank "
                "WHERE student_question_response_id = %s ORDER BY blank_key",
                (response_id,),
            )
            assert [(key, float(marks)) for key, marks in cursor.fetchall()] == [
                ("a", 1.0),
                ("b", 2.5),
            ]

    def test_a_blank_graded_incorrect_is_stored_as_zero(
        self, api_client, db_connection, instructor_user
    ):
        """Zero is sent rather than left out, so the breakdown stays complete."""
        exam = _seed_graded_exam(
            db_connection,
            instructor_user,
            student_count=1,
            question_type="cloze",
            blank_keys=("a", "b"),
        )
        headers = auth_headers(instructor_user)
        response_id = self._response_id(api_client, exam, headers)

        api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={
                "blanks": [
                    {"blank_key": "a", "marks": 2},
                    {"blank_key": "b", "marks": 0},
                ]
            },
        )

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT blank_key, marks_awarded FROM student_response_blank "
                "WHERE student_question_response_id = %s ORDER BY blank_key",
                (response_id,),
            )
            assert [(key, float(marks)) for key, marks in cursor.fetchall()] == [
                ("a", 2.0),
                ("b", 0.0),
            ]

    def test_blank_marks_over_the_question_total_are_rejected(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(
            db_connection,
            instructor_user,
            student_count=1,
            question_type="cloze",
            blank_keys=("a", "b"),
        )
        headers = auth_headers(instructor_user)
        response_id = self._response_id(api_client, exam, headers)

        rejected = api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={
                "blanks": [
                    {"blank_key": "a", "marks": 3},
                    {"blank_key": "b", "marks": 3},
                ]
            },
        )
        assert rejected.status_code == 400, rejected.text

    def test_an_unknown_blank_is_rejected(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(
            db_connection,
            instructor_user,
            student_count=1,
            question_type="cloze",
            blank_keys=("a", "b"),
        )
        headers = auth_headers(instructor_user)
        response_id = self._response_id(api_client, exam, headers)

        rejected = api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"blanks": [{"blank_key": "z", "marks": 1}]},
        )
        assert rejected.status_code == 400, rejected.text


class TestRecordRemaining:
    def test_instructor_can_close_out_ungraded_responses(
        self, api_client, db_connection, instructor_user
    ):
        """Without this a blank paper keeps the question out of statistics."""
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=3)
        headers = auth_headers(instructor_user)

        settled = api_client.post(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/record-remaining",
            headers=headers,
            json={"confirm": True},
        )
        assert settled.status_code == 200, settled.text
        body = settled.json()
        assert body["awaiting_count"] == 0
        assert body["is_fully_graded"] is True

        for student in exam["students"]:
            assert _stored_score(db_connection, student["student_exam_result_id"]) == (
                2.0,
                33.33,
            )

    def test_it_leaves_an_already_graded_response_alone(
        self, api_client, db_connection, instructor_user
    ):
        """It settles what nobody graded, not what somebody did."""
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=3)
        headers = auth_headers(instructor_user)

        response_id = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"][0]["student_question_response_id"]
        api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 4},
        )

        settled = api_client.post(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/record-remaining",
            headers=headers,
            json={"confirm": True},
        )
        assert settled.status_code == 200, settled.text
        assert settled.json()["awaiting_count"] == 0

        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT marks_awarded FROM student_question_response "
                "WHERE student_question_response_id = %s",
                (response_id,),
            )
            assert float(cursor.fetchone()[0]) == 4.0


class TestRegrade:
    def _graded_response(self, api_client, db_connection, instructor_user, marks=3):
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)

        response_id = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"][0]["student_question_response_id"]

        api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": marks},
        )
        return exam, headers, response_id

    def test_regrade_updates_the_mark_and_appends_history(
        self, api_client, db_connection, instructor_user
    ):
        exam, headers, response_id = self._graded_response(
            api_client, db_connection, instructor_user, marks=3
        )

        regraded = api_client.patch(
            f"/api/v1/grading/responses/{response_id}",
            headers=headers,
            json={"marks": 4, "reason": "Second reader agreed with the appeal."},
        )
        assert regraded.status_code == 200, regraded.text

        student = exam["students"][0]
        assert _stored_score(db_connection, student["student_exam_result_id"]) == (6.0, 100.0)

        history = api_client.get(
            f"/api/v1/grading/responses/{response_id}/history",
            headers=headers,
        )
        assert history.status_code == 200, history.text
        entries = history.json()["entries"]
        assert len(entries) == 1
        assert entries[0]["previous_marks"] == 3.0
        assert entries[0]["new_marks"] == 4.0
        assert entries[0]["reason"] == "Second reader agreed with the appeal."
        # A name reads better than an address in the history table; the email
        # snapshot stays so the row survives the account being removed.
        assert entries[0]["changed_by_name"]
        assert entries[0]["changed_by_email"] is not None

    def test_a_first_grade_entered_through_regrade_records_no_change(
        self, api_client, db_connection, instructor_user
    ):
        """Regrade is reachable for a response nobody has graded yet.

        The search lists it and Regrade is the button beside it. Writing that
        as a change put "0 to 3" against a student who had never scored 0, in a
        history whose contract is that a first grade is not a change.
        """
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)

        response_id = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"][0]["student_question_response_id"]

        regraded = api_client.patch(
            f"/api/v1/grading/responses/{response_id}",
            headers=headers,
            json={"marks": 3, "reason": "Graded from the search screen."},
        )
        assert regraded.status_code == 200, regraded.text

        history = api_client.get(
            f"/api/v1/grading/responses/{response_id}/history",
            headers=headers,
        )
        assert history.status_code == 200, history.text
        assert history.json()["entries"] == []

    def test_feedback_can_be_cleared_again(
        self, api_client, db_connection, instructor_user
    ):
        """An empty box means no feedback, not "leave what is there".

        The grid puts the feedback box in every payload and sends null for an
        empty one, so treating null as "unchanged" left a comment with no way
        to take it back: it was cleared, saved, and came back on the next load.
        """
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)

        response_id = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"][0]["student_question_response_id"]

        api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 3, "grader_comment": "Check the units."},
        )
        cleared = api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 3, "grader_comment": None},
        )
        assert cleared.status_code == 200, cleared.text

        reloaded = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"][0]
        assert reloaded["grader_comment"] is None

    def test_exam_grade_history_lists_a_change_without_knowing_the_student(
        self, api_client, db_connection, instructor_user
    ):
        """The lookup the per-response history could not answer.

        A change could only be reached by searching for the student it was made
        against, so a change nobody remembered making was not findable.
        """
        exam, headers, response_id = self._graded_response(
            api_client, db_connection, instructor_user, marks=3
        )
        api_client.patch(
            f"/api/v1/grading/responses/{response_id}",
            headers=headers,
            json={"marks": 4, "reason": "Second reader agreed with the appeal."},
        )

        listed = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/grade-history",
            headers=headers,
        )
        assert listed.status_code == 200, listed.text
        body = listed.json()
        assert body["total"] == 1
        entry = body["entries"][0]
        assert entry["student_question_response_id"] == response_id
        assert entry["exam_question_id"] == exam["manual_exam_question_id"]
        assert entry["previous_marks"] == 3.0
        assert entry["new_marks"] == 4.0
        assert entry["reason"] == "Second reader agreed with the appeal."
        # Enough to read the row out of context, which the per-response
        # history does not have to carry.
        assert entry["student_number"]
        assert entry["question_number"] is not None
        # A timestamp without an offset is read by the browser as local time.
        # Serialised as "Z" rather than "+00:00", which Date() reads the same.
        assert datetime.fromisoformat(entry["changed_at"]).tzinfo is not None

    def test_exam_grade_history_narrows_to_one_question(
        self, api_client, db_connection, instructor_user
    ):
        exam, headers, response_id = self._graded_response(
            api_client, db_connection, instructor_user, marks=3
        )
        api_client.patch(
            f"/api/v1/grading/responses/{response_id}",
            headers=headers,
            json={"marks": 4, "reason": "Second reader agreed with the appeal."},
        )

        matching = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/grade-history",
            headers=headers,
            params={"exam_question_id": exam["manual_exam_question_id"]},
        )
        assert matching.status_code == 200, matching.text
        assert matching.json()["total"] == 1

        other = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/grade-history",
            headers=headers,
            params={"exam_question_id": exam["manual_exam_question_id"] + 9999},
        )
        assert other.status_code == 200, other.text
        assert other.json()["total"] == 0
        assert other.json()["entries"] == []

    def test_exam_grade_history_is_empty_before_anything_is_regraded(
        self, api_client, db_connection, instructor_user
    ):
        """A first grade is not a change, so grading alone leaves this empty."""
        exam, headers, _ = self._graded_response(
            api_client, db_connection, instructor_user, marks=3
        )

        listed = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/grade-history",
            headers=headers,
        )
        assert listed.status_code == 200, listed.text
        assert listed.json()["total"] == 0
        assert listed.json()["entries"] == []

    def test_regrade_without_a_reason_is_rejected(
        self, api_client, db_connection, instructor_user
    ):
        _, headers, response_id = self._graded_response(
            api_client, db_connection, instructor_user
        )

        rejected = api_client.patch(
            f"/api/v1/grading/responses/{response_id}",
            headers=headers,
            json={"marks": 1},
        )
        assert rejected.status_code == 422

    def test_response_search_finds_a_student_by_number(
        self, api_client, db_connection, instructor_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=2)
        headers = auth_headers(instructor_user)
        wanted = exam["students"][0]

        found = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/responses",
            headers=headers,
            params={"search": wanted["student_number"]},
        )
        assert found.status_code == 200, found.text
        body = found.json()
        assert [row["student_number"] for row in body] == [wanted["student_number"]]
        # Only the hand-graded question is gradable, so the scanned one is absent.
        assert [row["exam_question_id"] for row in body] == [
            exam["manual_exam_question_id"]
        ]
        # Carried on the regrade path too, so a single-student review applies
        # the same standard as the batch screen.
        assert body[0]["accepted_answers"] == [
            {"blank_key": None, "answers": ["accepted answer"]}
        ]


class TestGradingPermissions:
    def test_a_ta_without_can_grade_cannot_open_the_queue(
        self, api_client, db_connection, instructor_user, ta_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user)
        _grant_ta(
            db_connection,
            exam["offering_id"],
            ta_user,
            instructor_user,
            can_view_results=True,
            can_view_analytics=True,
            can_grade=False,
        )

        response = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}/questions",
            headers=auth_headers(ta_user, role="ta"),
        )
        assert response.status_code == 404

    def test_a_ta_with_can_grade_can_open_a_question_and_save(
        self, api_client, db_connection, instructor_user, ta_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        _grant_ta(
            db_connection,
            exam["offering_id"],
            ta_user,
            instructor_user,
            can_view_results=True,
            can_grade=True,
        )
        headers = auth_headers(ta_user, role="ta")

        opened = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        )
        assert opened.status_code == 200, opened.text

        saved = api_client.put(
            f"/api/v1/grading/responses"
            f"/{opened.json()['responses'][0]['student_question_response_id']}/marks",
            headers=headers,
            json={"marks": 2},
        )
        assert saved.status_code == 200, saved.text

    def test_a_ta_cannot_close_out_other_peoples_work(
        self, api_client, db_connection, instructor_user, ta_user
    ):
        exam = _seed_graded_exam(db_connection, instructor_user)
        _grant_ta(
            db_connection,
            exam["offering_id"],
            ta_user,
            instructor_user,
            can_view_results=True,
            can_grade=True,
        )

        response = api_client.post(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/record-remaining",
            headers=auth_headers(ta_user, role="ta"),
            json={"confirm": True},
        )
        assert response.status_code == 403


class TestGradingFeedsAnalytics:
    def test_a_question_enters_the_summary_once_grading_finishes(
        self, api_client, db_connection, instructor_user
    ):
        """The gate from PR4, driven by the grading endpoints rather than SQL."""
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=2)
        headers = auth_headers(instructor_user)
        summary_url = f"/api/v1/analysis/exams/{exam['exam_id']}/summary"

        before = api_client.get(summary_url, headers=headers).json()
        assert before["questions_awaiting_grading"] == 1
        assert before["responses_awaiting_grading"] == 2
        manual_before = next(
            q
            for q in before["questions"]
            if q["exam_question_id"] == exam["manual_exam_question_id"]
        )
        assert manual_before["is_fully_graded"] is False
        assert manual_before["difficulty"] is None

        api_client.post(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/record-remaining",
            headers=headers,
            json={"confirm": True},
        )

        after = api_client.get(summary_url, headers=headers).json()
        assert after["questions_awaiting_grading"] == 0
        assert after["responses_awaiting_grading"] == 0
        manual_after = next(
            q
            for q in after["questions"]
            if q["exam_question_id"] == exam["manual_exam_question_id"]
        )
        assert manual_after["is_fully_graded"] is True
        assert manual_after["difficulty"] == 0.0


class TestTimestampsSurviveTheTrip:
    def test_a_saved_grade_carries_an_offset(
        self, api_client, db_connection, instructor_user
    ):
        """
        The columns are timestamp without time zone holding UTC. A naive
        timestamp in JSON is read as local time by the browser's Date(), which
        under the old claim model turned a sixty-minute reservation into "480
        minutes remaining" for a grader seven hours behind UTC. The reservation
        is gone; graded_at goes to the browser in its place and has the same
        hazard.
        """
        exam = _seed_graded_exam(db_connection, instructor_user, student_count=1)
        headers = auth_headers(instructor_user)

        response_id = api_client.get(
            f"/api/v1/grading/exams/{exam['exam_id']}"
            f"/questions/{exam['manual_exam_question_id']}/responses",
            headers=headers,
        ).json()["responses"][0]["student_question_response_id"]

        saved = api_client.put(
            f"/api/v1/grading/responses/{response_id}/marks",
            headers=headers,
            json={"marks": 2},
        )
        assert saved.status_code == 200, saved.text

        graded_at = datetime.fromisoformat(saved.json()["graded_at"])
        assert graded_at.tzinfo is not None, "graded_at has no offset"
        assert abs(
            (graded_at - datetime.now(timezone.utc)).total_seconds()
        ) < 300

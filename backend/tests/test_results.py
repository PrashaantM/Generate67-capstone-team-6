# backend/tests/test_results.py

from multiprocessing import pool
import os
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.results import router


SECRET_KEY = os.environ["JWT_SECRET_KEY"]


def detail_message(response):
    detail = response.json()["detail"]
    if isinstance(detail, dict):
        return detail.get("message", "")
    return detail


def detail_summary(response):
    detail = response.json()["detail"]
    if isinstance(detail, dict):
        return detail.get("validation_summary")
    return None


@asynccontextmanager
async def fake_transaction():
    yield


class FakePool:
    def __init__(
        self,
        *,
        total_marks=2,
        question_count=2,
        question_marks=2,
        answer_mappings=None,
        exam_status="ready",
        offering_status="active",
        course_status="active",
    ):
        self.total_marks = total_marks
        self.question_count = question_count
        self.question_marks = question_marks
        self.exam_status = exam_status
        self.offering_status = offering_status
        self.course_status = course_status
        self.label_match_count = 1
        self.resolved_variant_id = 1
        self.explicit_variant_id = None
        self.calls = []
        self.result_inserts = []
        self.response_inserts = []
        self.response_grading_statuses = []
        self.selected_option_inserts = []
        self.result_updates = []
        self.answer_mappings = answer_mappings or {
            (1, 1, "A"): {
                "variant_question_id": 101,
                "variant_answer_option_id": 1001,
                "is_correct": True,
                "marks": 1,
            },
            (1, 1, "B"): {
                "variant_question_id": 101,
                "variant_answer_option_id": 1002,
                "is_correct": False,
                "marks": 1,
            },
            (1, 2, "A"): {
                "variant_question_id": 102,
                "variant_answer_option_id": 1003,
                "is_correct": True,
                "marks": 1,
            },
            (1, 2, "B"): {
                "variant_question_id": 102,
                "variant_answer_option_id": 1004,
                "is_correct": False,
                "marks": 1,
            },
            (2, 1, "B"): {
                "variant_question_id": 201,
                "variant_answer_option_id": 2001,
                "is_correct": True,
                "marks": 1,
            },
            (2, 1, "A"): {
                "variant_question_id": 201,
                "variant_answer_option_id": 2002,
                "is_correct": False,
                "marks": 1,
            },
            (2, 2, "C"): {
                "variant_question_id": 202,
                "variant_answer_option_id": 2003,
                "is_correct": True,
                "marks": 1,
            },
            (2, 2, "A"): {
                "variant_question_id": 202,
                "variant_answer_option_id": 2004,
                "is_correct": False,
                "marks": 1,
            },
        }
        for answer in self.answer_mappings.values():
            answer.setdefault("grading_mode", "all_or_nothing")
            # Machine-scored unless a test says otherwise. Manually graded
            # types are imported unscored, so they never take the label
            # comparison path these mappings describe.
            answer.setdefault("question_type", "mc")

        self.upload_history = [
            {
                "upload_id": 3,
                "file_name": "c.csv",
                "status": "processed",
                "upload_date": datetime(2026, 1, 3),
            },
            {
                "upload_id": 2,
                "file_name": "b.csv",
                "status": "failed",
                "upload_date": datetime(2026, 1, 2),
            },
            {
                "upload_id": 1,
                "file_name": "a.csv",
                "status": "processed",
                "upload_date": datetime(2026, 1, 1),
            },
        ]

    def transaction(self):
        return fake_transaction()

    async def execute(self, query, *args):
        self.calls.append((query, args))

        if "INSERT INTO student_response_selected_option" in query:
            # Batched: args are (response_ids[], option_ids[]) from a single
            # UNNEST-based INSERT. Unzip into the same list-of-pairs shape
            # the per-row INSERT used to produce, one pair per call.
            response_ids, option_ids = args
            for response_id, option_id in zip(response_ids, option_ids):
                self.selected_option_inserts.append((response_id, option_id))

        return "INSERT 0 1"

    async def fetchval(self, query, *args):
        self.calls.append((query, args))

        if "COUNT(*)" in query and "FROM exam_variant" in query:
            variant_label = args[1]
            if variant_label == "999":
                return 0
            if variant_label == "1" and self.label_match_count > 1:
                return self.label_match_count
            return 1

        return None

    def _answer_rows(
        self,
        variant_id,
        question_number,
    ):
        mapped_variant = variant_id if variant_id in {1, 2} else 1

        return [
            {
                **row,
                "option_label": option_label,
            }
            for (
                candidate_variant,
                candidate_question,
                option_label,
            ), row in self.answer_mappings.items()
            if candidate_variant == mapped_variant
            and candidate_question == question_number
        ]
    
    async def fetchrow(self, query, *args):
        self.calls.append((query, args))

        if "FROM exam e" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
            if args[0] == 404:
                return None

            return {
                "exam_id": args[0],
                "offering_id": 10,
                "exam_title": "Midterm 1",
                "exam_status": self.exam_status,
                "offering_status": self.offering_status,
                "course_status": self.course_status,
            }

        if (
            "COUNT(eq.exam_question_id)" in query
            and "SUM(eq.marks)" in query
        ):
            return {
                "total_marks": self.total_marks,
                "question_count": self.question_count,
                "question_marks": self.question_marks,
            }

        if "INSERT INTO result_upload" in query:
            return {"upload_id": 1, "status": "uploaded"}

        if "FROM exam_variant" in query:
            if "generation_id = $2" in query:
                generation_id = args[1]
                if generation_id == 99:
                    return None

                resolved_variant_id = 10 + generation_id
                self.explicit_variant_id = resolved_variant_id
                return {"variant_id": resolved_variant_id}

            if "variant_id = $1" in query and "exam_id = $2" in query:
                variant_id = args[0]
                if variant_id == 999:
                    return None

                self.explicit_variant_id = variant_id
                return {
                    "variant_id": variant_id,
                    "variant_label": "1",
                    "generation_id": 2,
                }

            if "variant_label = $2" in query:
                variant_label = args[1]
                if variant_label == "999":
                    return None

                resolved_variant_id = (
                    self.resolved_variant_id
                    if variant_label == "1"
                    else 2
                )
                self.explicit_variant_id = None
                return {"variant_id": resolved_variant_id}

        if "FROM offering_roster r" in query:
            student_number = args[1]

            if student_number == "99999999":
                return None

            student_ids = {
                "100001": 1,
                "100002": 2,
                "100999": 999,
            }

            return {
                "student_id": student_ids.get(student_number, 2),
                "student_number": student_number,
                "first_name": "Asha",
                "last_name": "Patel",
                "email": (
                    "asha@example.com"
                    if student_number == "100001"
                    else (
                        "existing@example.com"
                        if student_number == "100999"
                        else "noah@example.com"
                    )
                ),
            }

        if (
            "FROM student_exam_result ser" in query
            and "JOIN result_upload ru" in query
            and "LIMIT 1" in query
        ):
            student_id = args[1]
            if student_id == 999:
                return {"student_exam_result_id": 77}
            return None

        if "UPDATE result_upload" in query:
            if "'failed'" in query:
                return {"upload_id": args[0]}
            return {"status": "processed"}

        return None

    async def fetch(self, query, *args):
        self.calls.append((query, args))

        if "FROM result_upload" in query:
            return self.upload_history

        if (
            "FROM variant_question" in query
            and "variant_answer_option" in query
        ):
            return self._answer_rows(args[0], args[1])

        if "INSERT INTO student_exam_result" in query:
            # Batched: one UNNEST-based INSERT covers every student row.
            # Unzip back into the same per-row args tuple
            # (upload_id, student_id, variant_id, total_score, percentage)
            # the old single-row INSERT used to record, so existing
            # assertions against result_inserts/result_updates still hold.
            upload_id, student_ids, variant_ids, total_scores, percentages = args
            rows = []
            for student_id, variant_id, total_score, percentage in zip(
                student_ids, variant_ids, total_scores, percentages
            ):
                self.result_inserts.append(
                    (upload_id, student_id, variant_id, total_score, percentage)
                )
                student_exam_result_id = len(self.result_inserts)
                # total_score/percentage are now written as part of this
                # INSERT instead of a later UPDATE — result_updates keeps
                # recording the final persisted (total_score, percentage,
                # student_exam_result_id) so tests can assert on it either way.
                self.result_updates.append(
                    (total_score, percentage, student_exam_result_id)
                )
                rows.append(
                    {
                        "student_exam_result_id": student_exam_result_id,
                        "student_id": student_id,
                    }
                )
            return self._order_returned_rows(rows)

        if "INSERT INTO student_question_response" in query:
            # Batched equivalent of the old per-row
            # (student_exam_result_id, variant_question_id, is_correct,
            # marks_awarded) INSERT.
            (
                exam_result_ids,
                variant_question_ids,
                is_corrects,
                marks_awarded_list,
                grading_statuses,
            ) = args
            rows = []
            # grading_status is recorded alongside rather than inside
            # response_inserts so the existing 4-tuple assertions keep working.
            self.response_grading_statuses.extend(grading_statuses)
            for exam_result_id, variant_question_id, is_correct, marks_awarded in zip(
                exam_result_ids, variant_question_ids, is_corrects, marks_awarded_list
            ):
                self.response_inserts.append(
                    (exam_result_id, variant_question_id, is_correct, marks_awarded)
                )
                rows.append(
                    {
                        "student_question_response_id": len(
                            self.response_inserts
                        ),
                        "student_exam_result_id": exam_result_id,
                        "variant_question_id": variant_question_id,
                    }
                )
            return self._order_returned_rows(rows)

        return []

    def _order_returned_rows(self, rows):
        """
        Hook for RETURNING-order tests: the base FakePool preserves
        insertion order (matching real Postgres's typical, but NOT
        guaranteed, behavior for this query shape) so unrelated tests keep
        their straightforward assertions. Subclasses override this to
        return rows in some other order, proving the router's correlation
        logic reads RETURNING by key (student_id;
        (student_exam_result_id, variant_question_id)) rather than by
        position -- see test_upload_results_is_correct_when_returning_rows_
        are_reordered below.
        """
        return rows

def get_test_app(fake_pool=None):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    pool = fake_pool or FakePool()

    async def override_get_db():
        return pool

    app.dependency_overrides[get_db] = override_get_db
    return app


def make_token(role="instructor"):
    return jwt.encode(
        {
            "sub": "1",
            "firstName": "Khushi",
            "lastName": "Kishan",
            "role": role,
        },
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers(role="instructor"):
    return {"Authorization": f"Bearer {make_token(role)}"}


class TestResultUpload:
    def setup_method(self):
        self.pool = FakePool()
        self.client = TestClient(get_test_app(self.pool))

    def test_upload_results_processes_valid_csv(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
            "100002,Noah,Lee,noah@example.com,2,A,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        body = response.json()

        assert body["exam_id"] == 1
        assert body["upload_id"] == 1
        assert body["file_name"] == "results.csv"
        assert body["status"] == "processed"
        assert body["students_imported"] == 2
        assert body["responses_imported"] == 4
        assert body["analyze_url"] == "/exams/1/analysis"
        assert body["validation_summary"]["rows_total"] == 2
        assert body["validation_summary"]["rows_accepted"] == 2
        assert body["validation_summary"]["rows_rejected"] == 0
        assert body["validation_summary"]["warning_count"] == 0
        assert body["validation_summary"]["error_count"] == 0
        assert body["validation_summary"]["issues"] == []

        queries = [query for query, _args in self.pool.calls]
        lock_index = next(
            index for index, query in enumerate(queries) if "FOR UPDATE" in query
        )
        upload_insert_index = next(
            index
            for index, query in enumerate(queries)
            if "INSERT INTO result_upload" in query
        )
        result_insert_index = next(
            index
            for index, query in enumerate(queries)
            if "INSERT INTO student_exam_result" in query
        )
        assert lock_index < upload_insert_index < result_insert_index

    def test_upload_results_moves_a_ready_exam_to_analytics_available(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

        status_update = next(
            (query, args)
            for query, args in self.pool.calls
            if "UPDATE exam" in query
        )
        query, args = status_update
        assert "SET status = 'analytics_available'" in query
        assert "status = 'ready'" in query
        assert args == (1,)

    def test_upload_results_invalidates_stale_analytics_cache(self):
        """A successful upload must delete any existing exam_analytics_cache
        row (not just enqueue a refresh) so a request landing before the
        worker's next poll tick recomputes live instead of serving
        pre-upload numbers -- see delete_exam_results, which does the same
        on the deletion path.

        The queue insert must happen before the cache delete: the worker's
        compute_analytics claims a queue row before it can touch the cache
        row (it has to know the exam_id first), so its lock order is fixed
        as queue-then-cache. Matching that order here (instead of the more
        narratively obvious cache-then-queue) avoids a lock-order deadlock
        against a concurrent worker claim for the same exam."""
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

        queries = [query for query, _args in self.pool.calls]

        queue_insert_index = next(
            index
            for index, query in enumerate(queries)
            if "INSERT INTO analytics_refresh_queue" in query
        )
        cache_delete_index = next(
            index
            for index, query in enumerate(queries)
            if "DELETE FROM exam_analytics_cache" in query
        )
        assert queue_insert_index < cache_delete_index

        cache_delete_call = next(
            (query, args)
            for query, args in self.pool.calls
            if "DELETE FROM exam_analytics_cache" in query
        )
        _, args = cache_delete_call
        assert args == (1,)

    def test_upload_results_accepts_upload_for_analytics_available_exam(self):
        client = TestClient(get_test_app(FakePool(exam_status="analytics_available")))
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

    def test_upload_results_rejects_draft_exam(self):
        client = TestClient(get_test_app(FakePool(exam_status="draft")))
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 409
        assert response.json()["detail"] == "Results can only be uploaded for a ready exam."

    def test_upload_results_rejects_archived_exam(self):
        client = TestClient(get_test_app(FakePool(exam_status="archived")))
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 409
        assert response.json()["detail"] == "Results cannot be uploaded for an archived exam."

    def test_upload_results_accepts_variant_id_column(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,variant_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,42,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert response.json()["students_imported"] == 1

    def test_upload_results_accepts_consistent_variant_and_generation_ids(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,"
            "variant_id,generation_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,42,2,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert response.json()["students_imported"] == 1

    def test_upload_results_rejects_variant_id_with_wrong_label(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,variant_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,2,42,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "Row 2: Variant id 42 belongs to variant label 1, not 2."
        )
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "variant_mismatch"

    def test_upload_results_rejects_variant_id_with_wrong_generation(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,"
            "variant_id,generation_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,42,3,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "Row 2: Variant id 42 belongs to generation 2, not 3."
        )
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "variant_mismatch"

    def test_upload_results_accepts_generation_id_column(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,generation_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,2,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert response.json()["students_imported"] == 1

    def test_upload_results_rejects_ambiguous_variant_label(self):
        self.pool.label_match_count = 2
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        message = detail_message(response)
        assert message.startswith("Row 2:")
        assert "matches 2 generations" in message
        assert "generation_id or variant_id" in message

    def test_upload_results_rejects_unknown_generation(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,generation_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,99,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "does not exist for generation 99" in detail_message(response)

    def test_upload_results_rejects_unknown_variant_id(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,variant_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,999,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "Variant id 999 does not exist" in detail_message(response)

    def test_upload_results_rejects_invalid_generation_id(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,generation_id,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,abc,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "generation_id must be a positive integer" in detail_message(response)
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "invalid_identifier"
        assert summary["issues"][0]["row"] == 2

    def test_upload_results_marks_upload_failed_on_error(self):
        pool = FakePool()
        client = TestClient(get_test_app(fake_pool=pool))

        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,999,A,B\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert any(
            "UPDATE result_upload" in query and "'failed'" in query
            for query, _ in pool.calls
        )

    def test_upload_results_rejects_non_csv_file(self):
        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.txt", "hello", "text/plain")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "Only CSV files are supported."

    def test_upload_results_rejects_missing_required_columns(self):
        csv_data = (
            "student_number,first_name,last_name,email,q1\n"
            "100001,Asha,Patel,asha@example.com,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        body = response.json()
        assert set(body) == {"detail"}
        assert isinstance(body["detail"], dict)
        assert detail_message(response).startswith("CSV missing required columns:")
        assert "variant_label" in detail_message(response)
        summary = detail_summary(response)
        assert summary is not None
        assert summary["error_count"] >= 1
        assert summary["rows_accepted"] == 0

    def test_upload_results_rejects_invalid_utf8(self):
        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", b"\xff\xfe\x00", "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "CSV file is not valid UTF-8."

    def test_upload_results_rejects_empty_csv(self):
        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", "", "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "CSV is missing headers."

    def test_upload_results_rejects_no_student_rows(self):
        csv_data = "student_number,first_name,last_name,email,variant_label,q1\n"

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "CSV file has no student rows."

    def test_upload_results_rejects_blank_required_row_value(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,,Patel,asha@example.com,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "Row 2: Missing required field: first_name."

    def test_upload_results_rejects_invalid_email(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,not-an-email,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "Row 2: Invalid email address."

    def test_upload_results_accepts_blank_answer_as_zero_marks(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["students_imported"] == 1
        assert body["responses_imported"] == 2

    def test_upload_results_rejects_duplicate_normalized_headers(self):
        csv_data = (
            "student_number, Student_Number,first_name,last_name,"
            "email,variant_label,q1\n"
            "100001,100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "CSV contains duplicate columns: student_number"
        )

    def test_upload_results_rejects_unexpected_column(self):
        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,notes,q1\n"
            "100001,Asha,Patel,asha@example.com,1,hello,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "CSV contains unexpected columns: notes"
        )

    def test_upload_results_rejects_noncontiguous_question_columns(self):
        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q3\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "Question columns must be contiguous and start at q1. "
            "Received: q1, q3."
        )

    def test_upload_results_rejects_duplicate_student_number(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
            "100001,Asha,Patel,asha@example.com,2,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "Row 3: Duplicate student_number 100001 in this upload."
        )

    def test_upload_results_rejects_row_with_extra_values(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A,unexpected\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "Row 2: CSV row contains more values than the header defines."
        )

    def test_upload_results_persists_csv_variant_and_scores(self):
        pool = FakePool()
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

        assert len(pool.result_inserts) == 1
        result_insert = pool.result_inserts[0]

        assert result_insert[1] == 1
        assert result_insert[2] == 1

        assert len(pool.response_inserts) == 2

        saved_response = pool.response_inserts[0]

        assert saved_response[2] is True
        assert saved_response[3] == 1.0
        assert pool.selected_option_inserts == [
            (1, 1001),
            (2, 1004),
        ]

        second_response = pool.response_inserts[1]
        assert second_response[1] == 102
        assert second_response[2] is False
        assert second_response[3] == 0.0


        assert pool.result_updates == [(1.0, 50.0, 1)]

    def test_upload_results_is_correct_when_returning_rows_are_reordered(self):
        """
        Regression test for the blocking review finding that INSERT ...
        SELECT ... FROM UNNEST ... RETURNING order is not guaranteed to
        match source-array order. This pool reverses every batched
        RETURNING result to simulate a Postgres that returns rows in some
        other order than input order, proving the router correlates rows
        by student_id / (student_exam_result_id, variant_question_id)
        rather than by array position -- a positional zip() would silently
        swap these two students' graded answers.
        """

        class ReversedReturningPool(FakePool):
            def _order_returned_rows(self, rows):
                return list(reversed(rows))

        pool = ReversedReturningPool()
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
            "100002,Noah,Lee,noah@example.com,2,B,C\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["students_imported"] == 2
        assert body["responses_imported"] == 4

        # (upload_id, student_id, variant_id, total_score, percentage).
        # Asha (student_id=1) is variant 1, Noah (student_id=2) is variant 2
        # -- if the two students' result rows got swapped, these would be
        # reversed too.
        assert pool.result_inserts[0][1:3] == (1, 1)
        assert pool.result_inserts[1][1:3] == (2, 2)

        # (student_exam_result_id, variant_question_id, is_correct, marks_awarded).
        # Asha selected A (correct) for q1 and B (incorrect) for q2 on
        # variant 1 (variant_question_ids 101/102); Noah selected B and C
        # (both correct) for q1/q2 on variant 2 (variant_question_ids
        # 201/202). Getting the wrong exam_result_id here would attach
        # one student's answers to the other student's record.
        assert pool.response_inserts == [
            (1, 101, True, 1.0),
            (1, 102, False, 0.0),
            (2, 201, True, 1.0),
            (2, 202, True, 1.0),
        ]

        # (student_question_response_id, variant_answer_option_id). Getting
        # the wrong response_id here would attach one answer's selected
        # option to a different question's response.
        assert pool.selected_option_inserts == [
            (1, 1001),
            (2, 1004),
            (3, 2001),
            (4, 2003),
        ]

    def test_upload_results_grades_shuffled_variant_two_perfectly(self):
        pool = FakePool()
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,2,B,C\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

        assert len(pool.result_inserts) == 1
        assert pool.result_inserts[0][2] == 2

        assert len(pool.response_inserts) == 2

        saved_response = pool.response_inserts[0]

        assert saved_response[2] is True
        assert saved_response[3] == 1.0
        assert pool.selected_option_inserts == [
            (1, 2001),
            (2, 2003),
        ]

        second_response = pool.response_inserts[1]
        assert second_response[1] == 202
        assert second_response[2] is True
        assert second_response[3] == 1.0

        assert pool.result_updates == [(2.0, 100.0, 1)]

    def test_upload_results_persists_blank_answer_as_unselected_zero(self):
        pool = FakePool()
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,,A\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

        saved_response = pool.response_inserts[0]

        assert saved_response[2] is False
        assert saved_response[3] == 0.0
        assert pool.selected_option_inserts == [(2, 1003)]

        assert pool.result_updates == [(1.0, 50.0, 1)]

    def test_upload_results_rejects_invalid_printed_answer_label(self):
        pool = FakePool()
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,2,E,C\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "Row 2: Answer E is not valid for q1 in variant 2."
        )
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "invalid_answer"
        assert summary["issues"][0]["row"] == 2

    def test_upload_results_rejects_stale_exam_total_marks(self):
        client = TestClient(
            get_test_app(
                FakePool(
                    total_marks=100,
                    question_count=2,
                    question_marks=2,
                )
            )
        )

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 409
        assert detail_message(response) == (
            "Exam total_marks does not match the sum of "
            "exam question marks."
        )

    def test_upload_results_rejects_exam_without_questions(self):
        client = TestClient(
            get_test_app(
                FakePool(
                    total_marks=0,
                    question_count=0,
                    question_marks=0,
                )
            )
        )

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 409
        assert detail_message(response) == (
            "Results cannot be uploaded because the exam has no questions."
        )

    def test_upload_results_rejects_zero_question_marks(self):
        client = TestClient(
            get_test_app(
                FakePool(
                    total_marks=0,
                    question_count=2,
                    question_marks=0,
                )
            )
        )

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 409
        assert detail_message(response) == (
            "Results cannot be uploaded because exam marks "
            "must be greater than zero."
        )

    def test_upload_results_rejects_question_count_mismatch(self):
        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "CSV question columns do not match the exam. "
            "Expected: q1, q2."
        )
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "question_column_mismatch"

    def test_upload_results_rejects_existing_student_exam_result(self):
        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1,q2\n"
            "100999,Asha,Patel,existing@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 409
        assert detail_message(response) == (
            "Row 2: Student 100999 already has a result for this exam."
        )
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "duplicate_result"
        assert summary["issues"][0]["row"] == 2

    def test_upload_results_returns_404_when_exam_not_owned(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/404/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 404
        assert detail_message(response) == "Exam not found."

    def test_upload_results_rejects_admin_user(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(role="admin"),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 403

    def test_upload_results_rejects_unknown_variant(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,999,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert (
            detail_message(response)
            == "Row 2: Variant 999 does not exist for this exam."
        )

    def test_upload_results_rejects_student_not_on_roster(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "99999999,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "not on this offering roster" in detail_message(response)

    def test_upload_results_uses_csv_variant_as_source_of_truth(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,2,B,C\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert response.json()["students_imported"] == 1

    def test_upload_results_accepts_different_variants_without_assignments(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
            "100002,Noah,Lee,noah@example.com,2,B,C\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["students_imported"] == 2
        assert body["responses_imported"] == 4

    def test_upload_results_rejects_non_numeric_variant_label(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,A,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert (
            detail_message(response)
            == "Row 2: Variant label must be a number."
        )
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "invalid_variant_label"
        assert summary["issues"][0]["row"] == 2


    def test_upload_results_accepts_comma_separated_multiple_answers(self):
        pool = FakePool(
            total_marks=2,
            question_count=1,
            question_marks=2,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": False,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "C"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1003,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
            },
        )
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            '100001,Asha,Patel,asha@example.com,1,"A, C"\n'
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert response.json()["responses_imported"] == 1

        saved_response = pool.response_inserts[0]
        assert saved_response[1] == 101
        assert saved_response[2] is True
        assert saved_response[3] == 2.0

        assert pool.selected_option_inserts == [
            (1, 1001),
            (1, 1003),
        ]
        assert pool.result_updates == [(2.0, 100.0, 1)]

    def test_upload_results_accepts_space_separated_multiple_answers(self):
        pool = FakePool(
            total_marks=2,
            question_count=1,
            question_marks=2,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": False,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "C"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1003,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
            },
        )
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A C\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert pool.response_inserts[0][2] is True
        assert pool.response_inserts[0][3] == 2.0
        assert pool.result_updates == [(2.0, 100.0, 1)]

    def test_upload_results_normalizes_and_deduplicates_answer_labels(self):
        pool = FakePool(
            total_marks=2,
            question_count=1,
            question_marks=2,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": False,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "C"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1003,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
            },
        )
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            '100001,Asha,Patel,asha@example.com,1,"a, C, a"\n'
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert pool.response_inserts[0][2] is True
        assert pool.selected_option_inserts == [
            (1, 1001),
            (1, 1003),
        ]

    def test_upload_results_applies_all_or_nothing_grading(self):
        pool = FakePool(
            total_marks=2,
            question_count=1,
            question_marks=2,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "C"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1003,
                    "is_correct": False,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
            },
        )
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

        saved_response = pool.response_inserts[0]
        assert saved_response[2] is False
        assert saved_response[3] == 0.0
        assert pool.result_updates == [(0.0, 0.0, 1)]

    def test_upload_results_applies_partial_credit_grading(self):
        pool = FakePool(
            total_marks=2,
            question_count=1,
            question_marks=2,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "partial_credit",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "partial_credit",
                },
                (1, 1, "C"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1003,
                    "is_correct": False,
                    "marks": 2,
                    "grading_mode": "partial_credit",
                },
            },
        )
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200

        saved_response = pool.response_inserts[0]
        assert saved_response[2] is False
        assert saved_response[3] == 1.0
        assert pool.result_updates == [(1.0, 50.0, 1)]

    def test_upload_results_partial_credit_penalizes_incorrect_selections(self):
        pool = FakePool(
            total_marks=2,
            question_count=1,
            question_marks=2,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "partial_credit",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "partial_credit",
                },
                (1, 1, "C"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1003,
                    "is_correct": False,
                    "marks": 2,
                    "grading_mode": "partial_credit",
                },
            },
        )
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            '100001,Asha,Patel,asha@example.com,1,"A, C"\n'
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert pool.response_inserts[0][2] is False
        assert pool.response_inserts[0][3] == 0.0
        assert pool.result_updates == [(0.0, 0.0, 1)]

    def test_upload_results_rejects_invalid_label_in_multiple_answers(self):
        pool = FakePool(
            total_marks=2,
            question_count=1,
            question_marks=2,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": True,
                    "marks": 2,
                    "grading_mode": "all_or_nothing",
                },
            },
        )
        client = TestClient(get_test_app(pool))

        csv_data = (
            "student_number,first_name,last_name,email,"
            "variant_label,q1\n"
            '100001,Asha,Patel,asha@example.com,1,"A, Z"\n'
        )

        response = client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == (
            "Row 2: Answer Z is not valid for q1 in variant 1."
        )

        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "invalid_answer"
        assert summary["issues"][0]["row"] == 2
class TestResultImportValidationSummary:
    def setup_method(self):
        self.pool = FakePool()
        self.client = TestClient(get_test_app(self.pool))

    def test_upload_results_warns_on_incomplete_scan_answers(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        body = response.json()
        summary = body["validation_summary"]

        assert body["students_imported"] == 1
        assert summary["rows_total"] == 1
        assert summary["rows_accepted"] == 1
        assert summary["warning_count"] == 1
        assert summary["error_count"] == 0
        assert summary["issues"][0]["code"] == "incomplete_scan"
        assert "q2 has no selected answer" in summary["issues"][0]["message"]

    def test_failed_upload_uses_error_code_when_warning_precedes_error(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,\n"
            "99999999,Noah,Lee,noah@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        detail = response.json()["detail"]
        summary = detail["validation_summary"]
        assert detail["code"] == "unrecognized_student"
        assert summary["rows_rejected"] == 2
        assert [issue["code"] for issue in summary["issues"]] == [
            "incomplete_scan",
            "unrecognized_student",
        ]

    def test_upload_results_collects_multiple_csv_row_errors(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,,Patel,not-an-email,1,A,B\n"
            "100001,Noah,Lee,noah@example.com,2,A,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "Results CSV validation failed."
        summary = detail_summary(response)
        assert summary is not None
        assert summary["rows_total"] == 2
        assert summary["rows_accepted"] == 0
        assert summary["rows_rejected"] == 2
        assert summary["error_count"] >= 3
        messages = [issue["message"] for issue in summary["issues"]]
        assert any("Missing required field: first_name" in msg for msg in messages)
        assert any("Invalid email address" in msg for msg in messages)
        assert any("Duplicate student_number" in msg for msg in messages)

    def test_upload_results_collects_all_database_row_errors(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,A,A,B\n"
            "99999999,Noah,Lee,noah@example.com,999,A,Z\n"
            "100999,Asha,Patel,existing@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert detail_message(response) == "Results CSV validation failed."
        summary = detail_summary(response)
        assert summary is not None
        assert summary["rows_total"] == 3
        assert summary["rows_accepted"] == 0
        assert summary["rows_rejected"] == 3
        assert summary["error_count"] == 4
        assert [
            (issue["row"], issue["code"])
            for issue in summary["issues"]
            if issue["severity"] == "error"
        ] == [
            (2, "invalid_variant_label"),
            (3, "variant_mismatch"),
            (3, "unrecognized_student"),
            (4, "duplicate_result"),
        ]
        assert self.pool.result_inserts == []

    def test_upload_results_rejects_all_rows_when_one_student_invalid(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
            "99999999,Noah,Lee,noah@example.com,2,A,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        summary = detail_summary(response)
        assert summary is not None
        assert summary["rows_total"] == 2
        assert summary["rows_accepted"] == 0
        assert summary["rows_rejected"] == 2
        assert summary["error_count"] == 1
        assert summary["issues"][0]["code"] == "unrecognized_student"
        assert summary["issues"][0]["row"] == 3

    def test_upload_results_includes_summary_for_unrecognized_student(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "99999999,Asha,Patel,asha@example.com,1,Z,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        summary = detail_summary(response)
        assert summary is not None
        assert summary["rows_total"] == 1
        assert summary["rows_accepted"] == 0
        assert summary["rows_rejected"] == 1
        assert summary["error_count"] == 1
        assert summary["issues"][0]["code"] == "unrecognized_student"
        assert summary["issues"][0]["row"] == 2
        assert "not on this offering roster" in summary["issues"][0]["message"]
        assert [issue["code"] for issue in summary["issues"]] == [
            "unrecognized_student"
        ]

    def test_upload_results_file_level_failure_does_not_fabricate_row_counts(self):
        csv_data = (
            "student_number,first_name,last_name,email,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "variant_label" in detail_message(response)
        summary = detail_summary(response)
        assert summary is not None
        assert summary["error_count"] == 1
        assert summary["rows_total"] == 0
        assert summary["rows_accepted"] == 0
        assert summary["rows_rejected"] == 0
        assert summary["issues"][0]["code"] == "validation_failed"
        assert summary["issues"][0]["row"] is None

    def test_upload_results_sets_variant_mismatch_code_at_source(self):
        self.pool.label_match_count = 2
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,1,A,B\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        summary = detail_summary(response)
        assert summary is not None
        assert summary["issues"][0]["code"] == "variant_mismatch"
        assert summary["issues"][0]["row"] == 2
        assert "matches 2 generations" in summary["issues"][0]["message"]


class TestResultUploadHistory:
    def setup_method(self):
        self.client = TestClient(get_test_app())

    def test_list_result_uploads_returns_history_newest_first(self):
        response = self.client.get(
            "/api/v1/results/exams/1/uploads",
            headers=auth_headers(),
        )

        assert response.status_code == 200
        body = response.json()

        assert len(body) == 3
        assert [item["upload_id"] for item in body] == [3, 2, 1]
        assert body[1]["status"] == "failed"

    def test_list_result_uploads_returns_404_when_exam_not_owned(self):
        response = self.client.get(
            "/api/v1/results/exams/404/uploads",
            headers=auth_headers(),
        )

        assert response.status_code == 404
        assert detail_message(response) == "Exam not found."

    def test_list_result_uploads_rejects_admin_user(self):
        response = self.client.get(
            "/api/v1/results/exams/1/uploads",
            headers=auth_headers(role="admin"),
        )

        assert response.status_code == 403

    def test_list_result_uploads_returns_history_for_archived_exam(self):
        # Ownership + read access must not depend on upload eligibility:
        # an archived exam can no longer accept new uploads, but its past
        # upload history must still be viewable.
        client = TestClient(get_test_app(FakePool(exam_status="archived")))

        response = client.get(
            "/api/v1/results/exams/1/uploads",
            headers=auth_headers(),
        )

        assert response.status_code == 200
        assert [item["upload_id"] for item in response.json()] == [3, 2, 1]

class TestDeleteExamResults:
    def test_delete_exam_results_removes_results_and_restores_ready_status(self):
        class DeleteResultsPool(FakePool):
            async def fetchval(self, query, *args):
                self.calls.append((query, args))

                if (
                    "COUNT(*)" in query
                    and "FROM student_exam_result ser" in query
                    and "student_question_response" not in query
                ):
                    return 10

                if (
                    "COUNT(*)" in query
                    and "FROM student_question_response sqr" in query
                ):
                    return 30

                if (
                    "COUNT(*)" in query
                    and "FROM result_upload" in query
                ):
                    return 2

                return None

            async def fetchrow(self, query, *args):
                if (
                    "UPDATE exam" in query
                    and "SET status = 'ready'" in query
                ):
                    self.calls.append((query, args))
                    return {"exam_id": args[0]}

                return await super().fetchrow(query, *args)

        pool = DeleteResultsPool(exam_status="analytics_available")
        client = TestClient(get_test_app(pool))

        response = client.delete(
            "/api/v1/results/exams/1",
            headers=auth_headers(),
        )

        assert response.status_code == 200
        assert response.json() == {
            "exam_id": 1,
            "results_deleted": 10,
            "responses_deleted": 30,
            "uploads_deleted": 2,
            "message": "Exam results and analysis removed successfully.",
        }

        queries = [query for query, _args in pool.calls]

        assert any(
            "DELETE FROM student_response_selected_option" in query
            for query in queries
        )
        assert any(
            "DELETE FROM student_question_response" in query
            for query in queries
        )
        assert any(
            "DELETE FROM student_exam_result" in query
            for query in queries
        )
        assert any(
            "DELETE FROM result_upload" in query
            for query in queries
        )
        assert any(
            "UPDATE exam" in query
            and "SET status = 'ready'" in query
            for query in queries
        )

        # Deleting results must also drop the cached analytics summary and
        # any pending refresh -- there's nothing left to compute. The queue
        # delete must come before the cache delete (same lock order as
        # upload_exam_results and compute_analytics -- see the comment on
        # the queue delete in delete_exam_results for why).
        queue_delete_index = next(
            index
            for index, query in enumerate(queries)
            if "DELETE FROM analytics_refresh_queue" in query
        )
        cache_delete_index = next(
            index
            for index, query in enumerate(queries)
            if "DELETE FROM exam_analytics_cache" in query
        )
        assert queue_delete_index < cache_delete_index

    def test_delete_exam_results_rejects_exam_without_processed_results(self):
        pool = FakePool(exam_status="ready")
        client = TestClient(get_test_app(pool))

        response = client.delete(
            "/api/v1/results/exams/1",
            headers=auth_headers(),
        )

        assert response.status_code == 409
        assert response.json()["detail"] == (
            "This exam does not have processed results to remove."
        )

        assert not any(
            "DELETE FROM student_exam_result" in query
            or "DELETE FROM result_upload" in query
            for query, _args in pool.calls
        )


class TestManuallyGradedResponseImport:
    """Importing an exam that mixes scanned and hand-graded questions.

    A scanner cannot score a written answer, so these responses are imported
    unscored and wait for a grader. The question still occupies a CSV column,
    because the column layout mirrors the scanner's output rather than the
    subset of questions it can score.
    """

    def _pool(self, manual_marks=4, mc_marks=2):
        return FakePool(
            total_marks=manual_marks + mc_marks,
            question_count=2,
            question_marks=manual_marks + mc_marks,
            answer_mappings={
                (1, 1, "A"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1001,
                    "is_correct": True,
                    "marks": mc_marks,
                    "grading_mode": "all_or_nothing",
                    "question_type": "mc",
                },
                (1, 1, "B"): {
                    "variant_question_id": 101,
                    "variant_answer_option_id": 1002,
                    "is_correct": False,
                    "marks": mc_marks,
                    "grading_mode": "all_or_nothing",
                    "question_type": "mc",
                },
                # A manually graded question maps no option at all, so the
                # real query outer-joins to a single row whose option columns
                # are NULL.
                (1, 2, None): {
                    "variant_question_id": 102,
                    "variant_answer_option_id": None,
                    "is_correct": None,
                    "marks": manual_marks,
                    "grading_mode": "all_or_nothing",
                    "question_type": "short_answer",
                },
            },
        )

    def _upload(self, pool, q2_value=""):
        client = TestClient(get_test_app(pool))
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            f"100001,Asha,Patel,asha@example.com,1,A,{q2_value}\n"
        )
        return client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

    def test_awards_zero_marks_rather_than_full_marks(self):
        """Regression: the all_or_nothing branch used to award full marks.

        With no options mapped, both the selected labels and the correct
        labels are empty sets, and comparing them for equality reads as a
        perfect answer. Every student silently received full credit for a
        question nobody had graded yet.
        """
        pool = self._pool(manual_marks=4, mc_marks=2)
        response = self._upload(pool)

        assert response.status_code == 200
        manual_insert = next(
            insert for insert in pool.response_inserts if insert[1] == 102
        )
        assert manual_insert[3] == 0.0
        assert manual_insert[2] is False

    def test_total_score_counts_only_the_scanned_question(self):
        pool = self._pool(manual_marks=4, mc_marks=2)
        self._upload(pool)

        total_score, percentage, _ = pool.result_updates[0]
        assert total_score == 2.0
        # Marks for the ungraded question stay in the denominator, so the
        # stored percentage is a provisional figure until grading finishes.
        assert percentage == 33.33

    def test_records_the_response_as_pending(self):
        pool = self._pool()
        self._upload(pool)

        statuses = dict(
            zip(
                [insert[1] for insert in pool.response_inserts],
                pool.response_grading_statuses,
            )
        )
        assert statuses[102] == "pending"
        assert statuses[101] == "auto"

    def test_reports_how_many_responses_await_grading(self):
        pool = self._pool()
        response = self._upload(pool)

        body = response.json()
        assert body["responses_imported"] == 2
        assert body["responses_awaiting_grading"] == 1

    def test_does_not_warn_about_an_empty_manual_column(self):
        pool = self._pool()
        response = self._upload(pool)

        summary = response.json()["validation_summary"]
        assert summary["warning_count"] == 0
        assert summary["error_count"] == 0

    def test_warns_and_ignores_a_scanned_value_in_a_manual_column(self):
        pool = self._pool()
        response = self._upload(pool, q2_value="A")

        assert response.status_code == 200
        summary = response.json()["validation_summary"]
        assert summary["error_count"] == 0
        assert summary["warning_count"] == 1
        assert summary["issues"][0]["code"] == "manual_grading_value_ignored"
        assert "graded manually" in summary["issues"][0]["message"]

        manual_insert = next(
            insert for insert in pool.response_inserts if insert[1] == 102
        )
        assert manual_insert[3] == 0.0
        assert pool.selected_option_inserts == [(1, 1001)]

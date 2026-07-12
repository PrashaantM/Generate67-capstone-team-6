# backend/tests/test_results.py

import os
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.results import router


SECRET_KEY = os.environ["JWT_SECRET_KEY"]


@asynccontextmanager
async def fake_transaction():
    yield


class FakePool:
    label_match_count = 1
    resolved_variant_id = 1

    def __init__(self):
        self.calls = []
        self.explicit_variant_id = None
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

    async def fetchval(self, query, *args):
        if "COUNT(*)" in query and "FROM exam_variant" in query:
            variant_label = args[1]
            if variant_label == "999":
                return 0
            if variant_label == "1" and self.label_match_count > 1:
                return self.label_match_count
            return 1
        return None

    async def fetchrow(self, query, *args):
        self.calls.append((query, args))

        if "FROM exam e" in query and "created_by_user_id" in query:
            if args[0] == 404:
                return None

            return {
                "exam_id": args[0],
                "offering_id": 10,
                "exam_status": "finalized",
                "offering_status": "active",
                "course_status": "active",
            }

        if "INSERT INTO student_exam_result" in query:
            return {"student_exam_result_id": 1}

        if "INSERT INTO result_upload" in query:
            return {"upload_id": 1, "status": "uploaded"}

        if "FROM exam_variant" in query:
            if "generation_id = $2" in query:
                generation_id, variant_label = args[1], args[2]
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
                return {"variant_id": variant_id}

            if "variant_label = $2" in query and "COUNT" not in query:
                self.explicit_variant_id = None
                variant_label = args[1]
                if variant_label == "999":
                    return None
                return {"variant_id": self.resolved_variant_id if variant_label == "1" else 2}

            return {"variant_id": args[0]}

        if "FROM offering_roster r" in query:
            student_number = args[1]

            if student_number == "99999999":
                return None

            return {
                "student_id": 1 if student_number == "100001" else 2,
                "student_number": student_number,
                "first_name": "Asha",
                "last_name": "Patel",
                "email": (
                    "asha@example.com"
                    if student_number == "100001"
                    else "noah@example.com"
                ),
            }

        if "FROM student_variant_assignment" in query:
            student_id = args[1]
            assigned_variant_id = (
                self.explicit_variant_id
                if self.explicit_variant_id is not None
                else (1 if student_id == 1 else 2)
            )

            return {
                "variant_id": assigned_variant_id,
                "variant_label": "1" if student_id == 1 else "2",
            }

        if "FROM variant_question" in query and "variant_answer_option" in query:
            selected_label = args[2]
            return {
                "variant_question_id": args[1],
                "variant_answer_option_id": 10,
                "is_correct": selected_label == "A",
                "marks": 1,
            }

        if "INSERT INTO student_question_response" in query:
            return {"student_question_response_id": 1}

        if "SELECT total_marks" in query and "FROM exam" in query:
            return {"total_marks": 2}

        if "UPDATE student_exam_result" in query:
            return {"student_exam_result_id": 1}

        if "UPDATE result_upload" in query:
            if "'failed'" in query:
                return {"upload_id": args[0]}
            return {"status": "processed"}

        return None

    async def fetch(self, query, *args):
        self.calls.append((query, args))

        if "FROM result_upload" in query:
            return self.upload_history

        return []


def get_test_app(pool=None):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")

    fake_pool = pool if pool is not None else FakePool()

    async def override_get_db():
        return fake_pool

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

    def test_upload_results_accepts_variant_id_column(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,variant_id,q1\n"
            "100001,Asha,Patel,asha@example.com,1,42,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 200
        assert response.json()["students_imported"] == 1

    def test_upload_results_accepts_generation_id_column(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,generation_id,q1\n"
            "100001,Asha,Patel,asha@example.com,1,2,A\n"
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
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "matches 2 generations" in response.json()["detail"]
        assert "generation_id or variant_id" in response.json()["detail"]

    def test_upload_results_rejects_unknown_generation(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,generation_id,q1\n"
            "100001,Asha,Patel,asha@example.com,1,99,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "does not exist for generation 99" in response.json()["detail"]

    def test_upload_results_rejects_unknown_variant_id(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,variant_id,q1\n"
            "100001,Asha,Patel,asha@example.com,1,999,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "Variant id 999 does not exist" in response.json()["detail"]

    def test_upload_results_rejects_non_csv_file(self):
        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.txt", "hello", "text/plain")},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == "Only CSV files are supported."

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
        assert "CSV missing required columns" in response.json()["detail"]

    def test_upload_results_rejects_invalid_utf8(self):
        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", b"\xff\xfe\x00", "text/csv")},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == "CSV file is not valid UTF-8."

    def test_upload_results_rejects_empty_csv(self):
        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", "", "text/csv")},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == "CSV is missing headers."

    def test_upload_results_rejects_no_student_rows(self):
        csv_data = "student_number,first_name,last_name,email,variant_label,q1\n"

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == "CSV file has no student rows."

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
        assert response.json()["detail"] == "Row 2: Missing required field: first_name."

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
        assert response.json()["detail"] == "Row 2: Invalid email address."

    def test_upload_results_rejects_blank_selected_answer(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,1,\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == "Row 2: Missing answer for q1."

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
        assert response.json()["detail"] == "Exam not found."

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
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,999,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert (
            response.json()["detail"]
            == "Row 2: Variant 999 does not exist for this exam."
        )




    def test_upload_results_rejects_student_not_on_roster(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "99999999,Asha,Patel,asha@example.com,1,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "not on this offering roster" in response.json()["detail"]


    def test_upload_results_rejects_non_numeric_variant_label(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,A,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert (
            response.json()["detail"]
            == "Row 2: Variant label must be a number."
        )

    def test_upload_results_rejects_invalid_generation_id(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,generation_id,q1\n"
            "100001,Asha,Patel,asha@example.com,1,abc,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert "generation_id must be a positive integer" in response.json()["detail"]

    def test_upload_results_marks_upload_failed_on_error(self):
        pool = FakePool()
        client = TestClient(get_test_app(pool=pool))

        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,999,A\n"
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
        assert response.json()["detail"] == "Exam not found."

    def test_list_result_uploads_rejects_admin_user(self):
        response = self.client.get(
            "/api/v1/results/exams/1/uploads",
            headers=auth_headers(role="admin"),
        )

        assert response.status_code == 403

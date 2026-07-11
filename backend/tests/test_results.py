# backend/tests/test_results.py

import os
from contextlib import asynccontextmanager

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
        if "SELECT exam_id" in query and "FROM exam" in query and "created_by_user_id" in query:
            if args[0] == 404:
                return None
            return {"exam_id": args[0]}

        if "INSERT INTO student_exam_result" in query:
            return {"student_exam_result_id": 1}

        if "INSERT INTO result_upload" in query:
            return {"upload_id": 1, "status": "uploaded"}

        if "FROM exam_variant" in query:
            if "generation_id = $2" in query:
                generation_id, variant_label = args[1], args[2]
                if generation_id == 99:
                    return None
                return {"variant_id": 10 + generation_id}

            if "variant_id = $1" in query and "exam_id = $2" in query:
                variant_id = args[0]
                if variant_id == 999:
                    return None
                return {"variant_id": variant_id}

            if "variant_label = $2" in query and "COUNT" not in query:
                variant_label = args[1]
                if variant_label == "999":
                    return None
                return {"variant_id": self.resolved_variant_id if variant_label == "1" else 2}

            return {"variant_id": args[0]}

        if "INSERT INTO student" in query:
            return {"student_id": 1}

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
            return {"status": "processed"}

        return None


def get_test_app(pool=None):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")

    async def override_get_db():
        return pool or FakePool()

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

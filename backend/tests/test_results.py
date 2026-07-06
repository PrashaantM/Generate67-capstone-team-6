# backend/tests/test_results.py

import os

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.results import router


SECRET_KEY = os.environ["JWT_SECRET_KEY"]


class FakePool:
    async def fetchrow(self, query, *args):
        # exam ownership check
        if "SELECT exam_id" in query and "FROM exam" in query and "created_by_user_id" in query:
            if args[0] == 404:
                return None
            return {"exam_id": args[0]}

        # insert student exam result
        # must be before INSERT INTO result_upload because student_exam_result contains result_upload text
        if "INSERT INTO student_exam_result" in query:
            return {"student_exam_result_id": 1}

        # create result upload
        if "INSERT INTO result_upload" in query:
            return {"upload_id": 1, "status": "uploaded"}

        # find exam variant
        if "FROM exam_variant" in query:
            variant_label = args[1]
            if variant_label == "Z":
                return None
            return {"variant_id": 1 if variant_label == "A" else 2}

        # insert/update student
        if "INSERT INTO student" in query:
            return {"student_id": 1}

        # find selected answer
        if "FROM variant_question" in query and "variant_answer_option" in query:
            selected_label = args[2]
            return {
                "variant_question_id": args[1],
                "variant_answer_option_id": 10,
                "is_correct": selected_label == "A",
                "marks": 1,
            }

        # insert student question response
        if "INSERT INTO student_question_response" in query:
            return {"student_question_response_id": 1}

        # exam total marks
        if "SELECT total_marks" in query and "FROM exam" in query:
            return {"total_marks": 2}

        # update student exam result
        if "UPDATE student_exam_result" in query:
            return {"student_exam_result_id": 1}

        # mark upload processed
        if "UPDATE result_upload" in query:
            return {"status": "processed"}

        return None


def get_test_app():
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")

    async def override_get_db():
        return FakePool()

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
        self.client = TestClient(get_test_app())

    def test_upload_results_processes_valid_csv(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1,q2\n"
            "100001,Asha,Patel,asha@example.com,A,A,B\n"
            "100002,Noah,Lee,noah@example.com,B,A,A\n"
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

    def test_upload_results_returns_404_when_exam_not_owned(self):
        csv_data = (
            "student_number,first_name,last_name,email,variant_label,q1\n"
            "100001,Asha,Patel,asha@example.com,A,A\n"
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
            "100001,Asha,Patel,asha@example.com,A,A\n"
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
            "100001,Asha,Patel,asha@example.com,Z,A\n"
        )

        response = self.client.post(
            "/api/v1/results/exams/1/upload",
            headers=auth_headers(),
            files={"file": ("results.csv", csv_data, "text/csv")},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == "Variant Z does not exist for this exam."
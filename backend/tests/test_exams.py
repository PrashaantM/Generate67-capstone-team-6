from datetime import date, datetime
import os

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.routers.exams import router


class FakePool:
    async def fetch(self, query, user_id):
        return [
            {
                "exam_id": 1,
                "offering_id": 2,
                "created_by_user_id": user_id,
                "exam_title": "Midterm 1",
                "exam_date": date(2026, 10, 15),
                "instructions": "Answer all questions.",
                "total_marks": 100.0,
                "status": "draft",
                "created_at": datetime(2026, 6, 8, 12, 0, 0),
            }
        ]

    async def fetchrow(
        self,
        query,
        offering_id,
        user_id,
        exam_title,
        exam_date,
        instructions,
        total_marks,
    ):
        return {
            "exam_id": 1,
            "offering_id": offering_id,
            "created_by_user_id": user_id,
            "exam_title": exam_title,
            "exam_date": exam_date,
            "instructions": instructions,
            "total_marks": total_marks,
            "status": "draft",
            "created_at": datetime(2026, 6, 8, 12, 0, 0),
        }


app = FastAPI()
app.state.pool = FakePool()
app.include_router(router, prefix="/api/v1")

client = TestClient(app)

SECRET_KEY = os.environ["JWT_SECRET_KEY"]


def create_test_token():
    return jwt.encode(
        {"sub": "1", "firstName": "Khushi", "lastName": "Kishan", "role": "instructor"},
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers():
    return {"Authorization": f"Bearer {create_test_token()}"}


def test_list_exams_returns_exam_list():
    response = client.get("/api/v1/exams", headers=auth_headers())

    assert response.status_code == 200

    data = response.json()

    assert isinstance(data, list)
    assert data[0]["exam_id"] == 1
    assert data[0]["offering_id"] == 2
    assert data[0]["created_by_user_id"] == 1
    assert data[0]["exam_title"] == "Midterm 1"
    assert data[0]["exam_date"] == "2026-10-15"
    assert data[0]["instructions"] == "Answer all questions."
    assert data[0]["total_marks"] == 100.0
    assert data[0]["status"] == "draft"
    assert "created_at" in data[0]


def test_create_exam_returns_draft_exam():
    response = client.post(
        "/api/v1/exams",
        headers=auth_headers(),
        json={
            "offering_id": 2,
            "exam_title": "Midterm 1",
            "exam_date": "2026-10-15",
            "instructions": "Answer all questions.",
            "total_marks": 100,
        },
    )

    assert response.status_code == 201

    data = response.json()

    assert data["exam_id"] == 1
    assert data["offering_id"] == 2
    assert data["created_by_user_id"] == 1
    assert data["exam_title"] == "Midterm 1"
    assert data["exam_date"] == "2026-10-15"
    assert data["instructions"] == "Answer all questions."
    assert data["total_marks"] == 100.0
    assert data["status"] == "draft"
    assert "created_at" in data


def test_create_exam_rejects_empty_title():
    response = client.post(
        "/api/v1/exams",
        headers=auth_headers(),
        json={
            "offering_id": 2,
            "exam_title": "",
            "total_marks": 100,
        },
    )

    assert response.status_code == 422


def test_create_exam_rejects_negative_total_marks():
    response = client.post(
        "/api/v1/exams",
        headers=auth_headers(),
        json={
            "offering_id": 2,
            "exam_title": "Midterm 1",
            "total_marks": -5,
        },
    )

    assert response.status_code == 422
import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.routers.instructor_dashboard import router
from app.database import get_db

SECRET_KEY = os.environ["JWT_SECRET_KEY"]


# Fake database pools

class FakePool:
    """Returns non-zero aggregate counts and sample list rows."""

    async def fetchrow(self, query, *args):
        if "course_count" in query:
            return {
                "course_count": 3,
                "question_bank_count": 2,
                "total_question_count": 15,
                "upcoming_exam_count": 1,
            }

    async def fetch(self, query, *args):
        if "FROM course" in query:
            return [
                {"course_id": 1, "course_name": "Intro to CS", "course_code": "COSC101", "status": "active"},
                {"course_id": 2, "course_name": "Data Structures", "course_code": "COSC221", "status": "active"},
            ]
        if "FROM question_bank" in query:
            return [
                {"bank_id": 1, "bank_name": "Algorithms Bank", "status": "active", "question_count": 10},
            ]
        if "FROM exam" in query:
            return [
                {"exam_id": 1, "exam_title": "Midterm 1", "exam_date": "2026-08-01", "status": "finalized"},
            ]
        return []


class FakeEmptyPool:
    """Returns zero counts and empty lists (first-time instructor)."""

    async def fetchrow(self, query, *args):
        if "course_count" in query:
            return {
                "course_count": 0,
                "question_bank_count": 0,
                "total_question_count": 0,
                "upcoming_exam_count": 0,
            }

    async def fetch(self, query, *args):
        return []


# App fixtures

async def override_get_db_populated():
    yield FakePool()


async def override_get_db_empty():
    yield FakeEmptyPool()


def _make_app(db_override):
    app = FastAPI()
    app.dependency_overrides[get_db] = db_override
    app.include_router(router, prefix="/api/v1")
    return app


populated_client = TestClient(_make_app(override_get_db_populated))
empty_client = TestClient(_make_app(override_get_db_empty))


# Token helpers

def instructor_headers():
    token = jwt.encode({"sub": "1", "role": "instructor"}, SECRET_KEY, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def admin_headers():
    token = jwt.encode({"sub": "2", "role": "admin"}, SECRET_KEY, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def student_headers():
    token = jwt.encode({"sub": "3", "role": "student"}, SECRET_KEY, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


# Tests for counts

def test_dashboard_returns_counts():
    response = populated_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["course_count"] == 3
    assert data["question_bank_count"] == 2
    assert data["total_question_count"] == 15
    assert data["upcoming_exam_count"] == 1


def test_dashboard_response_includes_timestamp():
    response = populated_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    assert "timestamp" in response.json()
    assert response.json()["timestamp"] is not None


# Tests for summary lists

def test_dashboard_returns_courses_list():
    response = populated_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    courses = response.json()["courses"]
    assert len(courses) == 2
    assert courses[0]["course_name"] == "Intro to CS"
    assert courses[0]["course_code"] == "COSC101"
    assert courses[0]["status"] == "active"


def test_dashboard_returns_question_banks_list():
    response = populated_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    banks = response.json()["question_banks"]
    assert len(banks) == 1
    assert banks[0]["bank_name"] == "Algorithms Bank"
    assert banks[0]["question_count"] == 10


def test_dashboard_returns_upcoming_exams_list():
    response = populated_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    exams = response.json()["upcoming_exams"]
    assert len(exams) == 1
    assert exams[0]["exam_title"] == "Midterm 1"
    assert exams[0]["status"] == "finalized"


# Tests for empty state

def test_dashboard_returns_zeros_for_empty_instructor():
    response = empty_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["course_count"] == 0
    assert data["question_bank_count"] == 0
    assert data["total_question_count"] == 0
    assert data["upcoming_exam_count"] == 0


def test_dashboard_returns_empty_lists_for_empty_instructor():
    response = empty_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["courses"] == []
    assert data["question_banks"] == []
    assert data["upcoming_exams"] == []


# Tests for the auth matrix

def test_dashboard_requires_auth():
    response = populated_client.get("/api/v1/instructor/dashboard")

    assert response.status_code == 403


def test_dashboard_rejects_admin():
    response = populated_client.get(
        "/api/v1/instructor/dashboard", headers=admin_headers()
    )

    assert response.status_code == 403


def test_dashboard_rejects_student_role():
    response = populated_client.get(
        "/api/v1/instructor/dashboard", headers=student_headers()
    )

    assert response.status_code == 403

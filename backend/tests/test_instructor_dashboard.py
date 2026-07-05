import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.routers.instructor_dashboard import router
from app.database import get_db

SECRET_KEY = os.environ["JWT_SECRET_KEY"]


# ---------------------------------------------------------------------------
# Fake database pools
# ---------------------------------------------------------------------------

class FakePool:
    """Returns non-zero aggregate counts for the dashboard CTE query."""

    async def fetchrow(self, query, *args):
        if "course_count" in query:
            return {
                "course_count": 3,
                "question_bank_count": 2,
                "total_question_count": 15,
                "upcoming_exam_count": 1,
            }


class FakeEmptyPool:
    """Returns zero counts for the dashboard CTE query (empty instructor state)."""

    async def fetchrow(self, query, *args):
        if "course_count" in query:
            return {
                "course_count": 0,
                "question_bank_count": 0,
                "total_question_count": 0,
                "upcoming_exam_count": 0,
            }


# ---------------------------------------------------------------------------
# App fixtures
# ---------------------------------------------------------------------------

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


# ---------------------------------------------------------------------------
# Token helpers
# ---------------------------------------------------------------------------

def instructor_headers():
    token = jwt.encode({"sub": "1", "role": "instructor"}, SECRET_KEY, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def admin_headers():
    token = jwt.encode({"sub": "2", "role": "admin"}, SECRET_KEY, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def student_headers():
    token = jwt.encode({"sub": "3", "role": "student"}, SECRET_KEY, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


# ---------------------------------------------------------------------------
# Tests — normal data state
# ---------------------------------------------------------------------------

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


# ---------------------------------------------------------------------------
# Tests — empty state
# ---------------------------------------------------------------------------

def test_dashboard_returns_zeros_for_empty_instructor():
    response = empty_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["course_count"] == 0
    assert data["question_bank_count"] == 0
    assert data["total_question_count"] == 0
    assert data["upcoming_exam_count"] == 0


# ---------------------------------------------------------------------------
# Tests — auth matrix
# ---------------------------------------------------------------------------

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

import datetime
import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.routers.instructor_dashboard import router, _derive_display_status
from app.database import get_db

SECRET_KEY = os.environ["JWT_SECRET_KEY"]


# Fake database pools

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





# Tests for when the data is all normal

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



# Tests for when the data is empty


def test_dashboard_returns_zeros_for_empty_instructor():
    response = empty_client.get("/api/v1/instructor/dashboard", headers=instructor_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["course_count"] == 0
    assert data["question_bank_count"] == 0
    assert data["total_question_count"] == 0
    assert data["upcoming_exam_count"] == 0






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


# ---------------------------------------------------------------------------
# Fake DB for upcoming exams endpoint
# ---------------------------------------------------------------------------

TODAY = datetime.date.today()
TOMORROW = TODAY + datetime.timedelta(days=1)
NEXT_WEEK = TODAY + datetime.timedelta(days=7)

_FAKE_EXAMS = [
    {
        "exam_id": 1,
        "exam_title": "Midterm",
        "exam_date": TODAY,
        "db_status": "finalized",
        "offering_id": 10,
        "created_at": datetime.datetime(2026, 1, 1, 0, 0, tzinfo=datetime.timezone.utc),
    },
    {
        "exam_id": 2,
        "exam_title": "Final",
        "exam_date": NEXT_WEEK,
        "db_status": "draft",
        "offering_id": 10,
        "created_at": datetime.datetime(2026, 1, 2, 0, 0, tzinfo=datetime.timezone.utc),
    },
]


class FakeUpcomingPool:
    async def fetch(self, query, *args):
        return _FAKE_EXAMS

    async def fetchrow(self, query, *args):
        return None


class FakeEmptyUpcomingPool:
    async def fetch(self, query, *args):
        return []

    async def fetchrow(self, query, *args):
        return None


async def override_upcoming_db():
    yield FakeUpcomingPool()


async def override_empty_upcoming_db():
    yield FakeEmptyUpcomingPool()


upcoming_client = TestClient(_make_app(override_upcoming_db))
empty_upcoming_client = TestClient(_make_app(override_empty_upcoming_db))


# ---------------------------------------------------------------------------
# _derive_display_status unit tests
# ---------------------------------------------------------------------------


def test_derive_status_future_is_scheduled():
    future = TODAY + datetime.timedelta(days=5)
    assert _derive_display_status(future, TODAY) == "scheduled"


def test_derive_status_today_is_in_progress():
    assert _derive_display_status(TODAY, TODAY) == "in-progress"


def test_derive_status_past_is_completed():
    past = TODAY - datetime.timedelta(days=1)
    assert _derive_display_status(past, TODAY) == "completed"


def test_derive_status_none_date_is_scheduled():
    assert _derive_display_status(None, TODAY) == "scheduled"


# ---------------------------------------------------------------------------
# GET /instructor/exams/upcoming endpoint tests
# ---------------------------------------------------------------------------


def test_upcoming_returns_200_with_exam_list():
    response = upcoming_client.get("/api/v1/instructor/exams/upcoming", headers=instructor_headers())

    assert response.status_code == 200
    data = response.json()
    assert "exams" in data
    assert isinstance(data["exams"], list)
    assert len(data["exams"]) == 2


def test_upcoming_includes_timestamp():
    response = upcoming_client.get("/api/v1/instructor/exams/upcoming", headers=instructor_headers())

    assert response.status_code == 200
    assert "timestamp" in response.json()
    assert response.json()["timestamp"] is not None


def test_upcoming_display_status_in_progress_for_today():
    response = upcoming_client.get("/api/v1/instructor/exams/upcoming", headers=instructor_headers())

    exams = response.json()["exams"]
    today_exam = next(e for e in exams if e["exam_id"] == 1)
    assert today_exam["display_status"] == "in-progress"


def test_upcoming_display_status_scheduled_for_future():
    response = upcoming_client.get("/api/v1/instructor/exams/upcoming", headers=instructor_headers())

    exams = response.json()["exams"]
    future_exam = next(e for e in exams if e["exam_id"] == 2)
    assert future_exam["display_status"] == "scheduled"


def test_upcoming_returns_empty_list_when_no_exams():
    response = empty_upcoming_client.get("/api/v1/instructor/exams/upcoming", headers=instructor_headers())

    assert response.status_code == 200
    assert response.json()["exams"] == []


def test_upcoming_requires_auth():
    response = upcoming_client.get("/api/v1/instructor/exams/upcoming")

    assert response.status_code == 403


def test_upcoming_rejects_student():
    response = upcoming_client.get("/api/v1/instructor/exams/upcoming", headers=student_headers())

    assert response.status_code == 403


def test_upcoming_rejects_admin():
    response = upcoming_client.get("/api/v1/instructor/exams/upcoming", headers=admin_headers())

    assert response.status_code == 403

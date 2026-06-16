from contextlib import contextmanager
from datetime import date, datetime
import os
from pathlib import Path
from unittest.mock import AsyncMock

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql://capstone_user:test_secure_password@localhost:5432/mcq_test_db",
)
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-for-unit-tests")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.exams import router

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

exams_app = FastAPI()
exams_app.include_router(router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(exams_app, raise_server_exceptions=False) as test_client:
        yield test_client


def create_test_token():
    return jwt.encode(
        {"sub": "1", "firstName": "Khushi", "lastName": "Kishan", "role": "instructor"},
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers():
    return {"Authorization": f"Bearer {create_test_token()}"}


def _sample_exam_row(user_id: int, offering_id: int = 2, exam_title: str = "Midterm 1"):
    return {
        "exam_id": 1,
        "offering_id": offering_id,
        "created_by_user_id": user_id,
        "exam_title": exam_title,
        "exam_date": date(2026, 10, 15),
        "instructions": "Answer all questions.",
        "total_marks": 100.0,
        "status": "draft",
        "created_at": datetime(2026, 6, 8, 12, 0, 0),
    }


def _make_mock_db(fetch_return=None, fetchrow_return=None):
    db = AsyncMock()
    if fetch_return is not None:
        db.fetch.return_value = fetch_return
    if fetchrow_return is not None:
        db.fetchrow.return_value = fetchrow_return
    return db


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = exams_app.dependency_overrides.get(get_db)
    exams_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            exams_app.dependency_overrides[get_db] = prev
        else:
            exams_app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(_make_mock_db()):
        yield


def test_list_exams_returns_exam_list(client):
    with db_override(_make_mock_db(fetch_return=[_sample_exam_row(1)])):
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


def test_create_exam_returns_draft_exam(client):
    with db_override(_make_mock_db(fetchrow_return=_sample_exam_row(1))):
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


def test_create_exam_rejects_empty_title(client):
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


def test_create_exam_rejects_negative_total_marks(client):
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

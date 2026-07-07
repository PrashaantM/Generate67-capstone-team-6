"""
Tests for admin user-management endpoints.

Endpoints under test:
    POST  /api/v1/admin/users  – create instructor account (admin only)
    GET   /api/v1/admin/users  – list instructor accounts   (admin only)
    GET   /api/v1/admin/stats  – instructor statistics       (admin only)

These tests run without Docker / a live Postgres instance by:
  - Building a minimal FastAPI app (no lifespan DB pool) with just the admin router.
  - Using an autouse fixture to install a no-op DB mock for every test.
  - Using db_override() to swap in test-specific DB behaviour where needed.
  - Patching hash_password so tests are not coupled to the bcrypt install.
"""

import os
from contextlib import contextmanager
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.admin import router as admin_router

load_dotenv()

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

# ---------------------------------------------------------------------------
# Minimal test app – no lifespan, no DB pool startup
# ---------------------------------------------------------------------------

test_app = FastAPI()
test_app.include_router(admin_router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(test_app, raise_server_exceptions=False) as c:
        yield c


# ---------------------------------------------------------------------------
# Token helpers
# ---------------------------------------------------------------------------

def make_admin_token(user_id: int = 1) -> str:
    return jwt.encode({"sub": str(user_id), "role": "admin"}, SECRET_KEY, algorithm="HS256")


def make_instructor_token(user_id: int = 2) -> str:
    return jwt.encode({"sub": str(user_id), "role": "instructor"}, SECRET_KEY, algorithm="HS256")


ADMIN_HEADERS = {"Authorization": f"Bearer {make_admin_token()}"}
INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token()}"}


# ---------------------------------------------------------------------------
# DB mock helpers
# ---------------------------------------------------------------------------

class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


def _make_mock_db(fetchrow_side_effect=None, fetch_return=None, fetchrow_return=None):
    db = AsyncMock()
    db.transaction = MagicMock(return_value=_FakeTransaction())
    if fetchrow_side_effect is not None:
        db.fetchrow.side_effect = fetchrow_side_effect
    elif fetchrow_return is not None:
        db.fetchrow.return_value = fetchrow_return
    if fetch_return is not None:
        db.fetch.return_value = fetch_return
    return db


@contextmanager
def db_override(mock_db):
    """Temporarily installs mock_db as the get_db override and restores previous."""
    async def _override():
        yield mock_db

    prev = test_app.dependency_overrides.get(get_db)
    test_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            test_app.dependency_overrides[get_db] = prev
        else:
            test_app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def _default_db():
    """Every test gets a no-op DB mock unless it installs its own via db_override."""
    with db_override(_make_mock_db()):
        yield


# ---------------------------------------------------------------------------
# POST /api/v1/admin/users – create instructor
# ---------------------------------------------------------------------------

class TestCreateInstructor:
    NEW_INSTRUCTOR = {
        "first_name": "Jane",
        "last_name": "Smith",
        "email": "j.smith@university.edu",
        "password": "securepass1",
        "department": "Computer Science",
        "is_active": True,
    }

    CREATED_ROW = {
        "user_id": 10,
        "first_name": "Jane",
        "last_name": "Smith",
        "email": "j.smith@university.edu",
        "role": "instructor",
        "is_active": True,
        "department": "Computer Science",
        "last_login": None,
        "created_at": "2026-06-11T00:00:00",
    }

    def _row_fetchrow(self, created_row=None):
        row = created_row or self.CREATED_ROW

        def side(query, *args):
            if "SELECT user_id" in query:
                return None
            return row

        return side

    def test_creates_instructor_returns_201(self, client):
        mock_db = _make_mock_db(fetchrow_side_effect=self._row_fetchrow())
        with db_override(mock_db), patch("app.routers.admin.hash_password", return_value="$2b$hashed"):
            response = client.post(
                "/api/v1/admin/users",
                json=self.NEW_INSTRUCTOR,
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 201
        body = response.json()
        assert body["email"] == "j.smith@university.edu"
        assert body["role"] == "instructor"
        assert "password_hash" not in body

    def test_password_is_hashed_not_stored_plain(self, client):
        captured = {}

        async def fake_fetchrow(query, *args):
            if "SELECT user_id" in query:
                return None
            captured["password_arg"] = args[3]
            return {**self.CREATED_ROW, "department": None}

        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = fake_fetchrow

        fake_hash = "$2b$12$fakehashedvalue"
        with db_override(mock_db), patch("app.routers.admin.hash_password", return_value=fake_hash) as mock_hash:
            client.post("/api/v1/admin/users", json=self.NEW_INSTRUCTOR, headers=ADMIN_HEADERS)

        mock_hash.assert_called_once_with("securepass1")
        assert captured.get("password_arg") == fake_hash
        assert captured["password_arg"] != "securepass1"

    def test_duplicate_email_returns_409(self, client):
        mock_db = _make_mock_db(fetchrow_return={"user_id": 5})
        with db_override(mock_db):
            response = client.post(
                "/api/v1/admin/users",
                json=self.NEW_INSTRUCTOR,
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 409
        assert "already exists" in response.json()["detail"]

    def test_instructor_cannot_create_account(self, client):
        response = client.post(
            "/api/v1/admin/users",
            json=self.NEW_INSTRUCTOR,
            headers=INSTRUCTOR_HEADERS,
        )
        assert response.status_code == 403

    def test_unauthenticated_returns_403(self, client):
        response = client.post("/api/v1/admin/users", json=self.NEW_INSTRUCTOR)
        assert response.status_code == 403

    def test_missing_required_fields_returns_422(self, client):
        response = client.post(
            "/api/v1/admin/users",
            json={"email": "only@email.com"},
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 422

    def test_password_too_short_returns_422(self, client):
        payload = {**self.NEW_INSTRUCTOR, "password": "short"}
        response = client.post(
            "/api/v1/admin/users",
            json=payload,
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 422

    def test_invalid_email_format_returns_422(self, client):
        payload = {**self.NEW_INSTRUCTOR, "email": "not-an-email"}
        response = client.post(
            "/api/v1/admin/users",
            json=payload,
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 422

    def test_department_is_optional(self, client):
        row = {**self.CREATED_ROW, "user_id": 12, "email": "nodept@university.edu", "department": None}
        mock_db = _make_mock_db(fetchrow_side_effect=self._row_fetchrow(row))
        payload = {k: v for k, v in self.NEW_INSTRUCTOR.items() if k != "department"}
        payload["email"] = "nodept@university.edu"

        with db_override(mock_db), patch("app.routers.admin.hash_password", return_value="$2b$hashed"):
            response = client.post(
                "/api/v1/admin/users",
                json=payload,
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 201
        assert response.json()["department"] is None


# ---------------------------------------------------------------------------
# GET /api/v1/admin/users – list instructors
# ---------------------------------------------------------------------------

class TestListInstructors:
    INSTRUCTOR_ROWS = [
        {
            "user_id": 2,
            "first_name": "Instructor",
            "last_name": "User",
            "email": "instructor@example.com",
            "role": "instructor",
            "is_active": True,
            "department": None,
            "last_login": None,
            "created_at": "2026-01-01T00:00:00",
        }
    ]

    def test_admin_gets_list(self, client):
        mock_db = _make_mock_db(fetch_return=self.INSTRUCTOR_ROWS)
        with db_override(mock_db):
            response = client.get("/api/v1/admin/users", headers=ADMIN_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert isinstance(body, list)
        assert body[0]["email"] == "instructor@example.com"
        assert "password_hash" not in body[0]

    def test_instructor_cannot_list(self, client):
        response = client.get("/api/v1/admin/users", headers=INSTRUCTOR_HEADERS)
        assert response.status_code == 403

    def test_unauthenticated_returns_403(self, client):
        response = client.get("/api/v1/admin/users")
        assert response.status_code == 403

    def test_empty_list_when_no_instructors(self, client):
        mock_db = _make_mock_db(fetch_return=[])
        with db_override(mock_db):
            response = client.get("/api/v1/admin/users", headers=ADMIN_HEADERS)

        assert response.status_code == 200
        assert response.json() == []


# ---------------------------------------------------------------------------
# GET /api/v1/admin/stats
# ---------------------------------------------------------------------------

class TestAdminStats:
    STATS_ROW = {
        "instructor_count": 5,
        "pending_count": 2,
        "active_count": 2,
        "inactive_count": 1,
    }

    def test_admin_gets_stats(self, client):
        mock_db = _make_mock_db(fetchrow_return=self.STATS_ROW)
        with db_override(mock_db):
            response = client.get("/api/v1/admin/stats", headers=ADMIN_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert body["instructor_count"] == 5
        assert body["pending_count"] == 2

    def test_instructor_cannot_access_stats(self, client):
        response = client.get("/api/v1/admin/stats", headers=INSTRUCTOR_HEADERS)
        assert response.status_code == 403

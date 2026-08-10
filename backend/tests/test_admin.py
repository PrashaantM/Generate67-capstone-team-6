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

_app = FastAPI()
_app.include_router(admin_router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(_app, raise_server_exceptions=False) as c:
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

    prev = _app.dependency_overrides.get(get_db)
    _app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            _app.dependency_overrides[get_db] = prev
        else:
            _app.dependency_overrides.pop(get_db, None)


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
        "activated_at": None,
    }

    @pytest.fixture(autouse=True)
    def _mock_activation_email(self):
        # Account creation always issues an activation email; stub it out so
        # these DB-mocked tests never touch the network regardless of the
        # machine's real EMAIL_BACKEND/SMTP config.
        with patch(
            "app.routers.admin.send_account_activation_email", return_value=True
        ) as mock_send:
            yield mock_send

    def _row_fetchrow(self, created_row=None):
        row = created_row or self.CREATED_ROW

        def side(query, *args):
            if "SELECT user_id" in query:
                return None
            return row

        return side

    def test_creates_instructor_returns_201(self, client):
        mock_db = _make_mock_db(fetchrow_side_effect=self._row_fetchrow())
        with db_override(mock_db):
            response = client.post(
                "/api/v1/admin/users",
                json=self.NEW_INSTRUCTOR,
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 201
        body = response.json()
        assert body["email"] == "j.smith@university.edu"
        assert body["role"] == "instructor"
        assert body["activated_at"] is None
        assert body["activation_email_sent"] is True
        assert "password_hash" not in body
        assert "password" not in body

    def test_creates_instructor_with_random_unusable_password(self, client, _mock_activation_email):
        captured = {}

        async def fake_fetchrow(query, *args):
            if "SELECT user_id" in query:
                return None
            captured["password_arg"] = args[3]
            return {**self.CREATED_ROW, "department": None}

        mock_db = _make_mock_db(fetchrow_side_effect=fake_fetchrow)

        with db_override(mock_db), patch(
            "app.routers.admin.hash_password", wraps=lambda raw: f"hashed:{raw}"
        ) as mock_hash:
            client.post("/api/v1/admin/users", json=self.NEW_INSTRUCTOR, headers=ADMIN_HEADERS)

        # The admin never supplies a password anymore — the account gets a
        # securely random, unusable one until the instructor activates.
        mock_hash.assert_called_once()
        raw_password = mock_hash.call_args.args[0]
        assert len(raw_password) >= 32
        assert captured.get("password_arg") == f"hashed:{raw_password}"

    def test_creates_instructor_issues_activation_email(self, client, _mock_activation_email):
        mock_db = _make_mock_db(fetchrow_side_effect=self._row_fetchrow())
        with db_override(mock_db), patch("app.routers.admin.hash_password", return_value="$2b$hashed"):
            client.post("/api/v1/admin/users", json=self.NEW_INSTRUCTOR, headers=ADMIN_HEADERS)

        _mock_activation_email.assert_called_once()
        assert _mock_activation_email.call_args.args[0] == "j.smith@university.edu"

    def test_activation_email_failure_still_returns_201(self, client):
        mock_db = _make_mock_db(fetchrow_side_effect=self._row_fetchrow())
        with db_override(mock_db), patch(
            "app.routers.admin.send_account_activation_email", return_value=False
        ), patch("app.routers.admin.hash_password", return_value="$2b$hashed"):
            response = client.post(
                "/api/v1/admin/users",
                json=self.NEW_INSTRUCTOR,
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 201
        assert response.json()["activation_email_sent"] is False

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

    def test_duplicate_email_is_case_insensitive(self, client):
        looked_up = {}

        async def fake_fetchrow(query, *args):
            if "SELECT user_id" in query and "LOWER(email)" in query:
                looked_up["email"] = args[0]
                return {"user_id": 5}
            return None

        mock_db = _make_mock_db(fetchrow_side_effect=fake_fetchrow)
        with db_override(mock_db):
            response = client.post(
                "/api/v1/admin/users",
                json={**self.NEW_INSTRUCTOR, "email": "J.Smith@University.EDU"},
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 409
        assert looked_up["email"] == "j.smith@university.edu"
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
# POST /api/v1/admin/users/{user_id}/resend-activation
# ---------------------------------------------------------------------------

class TestResendActivation:
    PENDING_ROW = {"user_id": 10, "email": "j.smith@university.edu"}

    def test_resends_activation_for_pending_instructor(self, client):
        mock_db = _make_mock_db(fetchrow_return=self.PENDING_ROW)
        with db_override(mock_db), patch(
            "app.routers.admin.send_account_activation_email", return_value=True
        ) as mock_send:
            response = client.post(
                "/api/v1/admin/users/10/resend-activation",
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 200
        assert response.json() == {"activation_email_sent": True}
        mock_send.assert_called_once()
        assert mock_send.call_args.args[0] == "j.smith@university.edu"

    def test_unknown_or_already_activated_returns_404(self, client):
        mock_db = _make_mock_db(fetchrow_side_effect=lambda *args, **kwargs: None)
        with db_override(mock_db):
            response = client.post(
                "/api/v1/admin/users/999/resend-activation",
                headers=ADMIN_HEADERS,
            )

        assert response.status_code == 404

    def test_instructor_cannot_resend_activation(self, client):
        response = client.post(
            "/api/v1/admin/users/10/resend-activation",
            headers=INSTRUCTOR_HEADERS,
        )
        assert response.status_code == 403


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
            "activated_at": "2026-01-01T00:00:00",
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
        "active_course_count": 3,
        "exam_count": 12,
        "result_row_count": 40,
        "audit_event_count": 99,
    }

    def test_admin_gets_stats(self, client):
        mock_db = _make_mock_db(fetchrow_return=self.STATS_ROW)
        with db_override(mock_db):
            response = client.get("/api/v1/admin/stats", headers=ADMIN_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert body["instructor_count"] == 5
        assert body["pending_count"] == 2
        assert body["active_course_count"] == 3
        assert body["exam_count"] == 12
        assert body["result_row_count"] == 40
        assert body["audit_event_count"] == 99

    def test_admin_stats_view_writes_success_audit_only_on_retry(self, client):
        mock_db = _make_mock_db(fetchrow_return=self.STATS_ROW)
        with db_override(mock_db), patch(
            "app.routers.admin.write_audit_log",
            new_callable=AsyncMock,
        ) as audit:
            routine = client.get("/api/v1/admin/stats", headers=ADMIN_HEADERS)
            retry = client.get(
                "/api/v1/admin/stats",
                headers=ADMIN_HEADERS,
                params={"context": "retry"},
            )

        assert routine.status_code == 200
        assert retry.status_code == 200
        # Routine Overview loads must not spam audit_log / Recent activity.
        assert audit.await_count == 1
        kwargs = audit.await_args.kwargs
        assert kwargs["action"] == "admin.stats.view"
        assert kwargs["success"] is True
        assert kwargs["details"] == "retry"

    def test_admin_stats_routine_load_writes_zero_audit_events(self, client):
        """A plain Overview page load (no ?context=retry) must never touch audit_log."""
        mock_db = _make_mock_db(fetchrow_return=self.STATS_ROW)
        with db_override(mock_db), patch(
            "app.routers.admin.write_audit_log",
            new_callable=AsyncMock,
        ) as audit:
            response = client.get("/api/v1/admin/stats", headers=ADMIN_HEADERS)

        assert response.status_code == 200
        audit.assert_not_awaited()

    def test_admin_stats_failure_writes_failure_audit(self, client):
        mock_db = _make_mock_db()
        mock_db.fetchrow.side_effect = RuntimeError("db down")
        with db_override(mock_db), patch(
            "app.routers.admin.write_audit_log",
            new_callable=AsyncMock,
        ) as audit:
            response = client.get("/api/v1/admin/stats", headers=ADMIN_HEADERS)

        assert response.status_code == 500
        audit.assert_awaited_once()
        kwargs = audit.await_args.kwargs
        assert kwargs["action"] == "admin.stats.view"
        assert kwargs["success"] is False
        assert kwargs["details"] == "view"

    def test_admin_stats_repeated_failed_retries_write_one_audit_each(self, client):
        """Two separate failed ?context=retry calls must write exactly two failure
        rows (one per request), never zero or duplicated per-call writes."""
        mock_db = _make_mock_db()
        mock_db.fetchrow.side_effect = RuntimeError("db down")
        with db_override(mock_db), patch(
            "app.routers.admin.write_audit_log",
            new_callable=AsyncMock,
        ) as audit:
            first = client.get(
                "/api/v1/admin/stats", headers=ADMIN_HEADERS, params={"context": "retry"}
            )
            second = client.get(
                "/api/v1/admin/stats", headers=ADMIN_HEADERS, params={"context": "retry"}
            )

        assert first.status_code == 500
        assert second.status_code == 500
        assert audit.await_count == 2
        for call in audit.await_args_list:
            assert call.kwargs["action"] == "admin.stats.view"
            assert call.kwargs["success"] is False
            assert call.kwargs["details"] == "retry"

    def test_admin_stats_failure_survives_audit_writer_failure(self, client, caplog):
        """If the stats query fails AND the audit writer itself can't reach the DB,
        the client must still see the original failure (500) — not an unrelated
        error from inside the audit writer — and the audit failure must still be
        logged rather than disappearing silently."""
        mock_db = _make_mock_db()
        mock_db.fetchrow.side_effect = RuntimeError("db down")
        mock_db.execute.side_effect = RuntimeError("audit insert also failed")

        with db_override(mock_db), caplog.at_level("WARNING"):
            response = client.get("/api/v1/admin/stats", headers=ADMIN_HEADERS)

        assert response.status_code == 500
        assert any(
            "Failed to write audit log entry" in record.message
            for record in caplog.records
        )

    def test_instructor_cannot_access_stats(self, client):
        response = client.get("/api/v1/admin/stats", headers=INSTRUCTOR_HEADERS)
        assert response.status_code == 403

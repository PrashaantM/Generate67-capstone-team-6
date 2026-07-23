"""
Tests for god-admin invite endpoints (POST/GET /admin/admins).
"""

import os
from contextlib import contextmanager
from datetime import datetime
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

test_app = FastAPI()
test_app.include_router(admin_router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(test_app, raise_server_exceptions=False) as c:
        yield c


def make_admin_token(user_id: int = 1) -> str:
    return jwt.encode({"sub": str(user_id), "role": "admin"}, SECRET_KEY, algorithm="HS256")


ADMIN_HEADERS = {"Authorization": f"Bearer {make_admin_token(1)}"}


class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


def _make_mock_db(*, fetchval_return=None, fetchrow_side_effect=None, fetch_return=None):
    db = AsyncMock()
    db.transaction = MagicMock(return_value=_FakeTransaction())
    db.fetchval = AsyncMock(return_value=fetchval_return)
    db.execute = AsyncMock()
    if fetchrow_side_effect is not None:
        db.fetchrow.side_effect = fetchrow_side_effect
    else:
        db.fetchrow = AsyncMock(return_value=None)
    db.fetch = AsyncMock(return_value=fetch_return or [])
    return db


@contextmanager
def db_override(mock_db):
    test_app.dependency_overrides[get_db] = lambda: mock_db
    try:
        yield
    finally:
        test_app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(_make_mock_db(fetchval_return="admin@example.com")):
        yield


def test_create_admin_requires_god_admin(client, monkeypatch):
    monkeypatch.setenv("GOD_ADMIN_EMAIL", "admin@example.com")
    db = _make_mock_db(fetchval_return="other-admin@example.com")
    with db_override(db):
        response = client.post(
            "/api/v1/admin/admins",
            headers=ADMIN_HEADERS,
            json={
                "first_name": "Pat",
                "last_name": "Lee",
                "email": "pat.lee@example.com",
            },
        )
    assert response.status_code == 403
    assert "God admin" in response.json()["detail"]


def test_create_admin_sends_activation_email(client, monkeypatch):
    monkeypatch.setenv("GOD_ADMIN_EMAIL", "admin@example.com")
    monkeypatch.setenv("ENVIRONMENT", "development")

    created = {
        "user_id": 9,
        "first_name": "Pat",
        "last_name": "Lee",
        "email": "pat.lee@example.com",
        "role": "admin",
        "is_active": True,
        "department": None,
        "last_login": None,
        "created_at": datetime(2026, 7, 23),
        "activated_at": None,
    }

    calls = {"email": 0}

    async def fetchrow_side_effect(query, *args):
        if 'SELECT user_id FROM "user" WHERE email' in query:
            return None
        if "INSERT INTO \"user\"" in query or "INSERT INTO \"user\"" in query.replace("\n", " "):
            return created
        if "RETURNING" in query:
            return created
        return created

    db = _make_mock_db(
        fetchval_return="admin@example.com",
        fetchrow_side_effect=fetchrow_side_effect,
    )

    def _fake_email(*args, **kwargs):
        calls["email"] += 1
        return True

    with (
        db_override(db),
        patch("app.routers.admin.hash_password", return_value="hashed"),
        patch("app.routers.admin._email_activation_code", side_effect=_fake_email),
        patch("app.routers.admin.write_audit_log", new_callable=AsyncMock),
        patch("app.routers.admin._write_activation_code", new_callable=AsyncMock, return_value="123456"),
    ):
        response = client.post(
            "/api/v1/admin/admins",
            headers=ADMIN_HEADERS,
            json={
                "first_name": "Pat",
                "last_name": "Lee",
                "email": "pat.lee@example.com",
            },
        )

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "pat.lee@example.com"
    assert body["role"] == "admin"
    assert body["activation_email_sent"] is True
    assert body["is_god_admin"] is False
    assert calls["email"] == 1


def test_create_admin_rejects_god_admin_email(client, monkeypatch):
    monkeypatch.setenv("GOD_ADMIN_EMAIL", "admin@example.com")
    db = _make_mock_db(fetchval_return="admin@example.com")
    with db_override(db):
        response = client.post(
            "/api/v1/admin/admins",
            headers=ADMIN_HEADERS,
            json={
                "first_name": "God",
                "last_name": "Clone",
                "email": "admin@example.com",
            },
        )
    assert response.status_code == 400
    assert "reserved for the god admin" in response.json()["detail"]


def test_list_admins_god_only(client, monkeypatch):
    monkeypatch.setenv("GOD_ADMIN_EMAIL", "admin@example.com")
    rows = [
        {
            "user_id": 1,
            "first_name": "Root",
            "last_name": "Admin",
            "email": "admin@example.com",
            "role": "admin",
            "is_active": True,
            "department": None,
            "last_login": None,
            "created_at": datetime(2026, 1, 1),
            "activated_at": datetime(2026, 1, 1),
        }
    ]
    db = _make_mock_db(fetchval_return="admin@example.com", fetch_return=rows)
    with db_override(db):
        response = client.get("/api/v1/admin/admins", headers=ADMIN_HEADERS)
    assert response.status_code == 200
    body = response.json()
    assert len(body) == 1
    assert body[0]["is_god_admin"] is True


def test_get_god_admin_email_falls_back_only_in_development(monkeypatch):
    from app.services.god_admin import get_god_admin_email

    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("GOD_ADMIN_EMAIL", raising=False)
    assert get_god_admin_email() == "admin@example.com"

    monkeypatch.setenv("ENVIRONMENT", "testing")
    monkeypatch.delenv("GOD_ADMIN_EMAIL", raising=False)
    assert get_god_admin_email() == "admin@example.com"

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("GOD_ADMIN_EMAIL", raising=False)
    with pytest.raises(RuntimeError, match="GOD_ADMIN_EMAIL"):
        get_god_admin_email()


def test_validate_god_admin_config_requires_email_outside_development(monkeypatch):
    from app.services.god_admin import validate_god_admin_config

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("GOD_ADMIN_EMAIL", "   ")
    with pytest.raises(RuntimeError, match="GOD_ADMIN_EMAIL"):
        validate_god_admin_config()

    monkeypatch.setenv("GOD_ADMIN_EMAIL", "owner@example.com")
    validate_god_admin_config()


@pytest.mark.asyncio
async def test_validate_god_admin_user_rejects_missing_inactive_and_non_admin(monkeypatch):
    from app.services.god_admin import validate_god_admin_user

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("GOD_ADMIN_EMAIL", "owner@example.com")

    class FakeDB:
        def __init__(self, row):
            self.row = row

        async def fetchrow(self, query, *args):
            return self.row

    with pytest.raises(RuntimeError, match="does not match any user"):
        await validate_god_admin_user(FakeDB(None))

    with pytest.raises(RuntimeError, match="must be an admin"):
        await validate_god_admin_user(
            FakeDB({"role": "instructor", "is_active": True, "activated_at": datetime(2026, 1, 1)})
        )

    with pytest.raises(RuntimeError, match="inactive"):
        await validate_god_admin_user(
            FakeDB({"role": "admin", "is_active": False, "activated_at": datetime(2026, 1, 1)})
        )

    with pytest.raises(RuntimeError, match="not activated"):
        await validate_god_admin_user(
            FakeDB({"role": "admin", "is_active": True, "activated_at": None})
        )

    await validate_god_admin_user(
        FakeDB({"role": "admin", "is_active": True, "activated_at": datetime(2026, 1, 1)})
    )


def test_create_admin_forces_active_invite(client, monkeypatch):
    monkeypatch.setenv("GOD_ADMIN_EMAIL", "admin@example.com")
    monkeypatch.setenv("ENVIRONMENT", "development")

    created = {
        "user_id": 11,
        "first_name": "Forced",
        "last_name": "Active",
        "email": "forced.active@example.com",
        "role": "admin",
        "is_active": True,
        "department": None,
        "last_login": None,
        "created_at": datetime(2026, 7, 23),
        "activated_at": None,
    }

    insert_args = {}

    async def fetchrow_side_effect(query, *args):
        if 'SELECT user_id FROM "user" WHERE email' in query:
            return None
        insert_args["values"] = args
        return created

    db = _make_mock_db(
        fetchval_return="admin@example.com",
        fetchrow_side_effect=fetchrow_side_effect,
    )

    with (
        db_override(db),
        patch("app.routers.admin.hash_password", return_value="hashed"),
        patch("app.routers.admin._email_activation_code", return_value=True),
        patch("app.routers.admin.write_audit_log", new_callable=AsyncMock),
        patch(
            "app.routers.admin._write_activation_code",
            new_callable=AsyncMock,
            return_value="123456",
        ),
    ):
        response = client.post(
            "/api/v1/admin/admins",
            headers=ADMIN_HEADERS,
            json={
                "first_name": "Forced",
                "last_name": "Active",
                "email": "forced.active@example.com",
                "is_active": False,
            },
        )

    assert response.status_code == 201
    # CreateAdminRequest no longer accepts is_active; invite is always active.
    assert insert_args["values"][4] is True

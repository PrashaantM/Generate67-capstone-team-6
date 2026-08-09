"""Tests for FR12.2 Legal & Privacy Notice acceptance."""

from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.routers import auth as auth_router
from app.schemas.auth import LegalNoticeAcceptRequest
from app.services.legal_notice import LEGAL_NOTICE_VERSION


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_login_reports_legal_notice_not_accepted(client):
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "password123"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["legal_notice_accepted"] is False
    assert body["user"]["legal_notice_version"] is None


def _reset_legal_notice(email: str) -> None:
    """Clear acceptance without re-applying the full init schema (fragile on a live DB)."""
    import os

    import psycopg2

    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        pytest.skip("DATABASE_URL not set")
    conn = psycopg2.connect(db_url)
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE "user"
                SET legal_notice_accepted_at = NULL, legal_notice_version = NULL
                WHERE email = %s
                """,
                (email,),
            )
        conn.commit()
    finally:
        conn.close()


def test_accept_legal_notice_then_login_shows_accepted(client):
    email = "instructor@example.com"
    _reset_legal_notice(email)
    try:
        login = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "password123"},
        )
        assert login.status_code == 200
        token = login.json()["access_token"]
        assert login.json()["user"]["legal_notice_accepted"] is False

        accept = client.post(
            "/api/v1/auth/legal-notice/accept",
            json={"version": LEGAL_NOTICE_VERSION},
            headers=_auth_header(token),
        )
        assert accept.status_code == 200
        assert accept.json()["legal_notice_accepted"] is True
        assert accept.json()["legal_notice_version"] == LEGAL_NOTICE_VERSION

        again = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "password123"},
        )
        assert again.status_code == 200
        assert again.json()["user"]["legal_notice_accepted"] is True
        assert again.json()["user"]["legal_notice_version"] == LEGAL_NOTICE_VERSION

        second = client.post(
            "/api/v1/auth/legal-notice/accept",
            json={"version": LEGAL_NOTICE_VERSION},
            headers=_auth_header(token),
        )
        assert second.status_code == 200
        assert "already accepted" in second.json()["message"].lower()

        third = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "password123"},
        )
        assert third.status_code == 200
        assert third.json()["user"]["legal_notice_accepted"] is True
    finally:
        _reset_legal_notice(email)


def test_accept_legal_notice_rejects_bad_version(client):
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "password123"},
    )
    token = login.json()["access_token"]

    response = client.post(
        "/api/v1/auth/legal-notice/accept",
        json={"version": "9.9"},
        headers=_auth_header(token),
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Unsupported legal notice version"


def test_accept_legal_notice_requires_auth(client):
    response = client.post(
        "/api/v1/auth/legal-notice/accept",
        json={"version": LEGAL_NOTICE_VERSION},
    )
    assert response.status_code in (401, 403)


def test_accept_legal_notice_rejects_bad_token(client):
    response = client.post(
        "/api/v1/auth/legal-notice/accept",
        json={"version": LEGAL_NOTICE_VERSION},
        headers=_auth_header("not.a.real.jwt"),
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_accept_legal_notice_rejects_inactive_user():
    db = AsyncMock()
    db.fetchrow = AsyncMock(
        return_value={
            "user_id": 999001,
            "email": "inactive-legal@example.com",
            "is_active": False,
            "activated_at": "2026-01-01",
            "legal_notice_accepted_at": None,
            "legal_notice_version": None,
        }
    )

    with pytest.raises(HTTPException) as exc_info:
        await auth_router.accept_legal_notice(
            LegalNoticeAcceptRequest(version=LEGAL_NOTICE_VERSION),
            current_user={"sub": "999001", "role": "instructor"},
            db=db,
        )

    assert exc_info.value.status_code == 403
    assert "cannot accept" in exc_info.value.detail.lower()
    db.execute.assert_not_called()


@pytest.mark.asyncio
async def test_accept_legal_notice_rejects_unactivated_user():
    db = AsyncMock()
    db.fetchrow = AsyncMock(
        return_value={
            "user_id": 999002,
            "email": "pending-legal@example.com",
            "is_active": True,
            "activated_at": None,
            "legal_notice_accepted_at": None,
            "legal_notice_version": None,
        }
    )

    with pytest.raises(HTTPException) as exc_info:
        await auth_router.accept_legal_notice(
            LegalNoticeAcceptRequest(version=LEGAL_NOTICE_VERSION),
            current_user={"sub": "999002", "role": "instructor"},
            db=db,
        )

    assert exc_info.value.status_code == 403
    db.execute.assert_not_called()

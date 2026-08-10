"""Tests for FR12.2 Legal & Privacy Notice acceptance."""

from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import _cors_origins, app
from app.routers import auth as auth_router
from app.schemas.auth import LegalNoticeAcceptRequest
from app.services.legal_notice import (
    LEGAL_NOTICE_REQUIRED_DETAIL,
    LEGAL_NOTICE_VERSION,
)


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _set_legal_notice(email: str, *, accepted_at: str | None, version: str | None) -> None:
    """Set acceptance columns without re-applying the full init schema."""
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
                SET legal_notice_accepted_at = %s, legal_notice_version = %s
                WHERE email = %s
                """,
                (accepted_at, version, email),
            )
        conn.commit()
    finally:
        conn.close()


def _reset_legal_notice(email: str) -> None:
    _set_legal_notice(email, accepted_at=None, version=None)


def test_login_reports_legal_notice_not_accepted(client):
    email = "admin@example.com"
    _reset_legal_notice(email)
    try:
        response = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "password123"},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["user"]["legal_notice_accepted"] is False
        assert body["user"]["legal_notice_version"] is None
    finally:
        _set_legal_notice(
            email,
            accepted_at="2026-01-01T00:00:00+00:00",
            version=LEGAL_NOTICE_VERSION,
        )


def test_unaccepted_token_cannot_access_protected_resource(client):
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

        blocked = client.get("/api/v1/exams", headers=_auth_header(token))
        assert blocked.status_code == 403
        assert blocked.json()["detail"] == LEGAL_NOTICE_REQUIRED_DETAIL

        accept = client.post(
            "/api/v1/auth/legal-notice/accept",
            json={"version": LEGAL_NOTICE_VERSION},
            headers=_auth_header(token),
        )
        assert accept.status_code == 200

        allowed = client.get("/api/v1/exams", headers=_auth_header(token))
        assert allowed.status_code == 200
    finally:
        _set_legal_notice(
            email,
            accepted_at="2026-01-01T00:00:00+00:00",
            version=LEGAL_NOTICE_VERSION,
        )


def test_stale_notice_version_blocks_protected_resource_until_reaccept(client):
    email = "instructor@example.com"
    _set_legal_notice(
        email,
        accepted_at="2026-01-01T00:00:00+00:00",
        version="0.9",
    )
    try:
        login = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "password123"},
        )
        assert login.status_code == 200
        token = login.json()["access_token"]
        assert login.json()["user"]["legal_notice_accepted"] is False

        blocked = client.get("/api/v1/exams", headers=_auth_header(token))
        assert blocked.status_code == 403
        assert blocked.json()["detail"] == LEGAL_NOTICE_REQUIRED_DETAIL

        accept = client.post(
            "/api/v1/auth/legal-notice/accept",
            json={"version": LEGAL_NOTICE_VERSION},
            headers=_auth_header(token),
        )
        assert accept.status_code == 200

        allowed = client.get("/api/v1/exams", headers=_auth_header(token))
        assert allowed.status_code == 200
    finally:
        _set_legal_notice(
            email,
            accepted_at="2026-01-01T00:00:00+00:00",
            version=LEGAL_NOTICE_VERSION,
        )


def test_gate_403_carries_cors_headers(client):
    """
    The gate short-circuits before the route, so it only picks up CORS headers
    while CORSMiddleware stays registered outside it (see app/main.py). Without
    them the browser blocks the 403 and the SPA sees an opaque network error
    instead of the detail it redirects to /accept-legal-notice on.
    """
    email = "instructor@example.com"
    # Taken from the app rather than hardcoded: CORS_ORIGINS is configurable.
    origin = _cors_origins[0]
    _reset_legal_notice(email)
    try:
        login = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "password123"},
            headers={"Origin": origin},
        )
        assert login.status_code == 200
        token = login.json()["access_token"]

        blocked = client.get(
            "/api/v1/exams",
            headers={**_auth_header(token), "Origin": origin},
        )
        assert blocked.status_code == 403
        assert blocked.json()["detail"] == LEGAL_NOTICE_REQUIRED_DETAIL
        assert blocked.headers.get("access-control-allow-origin") == origin
    finally:
        _set_legal_notice(
            email,
            accepted_at="2026-01-01T00:00:00+00:00",
            version=LEGAL_NOTICE_VERSION,
        )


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
        _set_legal_notice(
            email,
            accepted_at="2026-01-01T00:00:00+00:00",
            version=LEGAL_NOTICE_VERSION,
        )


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

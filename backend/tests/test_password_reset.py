"""
Tests for instructor password recovery (UR2.1 — Issue #283).
"""

import os
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security.passwords import hash_password, verify_password
from app.services.password_reset import hash_reset_token


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _extract_token_from_reset_url(reset_url: str) -> str:
    query = parse_qs(urlparse(reset_url).query)
    return query["token"][0]


def test_password_reset_request_success_returns_dev_reset_url(client, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()

    if os.getenv("ENVIRONMENT", "development") == "development":
        assert body["reset_url"]
        assert "token=" in body["reset_url"]


def test_password_reset_request_unknown_email_same_response(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "missing@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()
    assert body.get("reset_url") is None


def test_password_reset_request_admin_email_no_reset_url(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "admin@example.com"},
    )

    assert response.status_code == 200
    assert response.json().get("reset_url") is None


def test_password_reset_request_inactive_instructor_no_reset_url(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "deactivated@example.com"},
    )

    assert response.status_code == 200
    assert response.json().get("reset_url") is None


def test_password_reset_confirm_success_and_login_with_new_password(client, db_cursor, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    request_response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )
    reset_url = request_response.json().get("reset_url")
    assert reset_url

    token = _extract_token_from_reset_url(reset_url)
    new_password = "newSecurePass456"

    try:
        confirm_response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={"token": token, "new_password": new_password},
        )
        assert confirm_response.status_code == 200
        assert confirm_response.json()["message"] == "Password updated successfully"

        db_cursor.execute(
            'SELECT password_hash FROM "user" WHERE email = %s',
            ("instructor@example.com",),
        )
        password_hash = db_cursor.fetchone()[0]
        assert verify_password(new_password, password_hash)
        assert not verify_password("password123", password_hash)

        login_response = client.post(
            "/api/v1/auth/login",
            json={"email": "instructor@example.com", "password": new_password},
        )
        assert login_response.status_code == 200
    finally:
        # Restore seed password for other tests in the same session.
        db_cursor.execute(
            'UPDATE "user" SET password_hash = %s WHERE email = %s',
            (hash_password("password123"), "instructor@example.com"),
        )
        db_cursor.connection.commit()


def test_password_reset_confirm_invalid_token(client):
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": "not-a-valid-token-value", "new_password": "newSecurePass456"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid or expired reset token"


def test_password_reset_confirm_expired_token(client, db_cursor):
    raw_token = "expired-token-for-testing-only"
    token_hash = hash_reset_token(raw_token)

    db_cursor.execute(
        """
        INSERT INTO password_reset_token (user_id, token_hash, expires_at)
        VALUES (
            (SELECT user_id FROM "user" WHERE email = %s),
            %s,
            NOW() - INTERVAL '1 hour'
        )
        """,
        ("instructor@example.com", token_hash),
    )
    db_cursor.connection.commit()

    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": raw_token, "new_password": "newSecurePass456"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid or expired reset token"


def test_password_reset_confirm_rejects_short_password(client):
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": "short-token-not-valid-anyway", "new_password": "abc"},
    )

    assert response.status_code == 422

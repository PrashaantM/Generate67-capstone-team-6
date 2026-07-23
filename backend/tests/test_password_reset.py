"""
Tests for instructor password recovery (UR2.1 — Issue #283).
"""

import os

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security.passwords import hash_password, verify_password
from app.services.otp import MAX_OTP_ATTEMPTS, hash_otp_code


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_password_reset_request_success_returns_dev_otp(client, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()

    if os.getenv("ENVIRONMENT", "development") == "development":
        assert body["dev_otp"]
        assert len(body["dev_otp"]) == 6
        assert body["dev_otp"].isdigit()


def test_password_reset_request_unknown_email_same_response(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "missing@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()
    assert body.get("dev_otp") is None


def test_password_reset_request_admin_email_sends_otp(client, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "admin@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()
    assert body.get("dev_otp")
    assert len(body["dev_otp"]) == 6


def test_password_reset_request_inactive_instructor_no_otp(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "deactivated@example.com"},
    )

    assert response.status_code == 200
    assert response.json().get("dev_otp") is None


def test_password_reset_confirm_success_and_login_with_new_password(client, db_cursor, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    request_response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )
    otp_code = request_response.json().get("dev_otp")
    assert otp_code

    new_password = "newSecurePass456"

    try:
        confirm_response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": "instructor@example.com",
                "otp_code": otp_code,
                "new_password": new_password,
            },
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


def test_password_reset_confirm_invalid_code(client):
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "instructor@example.com",
            "otp_code": "000000",
            "new_password": "newSecurePass456",
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid or expired verification code"


def test_password_reset_confirm_unknown_email(client):
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "missing@example.com",
            "otp_code": "123456",
            "new_password": "newSecurePass456",
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid or expired verification code"


def test_password_reset_confirm_expired_code(client, db_cursor):
    raw_code = "111111"
    token_hash = hash_otp_code(raw_code)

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
        json={
            "email": "instructor@example.com",
            "otp_code": raw_code,
            "new_password": "newSecurePass456",
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid or expired verification code"


def test_password_reset_confirm_locks_out_after_max_attempts(client, db_cursor, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    request_response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )
    otp_code = request_response.json()["dev_otp"]

    for _ in range(MAX_OTP_ATTEMPTS):
        wrong_response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": "instructor@example.com",
                "otp_code": "000000",
                "new_password": "newSecurePass456",
            },
        )
        assert wrong_response.status_code == 400

    # Even the correct code is now rejected — the token is exhausted.
    correct_response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "instructor@example.com",
            "otp_code": otp_code,
            "new_password": "newSecurePass456",
        },
    )
    assert correct_response.status_code == 400
    assert correct_response.json()["detail"] == "Invalid or expired verification code"


def test_password_reset_confirm_rejects_short_password(client):
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "instructor@example.com",
            "otp_code": "123456",
            "new_password": "abc",
        },
    )

    assert response.status_code == 422


def test_password_reset_confirm_rejects_malformed_code(client):
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "instructor@example.com",
            "otp_code": "123",
            "new_password": "newSecurePass456",
        },
    )

    assert response.status_code == 422

"""
Tests for instructor account activation: an admin-created account is
unusable until the instructor verifies an emailed code and sets their own
password (POST /auth/account-activation/confirm).
"""

import os
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from jose import jwt

from app.main import app
from app.security.passwords import verify_password
from app.services.otp import MAX_OTP_ATTEMPTS, hash_otp_code


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _admin_headers(db_cursor):
    db_cursor.execute('SELECT user_id FROM "user" WHERE email = %s', ("admin@example.com",))
    admin_id = db_cursor.fetchone()[0]
    token = jwt.encode(
        {"sub": str(admin_id), "role": "admin"},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _create_pending_instructor(client, db_cursor, email):
    captured = {}

    def _fake_send_activation_email(to_email, otp_code, expiry_minutes, activation_url):
        captured["to_email"] = to_email
        captured["otp_code"] = otp_code
        return True

    with patch(
        "app.routers.admin.send_account_activation_email",
        _fake_send_activation_email,
    ):
        response = client.post(
            "/api/v1/admin/users",
            json={
                "first_name": "Pending",
                "last_name": "Instructor",
                "email": email,
                "is_active": True,
            },
            headers=_admin_headers(db_cursor),
        )

    assert response.status_code == 201, response.text
    return response.json(), captured["otp_code"]


def _cleanup_user(db_cursor, email):
    db_cursor.execute('DELETE FROM "user" WHERE email = %s', (email,))
    db_cursor.connection.commit()


def test_created_instructor_is_pending_and_cannot_login(client, db_cursor):
    email = "pending-1@example.com"
    try:
        created, _ = _create_pending_instructor(client, db_cursor, email)
        assert created["activated_at"] is None
        assert created["activation_email_sent"] is True

        login_response = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "whatever-not-set-by-admin"},
        )
        assert login_response.status_code == 403
        assert "activat" in login_response.json()["detail"].lower()
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_success_and_login_with_new_password(client, db_cursor):
    email = "pending-2@example.com"
    try:
        _, otp_code = _create_pending_instructor(client, db_cursor, email)
        new_password = "instructorChosenPass1"

        confirm_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": otp_code, "new_password": new_password},
        )
        assert confirm_response.status_code == 200
        assert confirm_response.json()["message"] == "Account activated successfully"

        db_cursor.execute('SELECT password_hash, activated_at FROM "user" WHERE email = %s', (email,))
        password_hash, activated_at = db_cursor.fetchone()
        assert verify_password(new_password, password_hash)
        assert activated_at is not None

        login_response = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": new_password},
        )
        assert login_response.status_code == 200
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_invalid_code(client, db_cursor):
    email = "pending-3@example.com"
    try:
        _create_pending_instructor(client, db_cursor, email)

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "000000", "new_password": "newSecurePass456"},
        )
        assert response.status_code == 400
        assert response.json()["detail"] == "Invalid or expired activation code"
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_unknown_email(client):
    response = client.post(
        "/api/v1/auth/account-activation/confirm",
        json={"email": "missing@example.com", "otp_code": "123456", "new_password": "newSecurePass456"},
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid or expired activation code"


def test_activation_confirm_expired_code(client, db_cursor):
    email = "pending-4@example.com"
    try:
        created, _ = _create_pending_instructor(client, db_cursor, email)
        raw_code = "222222"
        token_hash = hash_otp_code(raw_code)

        db_cursor.execute(
            """
            INSERT INTO account_activation_token (user_id, token_hash, expires_at)
            VALUES (%s, %s, NOW() - INTERVAL '1 hour')
            """,
            (created["user_id"], token_hash),
        )
        db_cursor.connection.commit()

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": raw_code, "new_password": "newSecurePass456"},
        )
        assert response.status_code == 400
        assert response.json()["detail"] == "Invalid or expired activation code"
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_locks_out_after_max_attempts(client, db_cursor):
    email = "pending-5@example.com"
    try:
        _, otp_code = _create_pending_instructor(client, db_cursor, email)

        for _ in range(MAX_OTP_ATTEMPTS):
            wrong_response = client.post(
                "/api/v1/auth/account-activation/confirm",
                json={"email": email, "otp_code": "000000", "new_password": "newSecurePass456"},
            )
            assert wrong_response.status_code == 400

        correct_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": otp_code, "new_password": "newSecurePass456"},
        )
        assert correct_response.status_code == 400
        assert correct_response.json()["detail"] == "Invalid or expired activation code"
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_already_activated_account_rejected(client, db_cursor):
    email = "pending-6@example.com"
    try:
        _, otp_code = _create_pending_instructor(client, db_cursor, email)

        first_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": otp_code, "new_password": "firstPassword1"},
        )
        assert first_response.status_code == 200

        second_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": otp_code, "new_password": "secondPassword2"},
        )
        assert second_response.status_code == 400
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_rejects_short_password(client, db_cursor):
    email = "pending-7@example.com"
    try:
        _create_pending_instructor(client, db_cursor, email)

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "123456", "new_password": "abc"},
        )
        assert response.status_code == 422
    finally:
        _cleanup_user(db_cursor, email)


def test_resend_activation_issues_new_code(client, db_cursor):
    email = "pending-8@example.com"
    try:
        created, first_otp = _create_pending_instructor(client, db_cursor, email)

        captured = {}

        def _fake_send_activation_email(to_email, otp_code, expiry_minutes, activation_url):
            captured["otp_code"] = otp_code
            return True

        with patch(
            "app.routers.admin.send_account_activation_email",
            _fake_send_activation_email,
        ):
            resend_response = client.post(
                f"/api/v1/admin/users/{created['user_id']}/resend-activation",
                headers=_admin_headers(db_cursor),
            )
        assert resend_response.status_code == 200
        assert resend_response.json() == {"activation_email_sent": True}

        second_otp = captured["otp_code"]
        assert second_otp != first_otp

        # The old code no longer works; the resent one does.
        old_code_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": first_otp, "new_password": "newSecurePass456"},
        )
        assert old_code_response.status_code == 400

        new_code_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": second_otp, "new_password": "newSecurePass456"},
        )
        assert new_code_response.status_code == 200
    finally:
        _cleanup_user(db_cursor, email)

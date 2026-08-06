"""
Tests for instructor password recovery (UR2.1 — Issue #283).
"""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security.passwords import hash_password, verify_password
from app.services.otp import MAX_OTP_ATTEMPTS, hash_otp_code


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _insert_reset_otp(db_cursor, email: str, otp_code: str = "123456") -> str:
    token_hash = hash_otp_code(otp_code)
    db_cursor.execute(
        """
        DELETE FROM password_reset_token
        WHERE user_id = (SELECT user_id FROM "user" WHERE email = %s)
          AND used_at IS NULL
        """,
        (email,),
    )
    db_cursor.execute(
        """
        INSERT INTO password_reset_token (user_id, token_hash, expires_at)
        VALUES (
            (SELECT user_id FROM "user" WHERE email = %s),
            %s,
            NOW() + INTERVAL '15 minutes'
        )
        """,
        (email, token_hash),
    )
    db_cursor.connection.commit()
    return otp_code


def test_password_reset_request_success_generic_response(client, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()
    assert "dev_otp" not in body


def test_password_reset_request_unknown_email_same_response(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "missing@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()
    assert "dev_otp" not in body


def test_password_reset_admin_and_unknown_responses_indistinguishable(client):
    admin_response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "admin@example.com"},
    )
    unknown_response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "missing@example.com"},
    )

    assert admin_response.status_code == 200
    assert unknown_response.status_code == 200
    assert admin_response.json() == unknown_response.json()
    assert "dev_otp" not in admin_response.json()


def test_password_reset_request_inactive_instructor_same_response(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "deactivated@example.com"},
    )

    assert response.status_code == 200
    assert "dev_otp" not in response.json()
    assert "password reset instructions" in response.json()["message"].lower()


def test_password_reset_confirm_success_and_login_with_new_password(client, db_cursor):
    otp_code = _insert_reset_otp(db_cursor, "instructor@example.com")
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


def test_password_reset_confirm_locks_out_after_max_attempts(client, db_cursor):
    otp_code = _insert_reset_otp(db_cursor, "instructor@example.com", "654321")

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


def test_build_password_reset_url_opens_reset_step_without_otp():
    from app.services.password_reset import build_password_reset_url

    url = build_password_reset_url("instructor@example.com")
    assert url.endswith(
        "/forgot-password?email=instructor%40example.com&step=reset"
    )
    assert "otp" not in url.lower()
    assert "code=" not in url.lower()


def test_password_reset_stores_hashed_otp_not_plaintext(client, db_cursor, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    captured = {}

    def _fake_send(to_email, otp_code, expiry_minutes, reset_url=None):
        captured["otp_code"] = otp_code
        captured["reset_url"] = reset_url
        return True

    monkeypatch.setattr("app.routers.auth.send_password_reset_email", _fake_send)

    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )
    assert response.status_code == 200
    assert "step=reset" in captured["reset_url"]
    assert captured["otp_code"] not in captured["reset_url"]

    db_cursor.execute(
        """
        SELECT token_hash
        FROM password_reset_token t
        JOIN "user" u ON u.user_id = t.user_id
        WHERE u.email = %s
        ORDER BY t.created_at DESC
        LIMIT 1
        """,
        ("instructor@example.com",),
    )
    token_hash = db_cursor.fetchone()[0]
    assert token_hash == hash_otp_code(captured["otp_code"])
    assert token_hash != captured["otp_code"]
    assert len(token_hash) == 64


def test_concurrent_password_resets_for_multiple_accounts(client, db_cursor, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor, as_completed
    from urllib.parse import quote

    monkeypatch.setenv("ENVIRONMENT", "development")
    captured = []

    def _fake_send(to_email, otp_code, expiry_minutes, reset_url=None):
        captured.append(
            {
                "to_email": to_email,
                "otp_code": otp_code,
                "reset_url": reset_url,
            }
        )
        return True

    monkeypatch.setattr("app.routers.auth.send_password_reset_email", _fake_send)

    accounts = [
        "admin@example.com",
        "instructor@example.com",
        "instructor2@example.com",
    ]

    db_cursor.execute(
        """
        UPDATE "user"
        SET is_active = TRUE,
            activated_at = COALESCE(activated_at, NOW())
        WHERE email = 'instructor2@example.com'
        """
    )
    db_cursor.connection.commit()

    def _request(email: str):
        return email, client.post(
            "/api/v1/auth/password-reset/request",
            json={"email": email},
        )

    with ThreadPoolExecutor(max_workers=len(accounts)) as pool:
        futures = [pool.submit(_request, email) for email in accounts]
        for future in as_completed(futures):
            email, response = future.result()
            assert response.status_code == 200, email

    emails_sent = {item["to_email"] for item in captured}
    assert emails_sent == set(accounts)
    for item in captured:
        assert "step=reset" in item["reset_url"]
        assert item["otp_code"] not in item["reset_url"]
        assert quote(item["to_email"]) in item["reset_url"]

    for email in accounts:
        db_cursor.execute(
            """
            SELECT token_hash
            FROM password_reset_token t
            JOIN "user" u ON u.user_id = t.user_id
            WHERE u.email = %s AND t.used_at IS NULL
            ORDER BY t.created_at DESC
            LIMIT 1
            """,
            (email,),
        )
        row = db_cursor.fetchone()
        assert row is not None, email
        assert len(row[0]) == 64
        assert row[0] not in {item["otp_code"] for item in captured}

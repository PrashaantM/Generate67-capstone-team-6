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


def _password_hash(db_cursor, email: str) -> str:
    db_cursor.execute('SELECT password_hash FROM "user" WHERE email = %s', (email,))
    return db_cursor.fetchone()[0]


def _restore_password(db_cursor, email: str, plaintext: str = "password123") -> None:
    db_cursor.execute(
        'UPDATE "user" SET password_hash = %s WHERE email = %s',
        (hash_password(plaintext), email),
    )
    db_cursor.connection.commit()


def test_confirm_rejects_cross_account_otp_substitution(client, db_cursor):
    """
    Anyone can put any email in the emailed link's query string — the only
    thing that must not be substitutable is the OTP-to-account binding.
    verify_and_lock_otp() joins the OTP row to a user via that user's own
    email (see app/services/otp.py), so a code minted for account A must
    never validate when submitted against account B's email, and vice versa.
    """
    email_a = "instructor@example.com"
    email_b = "admin@example.com"
    otp_a = _insert_reset_otp(db_cursor, email_a, "111111")
    otp_b = _insert_reset_otp(db_cursor, email_b, "222222")

    hash_a_before = _password_hash(db_cursor, email_a)
    hash_b_before = _password_hash(db_cursor, email_b)

    try:
        # B's code submitted against A's email must not touch A's password.
        response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": email_a,
                "otp_code": otp_b,
                "new_password": "attackerPass123",
            },
        )
        assert response.status_code == 400
        assert response.json()["detail"] == "Invalid or expired verification code"
        assert _password_hash(db_cursor, email_a) == hash_a_before

        # A's code submitted against B's email must not touch B's password.
        response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": email_b,
                "otp_code": otp_a,
                "new_password": "attackerPass123",
            },
        )
        assert response.status_code == 400
        assert response.json()["detail"] == "Invalid or expired verification code"
        assert _password_hash(db_cursor, email_b) == hash_b_before

        assert not verify_password("attackerPass123", hash_a_before)
        assert not verify_password("attackerPass123", hash_b_before)

        # The failed substitution attempts must not have burned or corrupted
        # either account's own legitimate token.
        response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": email_a,
                "otp_code": otp_a,
                "new_password": "legitNewPass123",
            },
        )
        assert response.status_code == 200
        assert verify_password("legitNewPass123", _password_hash(db_cursor, email_a))
        # A's own reset must not have touched B's password.
        assert _password_hash(db_cursor, email_b) == hash_b_before
    finally:
        _restore_password(db_cursor, email_a)


def test_new_password_reset_request_invalidates_previous_otp(client, db_cursor, monkeypatch):
    """
    Requesting a second code must invalidate the first one outright, not
    just leave it to expire — otherwise two valid codes for the same
    account would coexist, widening the guessing window.
    """
    monkeypatch.setenv("ENVIRONMENT", "development")
    captured_codes = []
    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        lambda to_email, otp_code, *a, **kw: captured_codes.append(otp_code) or True,
    )

    email = "instructor@example.com"
    first = client.post("/api/v1/auth/password-reset/request", json={"email": email})
    second = client.post("/api/v1/auth/password-reset/request", json={"email": email})
    assert first.status_code == 200
    assert second.status_code == 200
    assert len(captured_codes) == 2
    old_otp, new_otp = captured_codes
    assert old_otp != new_otp

    try:
        stale_response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": email,
                "otp_code": old_otp,
                "new_password": "shouldNotApplyPass1",
            },
        )
        assert stale_response.status_code == 400
        assert stale_response.json()["detail"] == "Invalid or expired verification code"

        fresh_response = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": email,
                "otp_code": new_otp,
                "new_password": "freshNewPass123",
            },
        )
        assert fresh_response.status_code == 200
        assert verify_password("freshNewPass123", _password_hash(db_cursor, email))
    finally:
        _restore_password(db_cursor, email)


def test_used_otp_cannot_be_replayed(client, db_cursor):
    """One-time use: a code that already reset the password must not work again."""
    email = "instructor@example.com"
    otp_code = _insert_reset_otp(db_cursor, email, "135791")

    try:
        first = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": email,
                "otp_code": otp_code,
                "new_password": "firstNewPass123",
            },
        )
        assert first.status_code == 200

        replay = client.post(
            "/api/v1/auth/password-reset/confirm",
            json={
                "email": email,
                "otp_code": otp_code,
                "new_password": "secondNewPass456",
            },
        )
        assert replay.status_code == 400
        assert replay.json()["detail"] == "Invalid or expired verification code"

        password_hash = _password_hash(db_cursor, email)
        assert verify_password("firstNewPass123", password_hash)
        assert not verify_password("secondNewPass456", password_hash)
    finally:
        _restore_password(db_cursor, email)


def test_password_reset_confirm_rejects_password_without_digit(client, db_cursor):
    """Server-side strength rule enforcement, independent of any frontend check."""
    otp_code = _insert_reset_otp(db_cursor, "instructor@example.com", "246810")
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "instructor@example.com",
            "otp_code": otp_code,
            "new_password": "onlyletters",
        },
    )
    assert response.status_code == 422
    assert not verify_password(
        "onlyletters", _password_hash(db_cursor, "instructor@example.com")
    )


def test_password_reset_confirm_rejects_password_without_letter(client, db_cursor):
    otp_code = _insert_reset_otp(db_cursor, "instructor@example.com", "246811")
    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "instructor@example.com",
            "otp_code": otp_code,
            "new_password": "12345678",
        },
    )
    assert response.status_code == 422
    assert not verify_password(
        "12345678", _password_hash(db_cursor, "instructor@example.com")
    )


def test_password_reset_confirm_rejects_non_json_form_encoded_request(client, db_cursor):
    """
    Documents the CSRF model for this unauthenticated endpoint: there is no
    session cookie to ride on (auth is a bearer token the client attaches
    itself), and the body must be `application/json` per the request
    schema — a plain cross-site HTML <form> can only submit
    application/x-www-form-urlencoded (or multipart/form-data), so a
    classic CSRF-style form POST never even reaches OTP validation. And
    even a same-origin JSON request still requires a correct, unexpired,
    unused OTP for the target account, which a forged request cannot
    supply.
    """
    otp_code = _insert_reset_otp(db_cursor, "instructor@example.com", "864213")

    response = client.post(
        "/api/v1/auth/password-reset/confirm",
        data={
            "email": "instructor@example.com",
            "otp_code": otp_code,
            "new_password": "csrfAttempt123",
        },
    )
    assert response.status_code == 422
    assert not verify_password(
        "csrfAttempt123", _password_hash(db_cursor, "instructor@example.com")
    )

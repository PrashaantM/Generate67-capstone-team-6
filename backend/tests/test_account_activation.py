"""
Tests for instructor account activation OTP flow
(POST /auth/account-activation/confirm).
"""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security.passwords import hash_password, verify_password
from app.services.otp import MAX_OTP_ATTEMPTS, hash_otp_code

_INVALID_ACTIVATION_CODE_MESSAGE = "Invalid or expired activation code"


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _create_pending_user(db_cursor, email, otp_code, role="instructor", expires_delta=timedelta(hours=1)):
    """
    Directly seeds a pending (activated_at IS NULL) user and a matching
    account_activation_token row, mirroring invite flows.
    """
    db_cursor.execute(
        """
        INSERT INTO "user" (first_name, last_name, email, password_hash, role, is_active, activated_at)
        VALUES (%s, %s, %s, %s, %s, TRUE, NULL)
        RETURNING user_id
        """,
        ("Pending", role.title(), email, hash_password("placeholder-not-yet-set"), role),
    )
    user_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO account_activation_token (user_id, token_hash, expires_at)
        VALUES (%s, %s, %s)
        """,
        (user_id, hash_otp_code(otp_code), datetime.now(timezone.utc).replace(tzinfo=None) + expires_delta),
    )
    db_cursor.connection.commit()
    return user_id


def _create_pending_instructor(db_cursor, email, otp_code, expires_delta=timedelta(hours=1)):
    return _create_pending_user(db_cursor, email, otp_code, role="instructor", expires_delta=expires_delta)


def _cleanup_user(db_cursor, email):
    db_cursor.execute('DELETE FROM "user" WHERE email = %s', (email,))
    db_cursor.connection.commit()


def test_activation_confirm_success_and_login_with_new_password(client, db_cursor):
    email = "pending-activation-1@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="111111")
        new_password = "instructorChosenPass1"

        confirm_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "111111", "new_password": new_password, "accept_legal_notice": True},
        )
        assert confirm_response.status_code == 200
        assert confirm_response.json()["message"] == "Account activated successfully"

        db_cursor.execute(
            'SELECT password_hash, activated_at, legal_notice_version FROM "user" WHERE email = %s',
            (email,),
        )
        password_hash, activated_at, legal_version = db_cursor.fetchone()
        assert verify_password(new_password, password_hash)
        assert activated_at is not None
        assert legal_version == "1.0"

        login_response = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": new_password},
        )
        assert login_response.status_code == 200
        assert login_response.json()["user"]["legal_notice_accepted"] is True
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_invalid_code(client, db_cursor):
    email = "pending-activation-2@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="222222")

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "000000", "new_password": "newSecurePass456", "accept_legal_notice": True},
        )
        assert response.status_code == 400
        assert response.json()["detail"] == _INVALID_ACTIVATION_CODE_MESSAGE
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_unknown_email(client):
    response = client.post(
        "/api/v1/auth/account-activation/confirm",
        json={"email": "missing-activation@example.com", "otp_code": "123456", "new_password": "newSecurePass456", "accept_legal_notice": True},
    )
    assert response.status_code == 400
    assert response.json()["detail"] == _INVALID_ACTIVATION_CODE_MESSAGE


def test_activation_confirm_expired_code(client, db_cursor):
    email = "pending-activation-3@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="333333", expires_delta=timedelta(hours=-1))

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "333333", "new_password": "newSecurePass456", "accept_legal_notice": True},
        )
        assert response.status_code == 400
        assert response.json()["detail"] == _INVALID_ACTIVATION_CODE_MESSAGE
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_locks_out_after_max_attempts(client, db_cursor):
    email = "pending-activation-4@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="444444")

        for _ in range(MAX_OTP_ATTEMPTS):
            wrong_response = client.post(
                "/api/v1/auth/account-activation/confirm",
                json={"email": email, "otp_code": "000000", "new_password": "newSecurePass456", "accept_legal_notice": True},
            )
            assert wrong_response.status_code == 400

        # Even the correct code is now rejected — the token is exhausted.
        correct_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "444444", "new_password": "newSecurePass456", "accept_legal_notice": True},
        )
        assert correct_response.status_code == 400
        assert correct_response.json()["detail"] == _INVALID_ACTIVATION_CODE_MESSAGE
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_already_activated_account_rejected(client, db_cursor):
    email = "pending-activation-5@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="555555")

        first_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "555555", "new_password": "firstPassword1", "accept_legal_notice": True},
        )
        assert first_response.status_code == 200

        second_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "555555", "new_password": "secondPassword2", "accept_legal_notice": True},
        )
        assert second_response.status_code == 400
        assert second_response.json()["detail"] == _INVALID_ACTIVATION_CODE_MESSAGE
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_rejects_short_password(client, db_cursor):
    email = "pending-activation-6@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="666666")

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "666666", "new_password": "abc", "accept_legal_notice": True},
        )
        assert response.status_code == 422
    finally:
        _cleanup_user(db_cursor, email)


def test_activation_confirm_rejects_malformed_code(client, db_cursor):
    email = "pending-activation-7@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="777777")

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={"email": email, "otp_code": "77", "new_password": "newSecurePass456", "accept_legal_notice": True},
        )
        assert response.status_code == 422
    finally:
        _cleanup_user(db_cursor, email)


@pytest.mark.parametrize(
    "acceptance_field",
    [
        pytest.param({}, id="omitted"),
        pytest.param({"accept_legal_notice": False}, id="declined"),
    ],
)
def test_activation_confirm_requires_legal_notice_acceptance(
    client, db_cursor, acceptance_field
):
    """
    Both shapes must fail. The omitted case is the one that regresses silently:
    with `accept_legal_notice: bool = False` the field validator never runs on
    the default, so the request activates the account *and* stamps
    legal_notice_accepted_at -- recording consent that was never given.
    """
    email = "pending-activation-8@example.com"
    try:
        _create_pending_instructor(db_cursor, email, otp_code="999999")

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={
                "email": email,
                "otp_code": "999999",
                "new_password": "newSecurePass456",
                **acceptance_field,
            },
        )
        assert response.status_code == 422

        db_cursor.execute(
            'SELECT activated_at, legal_notice_accepted_at, legal_notice_version'
            ' FROM "user" WHERE email = %s',
            (email,),
        )
        activated_at, accepted_at, version = db_cursor.fetchone()
        assert activated_at is None
        assert accepted_at is None
        assert version is None
    finally:
        _cleanup_user(db_cursor, email)


def test_ta_activation_confirm_success_case_insensitive_email(client, db_cursor):
    email = "Pending-TA-Activate@Example.COM"
    try:
        _create_pending_user(db_cursor, email.lower(), otp_code="888888", role="ta")
        new_password = "TaChosenPass9"

        confirm_response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={
                "email": "pending-ta-activate@example.com",
                "otp_code": "888888",
                "new_password": new_password,
                "accept_legal_notice": True,
            },
        )
        assert confirm_response.status_code == 200, confirm_response.text
        assert confirm_response.json()["message"] == "Account activated successfully"

        login_response = client.post(
            "/api/v1/auth/login",
            json={"email": "PENDING-TA-ACTIVATE@EXAMPLE.COM", "password": new_password},
        )
        assert login_response.status_code == 200
        assert login_response.json()["role"] == "ta"
    finally:
        _cleanup_user(db_cursor, email.lower())


def test_ta_activation_rejects_reusing_placeholder_password(client, db_cursor):
    email = "pending-ta-reuse@example.com"
    placeholder = "TempInvitePass1"
    try:
        db_cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role, is_active, activated_at)
            VALUES (%s, %s, %s, %s, 'ta', TRUE, NULL)
            RETURNING user_id
            """,
            ("Pending", "Ta", email, hash_password(placeholder)),
        )
        user_id = db_cursor.fetchone()[0]
        db_cursor.execute(
            """
            INSERT INTO account_activation_token (user_id, token_hash, expires_at)
            VALUES (%s, %s, %s)
            """,
            (
                user_id,
                hash_otp_code("999999"),
                datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=1),
            ),
        )
        db_cursor.connection.commit()

        response = client.post(
            "/api/v1/auth/account-activation/confirm",
            json={
                "email": email,
                "otp_code": "999999",
                "new_password": placeholder,
                "accept_legal_notice": True,
            },
        )
        assert response.status_code == 400
        assert "different password" in response.json()["detail"].lower()
    finally:
        _cleanup_user(db_cursor, email)

"""Unit tests for shared password strength rules."""

import pytest
from pydantic import ValidationError

from app.schemas.account_activation import AccountActivationConfirmRequest
from app.schemas.password_reset import PasswordResetConfirmRequest
from app.security.password_rules import PASSWORD_RULES_MESSAGE, validate_new_password


@pytest.mark.parametrize(
    "password",
    ["abcdefgh", "12345678", "short1", "password1", "password123", ""],
)
def test_validate_new_password_rejects_weak(password):
    with pytest.raises(ValueError, match="Password|stronger|common"):
        validate_new_password(password)


@pytest.mark.parametrize(
    "password",
    ["Abcdefg1", "SecurePass9", "CampusGate42"],
)
def test_validate_new_password_accepts_strong(password):
    assert validate_new_password(password) == password


def test_activation_schema_rejects_letters_only():
    with pytest.raises(ValidationError) as exc:
        AccountActivationConfirmRequest(
            email="a@example.com",
            otp_code="123456",
            new_password="onlyletters",
            accept_legal_notice=True,
        )
    assert "Password must" in str(exc.value)


def test_activation_schema_requires_legal_notice_acceptance():
    with pytest.raises(ValidationError) as exc:
        AccountActivationConfirmRequest(
            email="a@example.com",
            otp_code="123456",
            new_password="SecurePass9",
            accept_legal_notice=False,
        )
    assert "Legal & Privacy Notice" in str(exc.value)


def test_reset_schema_rejects_numbers_only():
    with pytest.raises(ValidationError) as exc:
        PasswordResetConfirmRequest(
            email="a@example.com",
            otp_code="123456",
            new_password="12345678",
        )
    assert PASSWORD_RULES_MESSAGE.split()[0] in str(exc.value) or "Password must" in str(exc.value)

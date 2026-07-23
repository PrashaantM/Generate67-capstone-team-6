"""Unit tests for shared password strength rules."""

import pytest
from pydantic import ValidationError

from app.schemas.account_activation import AccountActivationConfirmRequest
from app.schemas.password_reset import PasswordResetConfirmRequest
from app.security.password_rules import PASSWORD_RULES_MESSAGE, validate_new_password


@pytest.mark.parametrize(
    "password",
    ["abcdefgh", "12345678", "short1", "ALLCAPS1", ""],
)
def test_validate_new_password_rejects_weak(password):
    # ALLCAPS1 has letter+digit and length 8 — should pass actually
    if password == "ALLCAPS1":
        assert validate_new_password(password) == password
        return
    with pytest.raises(ValueError, match="Password must"):
        validate_new_password(password)


@pytest.mark.parametrize(
    "password",
    ["password1", "Abcdefg1", "SecurePass9"],
)
def test_validate_new_password_accepts_strong(password):
    assert validate_new_password(password) == password


def test_activation_schema_rejects_letters_only():
    with pytest.raises(ValidationError) as exc:
        AccountActivationConfirmRequest(
            email="a@example.com",
            otp_code="123456",
            new_password="onlyletters",
        )
    assert "Password must" in str(exc.value)


def test_reset_schema_rejects_numbers_only():
    with pytest.raises(ValidationError) as exc:
        PasswordResetConfirmRequest(
            email="a@example.com",
            otp_code="123456",
            new_password="12345678",
        )
    assert PASSWORD_RULES_MESSAGE.split()[0] in str(exc.value) or "Password must" in str(exc.value)

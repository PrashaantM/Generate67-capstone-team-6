"""
Schemas for instructor account activation.
"""

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.security.password_rules import validate_new_password


class AccountActivationConfirmRequest(BaseModel):
    email: EmailStr
    otp_code: str
    new_password: str = Field(min_length=8)
    # Required, not `bool = False`: Pydantic v2 does not run field validators
    # over default values, so a default would let a client omit the field and
    # activate without consent -- while the endpoint still stamps
    # legal_notice_accepted_at, recording an agreement that never happened.
    accept_legal_notice: bool

    @field_validator("otp_code", mode="before")
    @classmethod
    def otp_digits_only(cls, value: object) -> str:
        cleaned = str(value or "").strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise ValueError("Activation code must be a 6-digit number")
        return cleaned

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_new_password(value)

    @field_validator("accept_legal_notice")
    @classmethod
    def must_accept_legal_notice(cls, value: bool) -> bool:
        if not value:
            raise ValueError("You must accept the Legal & Privacy Notice to activate your account")
        return value


class AccountActivationConfirmResponse(BaseModel):
    message: str

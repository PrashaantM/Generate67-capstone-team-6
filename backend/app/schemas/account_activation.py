"""
Schemas for instructor account activation.
"""

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.security.password_rules import validate_new_password


class AccountActivationConfirmRequest(BaseModel):
    email: EmailStr
    otp_code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_new_password(value)


class AccountActivationConfirmResponse(BaseModel):
    message: str

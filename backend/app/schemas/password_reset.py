"""
Schemas for instructor password recovery (UR2.1).
"""

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.security.password_rules import validate_new_password


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetRequestResponse(BaseModel):
    message: str
    dev_otp: str | None = None


class PasswordResetConfirmRequest(BaseModel):
    email: EmailStr
    otp_code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_new_password(value)


class PasswordResetConfirmResponse(BaseModel):
    message: str

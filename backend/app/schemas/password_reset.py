"""
Schemas for instructor password recovery (UR2.1).
"""

from pydantic import BaseModel, EmailStr, Field


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetRequestResponse(BaseModel):
    message: str
    dev_otp: str | None = None


class PasswordResetConfirmRequest(BaseModel):
    email: EmailStr
    otp_code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8)


class PasswordResetConfirmResponse(BaseModel):
    message: str

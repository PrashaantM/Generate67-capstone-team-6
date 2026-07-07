"""
Schemas for instructor password recovery (UR2.1).
"""

from pydantic import BaseModel, EmailStr, Field


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetRequestResponse(BaseModel):
    message: str
    reset_url: str | None = None


class PasswordResetConfirmRequest(BaseModel):
    token: str = Field(min_length=16)
    new_password: str = Field(min_length=8)


class PasswordResetConfirmResponse(BaseModel):
    message: str

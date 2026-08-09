"""
Schemas for Authentication.
"""

from typing import Literal

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)


class LoginUserResponse(BaseModel):
    user_id: int
    email: EmailStr
    first_name: str
    last_name: str
    role: Literal["admin", "instructor", "ta"]
    is_god_admin: bool = False
    legal_notice_accepted: bool = False
    legal_notice_version: str | None = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: Literal["admin", "instructor", "ta"]
    user: LoginUserResponse


class LegalNoticeAcceptRequest(BaseModel):
    version: str = Field(default="1.0", min_length=1, max_length=32)


class LegalNoticeAcceptResponse(BaseModel):
    message: str
    legal_notice_accepted: bool = True
    legal_notice_version: str
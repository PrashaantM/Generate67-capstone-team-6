"""
Schemas for Admin user management endpoints.
"""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, field_validator


class CreateInstructorRequest(BaseModel):
    first_name: str
    last_name: str
    email: EmailStr
    department: Optional[str] = None
    is_active: bool = True

    @field_validator("first_name", "last_name")
    @classmethod
    def not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("must not be blank")
        return v.strip()

    @field_validator("department")
    @classmethod
    def clean_department(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.strip():
            return None
        return v.strip() if v is not None else v


class InstructorResponse(BaseModel):
    user_id: int
    first_name: str
    last_name: str
    email: EmailStr
    role: str
    is_active: bool
    department: Optional[str]
    last_login: Optional[datetime]
    created_at: datetime
    activated_at: Optional[datetime]


class CreateInstructorResponse(InstructorResponse):
    activation_email_sent: bool


class ResendActivationResponse(BaseModel):
    activation_email_sent: bool


class UpdateInstructorRequest(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    department: Optional[str] = None
    is_active: Optional[bool] = None

    @field_validator("first_name", "last_name")
    @classmethod
    def not_empty(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.strip():
            raise ValueError("must not be blank")
        return v.strip() if v is not None else v

    @field_validator("department")
    @classmethod
    def clean_department(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.strip():
            return None
        return v.strip() if v is not None else v


class CreateAdminRequest(BaseModel):
    first_name: str
    last_name: str
    email: EmailStr
    department: Optional[str] = None

    @field_validator("first_name", "last_name")
    @classmethod
    def not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("must not be blank")
        return v.strip()

    @field_validator("department")
    @classmethod
    def clean_department(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.strip():
            return None
        return v.strip() if v is not None else v


class AdminAccountResponse(BaseModel):
    user_id: int
    first_name: str
    last_name: str
    email: EmailStr
    role: str
    is_active: bool
    department: Optional[str]
    last_login: Optional[datetime]
    created_at: datetime
    activated_at: Optional[datetime]
    is_god_admin: bool = False


class CreateAdminResponse(AdminAccountResponse):
    activation_email_sent: bool


class AdminStatsResponse(BaseModel):
    instructor_count: int
    pending_count: int
    active_count: int
    inactive_count: int
    active_course_count: int = 0
    exam_count: int = 0
    result_row_count: int = 0
    audit_event_count: int = 0

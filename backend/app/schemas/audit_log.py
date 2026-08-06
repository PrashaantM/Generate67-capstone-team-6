"""
Schemas for audit log records and admin audit queries.
"""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class AuditLogResponse(BaseModel):
    audit_id: int
    actor_user_id: Optional[int] = None
    actor_email: Optional[str] = None
    action: str
    target_type: Optional[str] = None
    target_id: Optional[int] = None
    target_label: Optional[str] = None
    success: bool
    details: Optional[str] = None
    created_at: datetime


class AuditLogListResponse(BaseModel):
    logs: list[AuditLogResponse]
    count: int
    total: int = 0
    limit: int = 50
    offset: int = 0


class AuditLogQueryParams(BaseModel):
    limit: int = Field(default=50, ge=1, le=200)
    offset: int = Field(default=0, ge=0)
    action: Optional[str] = None
    actor_email: Optional[str] = None
    success: Optional[bool] = None
    created_after: Optional[datetime] = None
    created_before: Optional[datetime] = None

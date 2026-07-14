from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ExamPresetCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    configuration: dict[str, Any]


class ExamPresetResponse(ExamPresetCreate):
    preset_id: int
    created_by_user_id: int
    created_at: datetime
    updated_at: datetime


class ParameterChangeResponse(BaseModel):
    change_id: int
    exam_id: int
    changed_by_user_id: int
    changed_at: datetime
    parameter_name: str
    old_value: str | None = None
    new_value: str | None = None
    change_reason: str | None = None

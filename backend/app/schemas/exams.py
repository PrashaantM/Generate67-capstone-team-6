from datetime import date, datetime
from typing import Optional, Literal

from pydantic import BaseModel, Field


class ExamCreate(BaseModel):
    offering_id: int = Field(..., gt=0)
    exam_title: str = Field(..., min_length=1, max_length=255)
    exam_date: Optional[date] = None
    instructions: Optional[str] = None
    total_marks: float = Field(default=0, ge=0)


class ExamResponse(BaseModel):
    exam_id: int
    offering_id: int
    created_by_user_id: int
    exam_title: str
    exam_date: Optional[date] = None
    instructions: Optional[str] = None
    total_marks: float
    status: Literal["draft", "finalized", "archived"]
    created_at: datetime


# This model is used for updating an exam. All fields are optional,
# and only the provided fields will be updated.

class ExamUpdate(BaseModel):
    offering_id: Optional[int] = Field(default=None, gt=0)
    exam_title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    exam_date: Optional[date] = None
    total_marks: Optional[float] = Field(default=None, ge=0)
    instructions: Optional[str] = None
    status: Optional[str] = None

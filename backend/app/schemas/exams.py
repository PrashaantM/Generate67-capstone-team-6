from datetime import date, datetime, timezone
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


class UpcomingExamItem(BaseModel):
    exam_id: int
    exam_title: str
    exam_date: Optional[date] = None
    db_status: Literal["draft", "finalized", "archived"]
    display_status: Literal["scheduled", "in-progress", "completed"]
    offering_id: int
    created_at: datetime


class UpcomingExamsResponse(BaseModel):
    exams: list[UpcomingExamItem]
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ExamUpdate(BaseModel):
    offering_id: Optional[int] = Field(default=None, gt=0)
    exam_title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    exam_date: Optional[date] = None
    total_marks: Optional[float] = Field(default=None, ge=0)
    instructions: Optional[str] = None
    status: Optional[str] = None

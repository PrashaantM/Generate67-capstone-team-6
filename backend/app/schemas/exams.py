from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, Field

class ExamCreate(BaseModel):
    offering_id: int
    exam_title: str = Field(..., min_length=1, max_length=255)
    exam_date: Optional[date] = None
    instructions: Optional[str] = None
    total_marks: float = Field(default=0, ge=0)

class ExamResponse(BaseModel):
    exam_id: int
    offering_id: int
    exam_title: str
    exam_date: Optional[date] = None
    created_by_user_id: int
    instructions: Optional[str] = None
    total_marks: float
    created_at: datetime
    status: str
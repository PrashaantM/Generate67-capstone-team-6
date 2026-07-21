from datetime import date, datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field


class CourseSummary(BaseModel):
    course_id: int
    course_name: str
    course_code: str
    status: Literal["active", "archived"] = "active"


class BankSummary(BaseModel):
    bank_id: int
    bank_name: str
    status: Literal["active", "archived"]
    question_count: int


class ExamSummary(BaseModel):
    exam_id: int
    exam_title: str
    exam_date: Optional[date]
    status: Literal["draft", "finalized", "ongoing", "completed", "analytics_available", "archived"]


class InstructorDashboardResponse(BaseModel):
    course_count: int
    question_bank_count: int
    total_question_count: int
    upcoming_exam_count: int
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    courses: list[CourseSummary] = []
    question_banks: list[BankSummary] = []
    upcoming_exams: list[ExamSummary] = []

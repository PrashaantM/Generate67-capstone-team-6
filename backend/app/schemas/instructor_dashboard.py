from datetime import datetime, timezone

from pydantic import BaseModel, Field


class InstructorDashboardResponse(BaseModel):
    course_count: int
    question_bank_count: int
    total_question_count: int
    upcoming_exam_count: int
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

from datetime import date, datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from app.name_validation import validate_display_name


class ExamCreate(BaseModel):
    offering_id: int = Field(..., gt=0)
    exam_title: str = Field(..., min_length=1, max_length=100)
    exam_date: Optional[date] = None
    instructions: Optional[str] = None
    total_marks: float = Field(default=0, ge=0)

    @field_validator("exam_title")
    @classmethod
    def not_blank(cls, value: str) -> str:
        return validate_display_name(value, "Exam title")

    @field_validator("instructions")
    @classmethod
    def clean_instructions(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not value.strip():
            return None
        return value.strip() if value is not None else value


class ExamDuplicateQuestionEdit(BaseModel):
    question_text: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=5000,
    )
    answer_options: Optional[list[dict]] = None


class ExamDuplicateRequest(BaseModel):
    #: Only honored when the source exam is "completed" or
    #: "analytics_available" — every other source status either predates
    #: variant generation or wouldn't have variants worth keeping.
    keep_variants: bool = False
    exam_title: Optional[str] = Field(default=None, max_length=100)

    @field_validator("exam_title")
    @classmethod
    def validate_exam_title(cls, value: Optional[str]) -> Optional[str]:
        return (
            validate_display_name(value, "Exam title")
            if value is not None
            else value
        )

    instructions: Optional[str] = None
    edited_questions: dict[int, ExamDuplicateQuestionEdit] = Field(
        default_factory=dict
    )


class ExamResponse(BaseModel):
    exam_id: int
    offering_id: int
    created_by_user_id: int
    exam_title: str
    exam_date: Optional[date] = None
    instructions: Optional[str] = None
    total_marks: float
    status: Literal[
        "draft",
        "finalized",
        "completed",
        "analytics_available",
        "archived",
    ]
    created_at: datetime


class ExamDetailResponse(ExamResponse):
    course_id: int
    course_name: str
    offering_section: str
    offering_term: str
    offering_year: int
    offering_status: Literal["active", "archived"]


class ExamBankSummary(BaseModel):
    bank_id: int
    bank_name: str


class ExamListItemResponse(ExamResponse):
    course_id: int
    course_name: str
    course_code: str
    course_status: Literal["active", "archived"]
    offering_status: Literal["active", "archived"]
    question_count: int
    variant_count: int = 0
    banks: list[ExamBankSummary] = Field(default_factory=list)


class UpcomingExamItem(BaseModel):
    exam_id: int
    exam_title: str
    exam_date: Optional[date] = None
    db_status: Literal[
        "draft",
        "finalized",
        "completed",
        "analytics_available",
    ]
    display_status: Literal["scheduled", "in-progress", "completed"]
    offering_id: int
    created_at: datetime


class UpcomingExamsResponse(BaseModel):
    exams: list[UpcomingExamItem]
    timestamp: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )


class ExamUpdate(BaseModel):
    offering_id: Optional[int] = Field(default=None, gt=0)
    exam_title: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=100,
    )
    exam_date: Optional[date] = None
    total_marks: Optional[float] = Field(default=None, ge=0)
    instructions: Optional[str] = None
    status: Optional[
        Literal[
            "draft",
            "finalized",
            "completed",
            "analytics_available",
            "archived",
        ]
    ] = None

    @model_validator(mode="before")
    @classmethod
    def reject_null_required_fields(cls, data):
        if isinstance(data, dict):
            for field in (
                "offering_id",
                "exam_title",
                "total_marks",
                "status",
            ):
                if field in data and data[field] is None:
                    raise ValueError(f"{field} cannot be null")
        return data

    @field_validator("exam_title")
    @classmethod
    def not_blank(cls, value: Optional[str]) -> Optional[str]:
        return (
            validate_display_name(value, "Exam title")
            if value is not None
            else value
        )

    @field_validator("instructions")
    @classmethod
    def clean_instructions(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not value.strip():
            return None
        return value.strip() if value is not None else value

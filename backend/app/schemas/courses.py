"""
Schemas for Course Management endpoints.
"""

from typing import Literal, Optional
from datetime import date, datetime

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator
from app.name_validation import validate_display_name


class CourseCreate(BaseModel):
    course_name: str = Field(..., min_length=1, max_length=100)
    course_code: str = Field(..., min_length=1, max_length=50)
    course_description: Optional[str] = None

    @field_validator("course_name")
    @classmethod
    def validate_course_name(cls, value: str) -> str:
        """
        Prevents users from creating courses with only spaces.
        """
        return validate_display_name(value, "Course name") if value else value

    @field_validator("course_code")
    @classmethod
    def course_code_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be blank")
        return value.strip()

    @field_validator("course_description")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        """
        Stores empty descriptions as None instead of keeping blank text.
        """
        if value is not None and not value.strip():
            return None
        return value.strip() if value is not None else value


class CourseUpdate(BaseModel):
    course_name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    course_code: Optional[str] = Field(default=None, min_length=1, max_length=50)
    course_description: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def reject_null_required_fields(cls, data):
        """
        Rejects explicit null for fields that map to NOT NULL database columns.
        Omitted fields are still allowed for partial updates.
        """
        if isinstance(data, dict):
            for field in ("course_name", "course_code"):
                if field in data and data[field] is None:
                    raise ValueError(f"{field} cannot be null")
        return data

    @field_validator("course_name")
    @classmethod
    def validate_course_name(cls, value: Optional[str]) -> Optional[str]:
        """
        Allows partial updates, but rejects blank values when fields are provided.
        """
        return validate_display_name(value, "Course name") if value is not None else value

    @field_validator("course_code")
    @classmethod
    def course_code_not_blank(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not value.strip():
            raise ValueError("must not be blank")
        return value.strip() if value is not None else value

    @field_validator("course_description")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        """
        Allows instructors to clear a description by sending an empty string.
        """
        if value is not None and not value.strip():
            return None
        return value.strip() if value is not None else value


class CourseResponse(BaseModel):
    course_id: int
    created_by_user_id: int
    course_name: str
    course_code: str
    course_description: Optional[str] = None
    status: Literal["active", "archived"]


class TermTemplateResponse(BaseModel):
    term: str
    start_date: date
    end_date: date


class NextCourseOfferingSectionResponse(BaseModel):
    """
    The next automatically generated section for a course, term, and year.
    """

    course_id: int
    term: str
    year: int
    section: str


class CourseOfferingCreate(BaseModel):
    course_id: int = Field(..., gt=0)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    term: str = Field(..., min_length=1, max_length=50)
    year: int = Field(..., ge=2000, le=2100)

    @field_validator("term")
    @classmethod
    def term_not_blank(cls, value: str) -> str:
        """
        Prevents instructors from creating offerings with a blank term.
        """
        if not value.strip():
            raise ValueError("must not be blank")
        return value.strip()

    @field_validator("end_date")
    @classmethod
    def end_date_must_not_be_before_start_date(cls, value: Optional[date], info):
        """
        Keeps offering dates valid when both start and end dates are provided.
        """
        start_date = info.data.get("start_date")

        if value is not None and start_date is not None and value < start_date:
            raise ValueError("end_date must not be before start_date")

        return value

    @field_validator("year")
    @classmethod
    def year_must_not_be_in_the_past(cls, value: int) -> int:
        """
        Course offerings can only be created for the current year or later.
        """
        current_year = date.today().year
        if value < current_year:
            raise ValueError(f"year must be {current_year} or later")
        return value


class CourseOfferingUpdate(BaseModel):
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    term: Optional[str] = Field(default=None, min_length=1, max_length=50)
    year: Optional[int] = Field(default=None, ge=2000, le=2100)

    @field_validator("term")
    @classmethod
    def term_not_blank(cls, value: Optional[str]) -> Optional[str]:
        """
        Allows partial updates, but rejects a blank term if provided.
        """
        if value is not None and not value.strip():
            raise ValueError("must not be blank")
        return value.strip() if value is not None else value

    @field_validator("end_date")
    @classmethod
    def end_date_must_not_be_before_start_date(cls, value: Optional[date], info):
        """
        Validates date order when both dates are included in the same update request.
        """
        start_date = info.data.get("start_date")

        if value is not None and start_date is not None and value < start_date:
            raise ValueError("end_date must not be before start_date")

        return value


class CourseOfferingResponse(BaseModel):
    offering_id: int
    course_id: int
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    section: str
    term: str
    year: int
    status: Literal["active", "archived"]
    can_view_exams: bool = True
    can_view_roster: bool = True
    can_view_results: bool = True
    can_view_analytics: bool = True


class CourseMemberResponse(BaseModel):
    """A course owner, co-instructor, or teaching assistant."""

    user_id: int
    email: str
    first_name: str
    last_name: str
    role: Literal["owner", "co_instructor", "ta"]


class CourseMemberAdd(BaseModel):
    email: EmailStr


class CourseMemberHistoryEntry(BaseModel):
    """One add/remove event for the course collaborators history panel."""

    audit_id: int
    action: Literal["course.member.add", "course.member.remove"]
    actor_email: Optional[str] = None
    details: Optional[str] = None
    success: bool
    created_at: datetime


class TAOfferingPermission(BaseModel):
    offering_id: int = Field(..., ge=1)
    can_view_exams: bool = False
    can_view_roster: bool = False
    can_view_results: bool = False
    can_view_analytics: bool = False


class TAInviteCreate(BaseModel):
    first_name: str = Field(..., min_length=1, max_length=100)
    last_name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    department: Optional[str] = Field(default=None, max_length=200)
    assignments: list[TAOfferingPermission] = Field(default_factory=list)

    @field_validator("first_name", "last_name")
    @classmethod
    def names_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be blank")
        return value.strip()


class TAInviteResponse(CourseMemberResponse):
    activation_email_sent: bool


class InstructorInviteCreate(BaseModel):
    """Invite a co-instructor by email (create pending account or attach existing)."""

    first_name: str = Field(..., min_length=1, max_length=100)
    last_name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    department: Optional[str] = Field(default=None, max_length=200)

    @field_validator("first_name", "last_name")
    @classmethod
    def names_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be blank")
        return value.strip()


class InstructorInviteResponse(CourseMemberResponse):
    activation_email_sent: bool


class CollaboratorCandidate(BaseModel):
    """An instructor or TA eligible to invite onto a course."""

    user_id: int
    email: str
    first_name: str
    last_name: str
    role: Literal["instructor", "ta"]


class CollaboratorBatchInvite(BaseModel):
    user_ids: list[int] = Field(..., min_length=1)
    assignments: list[TAOfferingPermission] = Field(default_factory=list)

    @field_validator("user_ids")
    @classmethod
    def user_ids_unique(cls, value: list[int]) -> list[int]:
        if len(value) != len(set(value)):
            raise ValueError("each user may appear only once")
        return value

    @field_validator("assignments")
    @classmethod
    def offering_ids_must_be_unique(
        cls,
        value: list[TAOfferingPermission],
    ) -> list[TAOfferingPermission]:
        offering_ids = [assignment.offering_id for assignment in value]
        if len(offering_ids) != len(set(offering_ids)):
            raise ValueError("each offering may appear only once")
        return value


class CollaboratorInviteResult(BaseModel):
    user_id: int
    email: str
    first_name: str
    last_name: str
    role: Literal["co_instructor", "ta"]
    status: Literal["added", "error"]
    detail: Optional[str] = None


class CollaboratorBatchInviteResponse(BaseModel):
    results: list[CollaboratorInviteResult]
    added_count: int
    error_count: int


class TAOfferingPermissionResponse(TAOfferingPermission):
    section: str
    term: str
    year: int


class TAAssignmentsUpdate(BaseModel):
    assignments: list[TAOfferingPermission] = Field(default_factory=list)

    @field_validator("assignments")
    @classmethod
    def offering_ids_must_be_unique(
        cls,
        value: list[TAOfferingPermission],
    ) -> list[TAOfferingPermission]:
        offering_ids = [assignment.offering_id for assignment in value]
        if len(offering_ids) != len(set(offering_ids)):
            raise ValueError("each offering may appear only once")
        return value

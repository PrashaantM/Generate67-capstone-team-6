"""
Schemas for Course Management endpoints.
"""

from datetime import date, datetime
from typing import Literal, Optional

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
    course_name: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=100,
    )
    course_code: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=50,
    )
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
    def validate_course_name(
        cls,
        value: Optional[str],
    ) -> Optional[str]:
        """
        Allows partial updates, but rejects blank values when fields are provided.
        """
        return (
            validate_display_name(value, "Course name")
            if value is not None
            else value
        )

    @field_validator("course_code")
    @classmethod
    def course_code_not_blank(
        cls,
        value: Optional[str],
    ) -> Optional[str]:
        if value is not None and not value.strip():
            raise ValueError("must not be blank")
        return value.strip() if value is not None else value

    @field_validator("course_description")
    @classmethod
    def clean_description(
        cls,
        value: Optional[str],
    ) -> Optional[str]:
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
    section: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=20,
    )
    term: str = Field(..., min_length=1, max_length=50)
    year: int = Field(..., ge=2000, le=2100)

    @field_validator("section")
    @classmethod
    def section_not_blank(
        cls,
        value: Optional[str],
    ) -> Optional[str]:
        """
        Allows section to be omitted for automatic generation, while still
        rejecting blank section values when one is explicitly supplied.
        """
        if value is not None and not value.strip():
            raise ValueError("must not be blank")
        return value.strip() if value is not None else value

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
    def end_date_must_not_be_before_start_date(
        cls,
        value: Optional[date],
        info,
    ):
        """
        Keeps offering dates valid when both start and end dates are provided.
        """
        start_date = info.data.get("start_date")

        if (
            value is not None
            and start_date is not None
            and value < start_date
        ):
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
    section: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=20,
    )
    term: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=50,
    )
    year: Optional[int] = Field(
        default=None,
        ge=2000,
        le=2100,
    )

    @model_validator(mode="before")
    @classmethod
    def reject_null_required_fields(cls, data):
        """
        Rejects explicit null for fields backed by NOT NULL database columns.

        Omitted fields remain valid for partial updates.
        """
        if isinstance(data, dict):
            for field in ("section", "term", "year"):
                if field in data and data[field] is None:
                    raise ValueError(f"{field} cannot be null")

        return data

    @field_validator("section", "term")
    @classmethod
    def not_blank(
        cls,
        value: Optional[str],
    ) -> Optional[str]:
        """
        Allows partial updates, but rejects blank section or term values if provided.
        """
        if value is not None and not value.strip():
            raise ValueError("must not be blank")

        return value.strip() if value is not None else value

    @field_validator("end_date")
    @classmethod
    def end_date_must_not_be_before_start_date(
        cls,
        value: Optional[date],
        info,
    ):
        """
        Validates date order when both dates are included in the same update request.
        """
        start_date = info.data.get("start_date")

        if (
            value is not None
            and start_date is not None
            and value < start_date
        ):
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


class CourseMemberResponse(BaseModel):
    """A course owner or co-instructor, as shown on the Collaborators panel."""

    user_id: int
    email: str
    first_name: str
    last_name: str
    role: Literal["owner", "co_instructor"]


class CourseMemberAdd(BaseModel):
    email: EmailStr


class CourseMemberHistoryEntry(BaseModel):
    """One add/remove event for the course collaborators history panel."""

    audit_id: int
    action: Literal[
        "course.member.add",
        "course.member.remove",
    ]
    actor_email: Optional[str] = None
    details: Optional[str] = None
    success: bool
    created_at: datetime

"""
Schemas for Course Management endpoints.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


class CourseCreate(BaseModel):
    course_name: str = Field(..., min_length=1, max_length=255)
    course_code: str = Field(..., min_length=1, max_length=50)
    course_description: Optional[str] = None

    @field_validator("course_name", "course_code")
    @classmethod
    def not_blank(cls, value: str) -> str:
        """
        Prevents users from creating courses with only spaces.
        """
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
    course_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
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

    @field_validator("course_name", "course_code")
    @classmethod
    def not_blank(cls, value: Optional[str]) -> Optional[str]:
        """
        Allows partial updates, but rejects blank values when fields are provided.
        """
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
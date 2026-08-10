import re
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

STUDENT_NUMBER_PATTERN = r"^\d{8}$"


class RosterEntryCreate(BaseModel):
    student_number: str = Field(..., min_length=1, max_length=50)
    first_name: str = Field(..., min_length=1, max_length=100)
    last_name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr

    @field_validator("student_number")
    @classmethod
    def student_number_must_be_8_digits(cls, value: str) -> str:
        """
        Student numbers are institution-issued 8-digit identifiers.
        """
        value = value.strip()
        if not re.fullmatch(STUDENT_NUMBER_PATTERN, value):
            raise ValueError("student_number must be an 8-digit number")
        return value

    @field_validator("first_name", "last_name")
    @classmethod
    def names_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class RosterEntryUpdate(BaseModel):
    student_number: str | None = Field(default=None, min_length=1, max_length=50)
    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, min_length=1, max_length=100)
    email: EmailStr | None = None

    @field_validator("student_number")
    @classmethod
    def student_number_must_be_8_digits(cls, value: str | None) -> str | None:
        """
        Student numbers are institution-issued 8-digit identifiers.
        """
        if value is None:
            return value
        value = value.strip()
        if not re.fullmatch(STUDENT_NUMBER_PATTERN, value):
            raise ValueError("student_number must be an 8-digit number")
        return value

    @field_validator("first_name", "last_name")
    @classmethod
    def names_must_not_be_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class RosterEntryResponse(BaseModel):
    offering_roster_id: int
    offering_id: int
    student_id: int
    student_number: str | None
    first_name: str | None
    last_name: str | None
    email: str | None
    anonymous_id: str
    enrolled_at: datetime


class RosterImportRowError(BaseModel):
    row: int
    message: str


class RosterImportResponse(BaseModel):
    added: int
    errors: list[RosterImportRowError]
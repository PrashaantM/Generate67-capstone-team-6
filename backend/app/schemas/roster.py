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
        if not re.fullmatch(STUDENT_NUMBER_PATTERN, value):
            raise ValueError("student_number must be an 8-digit number")
        return value


class RosterEntryResponse(BaseModel):
    offering_roster_id: int
    offering_id: int
    student_id: int
    student_number: str
    first_name: str
    last_name: str
    email: str
    enrolled_at: datetime


class RosterImportRowError(BaseModel):
    row: int
    message: str


class RosterImportResponse(BaseModel):
    added: int
    errors: list[RosterImportRowError]

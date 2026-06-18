from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class RosterEntryCreate(BaseModel):
    student_number: str = Field(..., min_length=1, max_length=50)
    first_name: str = Field(..., min_length=1, max_length=100)
    last_name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr


class RosterEntryResponse(BaseModel):
    offering_roster_id: int
    offering_id: int
    student_id: int
    student_number: str
    first_name: str
    last_name: str
    email: str
    enrolled_at: datetime

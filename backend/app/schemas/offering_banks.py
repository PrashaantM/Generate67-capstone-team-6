from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class OfferingBankAssign(BaseModel):
    bank_id: int = Field(..., gt=0)


class OfferingBankResponse(BaseModel):
    offering_question_bank_id: int
    offering_id: int
    bank_id: int
    bank_name: str
    description: str | None = None
    status: Literal["active", "archived"] = "active"
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topics: list[str] | None = None
    learning_outcomes: list[str] | None = None
    question_count: int = 0
    assigned_at: datetime

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

VariantStrategy = Literal["both", "questions", "answers"]
VariantStatus = Literal["generated", "finalized", "exported"]


class GenerateVariantsRequest(BaseModel):
    count: int = Field(..., ge=1, le=26)
    strategy: VariantStrategy


class RegenerateVariantsRequest(BaseModel):
    count: int = Field(..., ge=1, le=26)
    strategy: VariantStrategy


class VariantResponse(BaseModel):
    variant_id: int
    exam_id: int
    variant_label: str
    status: VariantStatus
    generated_at: datetime


class GenerateVariantsResponse(BaseModel):
    exam_id: int
    count: int
    strategy: VariantStrategy
    variants: list[VariantResponse]
    stub: bool = True


class RegenerateVariantsResponse(BaseModel):
    exam_id: int
    count: int
    strategy: VariantStrategy
    variants: list[VariantResponse]
    stub: bool = True

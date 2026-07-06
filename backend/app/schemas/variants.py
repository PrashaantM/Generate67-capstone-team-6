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


class VariantAnswerOptionDetail(BaseModel):
    option_label: str
    option_text: str


class VariantQuestionDetail(BaseModel):
    question_number: int
    question_text: str
    answer_options: list[VariantAnswerOptionDetail]


class VariantDetailResponse(BaseModel):
    variant_id: int
    exam_id: int
    variant_label: str
    status: VariantStatus
    generated_at: datetime
    exam_title: str
    instructions: str | None = None
    questions: list[VariantQuestionDetail]


class GenerateVariantsResponse(BaseModel):
    exam_id: int
    count: int
    strategy: VariantStrategy
    variants: list[VariantResponse]


class RegenerateVariantsResponse(BaseModel):
    exam_id: int
    count: int
    strategy: VariantStrategy
    variants: list[VariantResponse]

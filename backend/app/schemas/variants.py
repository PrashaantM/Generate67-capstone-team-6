from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

VariantStrategy = Literal["both", "questions", "answers"]
VariantStatus = Literal["generated", "finalized", "exported"]


class GenerateVariantsRequest(BaseModel):
    count: int = Field(..., ge=1, le=100)
    strategy: VariantStrategy = "both"


class RegenerateVariantsRequest(BaseModel):
    count: int = Field(..., ge=1, le=100)
    strategy: VariantStrategy = "both"


class VariantResponse(BaseModel):
    variant_id: int
    exam_id: int
    variant_label: str
    status: VariantStatus
    generated_at: datetime
    version_number: int | None = None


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


class AnswerKeyIssue(BaseModel):
    question_number: int
    issue: str


class AnswerKeyQuestion(BaseModel):
    question_number: int
    question_text: str
    correct_labels: list[str]
    correct_options: list[VariantAnswerOptionDetail]
    is_valid: bool


class VariantAnswerKeyResponse(BaseModel):
    variant_id: int
    exam_id: int
    variant_label: str
    status: VariantStatus
    generated_at: datetime
    exam_title: str
    is_valid: bool
    issue_count: int
    issues: list[AnswerKeyIssue]
    questions: list[AnswerKeyQuestion]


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


class GenerationSessionResponse(BaseModel):
    """Response schema for variant generation session (Issue #4, Sub-task 4.3)."""
    generation_id: int
    exam_id: int
    count: int
    strategy: VariantStrategy
    generated_at: datetime
    generated_by_user_id: int
    generated_by_name: str | None = None
    is_active: bool
    notes: str | None = None
    variant_count: int  # Computed: actual number of variants in this generation


class GenerationSessionListResponse(BaseModel):
    """List of generation sessions for an exam (Issue #4, Sub-task 4.3)."""
    exam_id: int
    exam_title: str
    generations: list[GenerationSessionResponse]


class ActivateGenerationRequest(BaseModel):
    """Request to activate (restore) an archived generation (Issue #4, Sub-task 4.3)."""
    notes: str | None = Field(None, max_length=500, description="Optional reason for restoring")


class ActivateGenerationResponse(BaseModel):
    """Response after activating a generation (Issue #4, Sub-task 4.3)."""
    generation_id: int
    exam_id: int
    is_active: bool
    variant_count: int
    message: str


class DeleteGenerationResponse(BaseModel):
    """Response after deleting an archived generation (Issue #4, Sub-task 4.3)."""
    generation_id: int
    exam_id: int
    deleted_variant_count: int
    message: str

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

VariantStrategy = Literal["both", "questions", "answers"]
VariantStatus = Literal["generated", "finalized", "exported"]


class GenerateVariantsRequest(BaseModel):
    count: int = Field(..., ge=1, le=100)
    strategy: VariantStrategy = "both"


class VariantResponse(BaseModel):
    variant_id: int
    exam_id: int
    variant_label: str
    status: VariantStatus
    generated_at: datetime
    version_number: int | None = None
    generation_id: int | None = None
    strategy: VariantStrategy | None = None
    generation_count: int | None = None


class VariantAnswerOptionDetail(BaseModel):
    answer_option_id: int | None = None
    option_label: str
    option_text: str


class VariantQuestionDetail(BaseModel):
    exam_question_id: int | None = None
    question_number: int
    question_text: str
    question_type: str = "mc"
    #: The blanks a fill in the blank question has, read off its accepted
    #: answers. The preview labels one write-in line per blank, the same way the
    #: exported paper does, so the two agree.
    blank_keys: list[str] = Field(default_factory=list)
    answer_options: list[VariantAnswerOptionDetail]


class VariantDetailResponse(BaseModel):
    variant_id: int
    exam_id: int
    variant_label: str
    version_number: int | None = None
    status: VariantStatus
    generated_at: datetime
    exam_title: str
    instructions: str | None = None
    standard_rules: str | None = None
    integrity_statement: str | None = None
    questions: list[VariantQuestionDetail]


class AnswerKeyIssue(BaseModel):
    question_number: int
    issue: str


# Accepted answers for a manually graded question. blank_key identifies which
# fill-in-the-blank slot the answers belong to, and is None for short answer
# questions, which have a single unnamed answer slot.
class AcceptedAnswerGroup(BaseModel):
    blank_key: str | None = None
    answers: list[str] = Field(default_factory=list)


class AnswerKeyQuestion(BaseModel):
    exam_question_id: int | None = None
    question_number: int
    question_text: str
    question_type: str = "mc"
    #: True for short answer / fill in the blank, whose marks are entered by
    #: hand. Those questions map no lettered options, so correct_labels and
    #: correct_options stay empty and accepted_answers carries the key instead.
    graded_manually: bool = False
    accepted_answers: list[AcceptedAnswerGroup] = Field(default_factory=list)
    answer_options: list[VariantAnswerOptionDetail] = Field(default_factory=list)
    correct_labels: list[str]
    correct_options: list[VariantAnswerOptionDetail]
    is_valid: bool


class VariantAnswerKeyResponse(BaseModel):
    variant_id: int
    exam_id: int
    variant_label: str
    version_number: int | None = None
    status: VariantStatus
    generated_at: datetime
    exam_title: str
    is_valid: bool
    issue_count: int
    issues: list[AnswerKeyIssue]
    questions: list[AnswerKeyQuestion]


# The original (unshuffled) exam is not a row in exam_variant -- it has no
# variant_id/status/generated_at of its own -- so these two responses drop
# those fields rather than filling them with sentinel values, but otherwise
# mirror VariantDetailResponse/VariantAnswerKeyResponse exactly (same nested
# question/option shapes) so the frontend can reuse its variant preview and
# answer-key rendering for the original exam too.
class OriginalExamDetailResponse(BaseModel):
    exam_id: int
    exam_title: str
    instructions: str | None = None
    standard_rules: str | None = None
    integrity_statement: str | None = None
    questions: list[VariantQuestionDetail]


class OriginalExamAnswerKeyResponse(BaseModel):
    exam_id: int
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


VariantGenerationJobStatusValue = Literal["queued", "processing", "completed", "failed"]


class VariantGenerationJobQueued(BaseModel):
    """Returned immediately when a generate/regenerate request is enqueued."""

    job_id: int
    status: VariantGenerationJobStatusValue


class VariantGenerationJobStatus(BaseModel):
    """Polled by the frontend until the worker finishes (or fails) the job."""

    job_id: int
    exam_id: int
    status: VariantGenerationJobStatusValue
    result: GenerateVariantsResponse | None = None
    error_message: str | None = None

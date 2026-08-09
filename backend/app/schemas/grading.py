"""Request/response shapes for manual grading of written answers."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class GradingQueueQuestion(BaseModel):
    """One hand-graded question's progress, for the grading entry screen."""

    exam_question_id: int
    question_number: int
    question_text: str
    question_type: str
    marks: float
    blank_keys: list[str] = Field(default_factory=list)
    response_count: int
    graded_count: int
    awaiting_count: int
    #: Responses another grader currently has reserved.
    claimed_count: int
    status: Literal["Not started", "In progress", "Complete"]
    #: Names of graders with an open session on this question, for the
    #: Grader column.
    graders: list[str] = Field(default_factory=list)


class GradingQueueResponse(BaseModel):
    exam_id: int
    questions: list[GradingQueueQuestion]


class ClaimRequest(BaseModel):
    #: "question" reserves every ungraded response at once, which is how a
    #: single grader normally takes an entire question. "batch" hands out
    #: batch_size at a time, for when several people split one question.
    scope: Literal["question", "batch"] = "batch"
    batch_size: int | None = Field(default=None, ge=1, le=200)


class BlankMark(BaseModel):
    blank_key: str = Field(..., min_length=1, max_length=20)
    marks: float = Field(..., ge=0)


class ClaimedBlank(BaseModel):
    blank_key: str
    marks_awarded: float


class AcceptedAnswerGroup(BaseModel):
    """What a written answer is compared against, per blank.

    blank_key is None for short answer, which has a single unnamed answer slot.
    """

    blank_key: str | None = None
    answers: list[str] = Field(default_factory=list)


class ClaimedResponse(BaseModel):
    student_question_response_id: int
    student_id: int
    student_number: str
    first_name: str | None = None
    last_name: str | None = None
    variant_label: str
    grading_status: str
    marks_awarded: float
    blanks: list[ClaimedBlank] = Field(default_factory=list)
    response_text: str | None = None
    grader_comment: str | None = None


class GradingSessionResponse(BaseModel):
    grading_session_id: int
    exam_id: int
    exam_question_id: int
    question_number: int
    question_text: str
    question_type: str
    marks: float
    blank_keys: list[str] = Field(default_factory=list)
    accepted_answers: list[AcceptedAnswerGroup] = Field(default_factory=list)
    scope: Literal["question", "batch"]
    expires_at: datetime
    #: Still awaiting a grader after this batch was handed out, so the UI can
    #: say whether another batch is waiting.
    remaining_count: int
    responses: list[ClaimedResponse] = Field(default_factory=list)


class ResponseMarkEntry(BaseModel):
    student_question_response_id: int
    #: Omitted means zero. A grader works through a batch entering marks only
    #: for the answers that earned any, so leaving one out is a deliberate zero
    #: rather than a missing value.
    marks: float | None = Field(default=None, ge=0)
    blanks: list[BlankMark] | None = None
    grader_comment: str | None = Field(default=None, max_length=4000)
    response_text: str | None = Field(default=None, max_length=4000)


class ConfirmBatchRequest(BaseModel):
    entries: list[ResponseMarkEntry] = Field(default_factory=list)
    #: False keeps the session open so the grader can take the next batch
    #: without starting over.
    end_session: bool = True


class ConfirmBatchResponse(BaseModel):
    exam_question_id: int
    graded_count: int
    awaiting_count: int
    is_fully_graded: bool


class RecordRemainingRequest(BaseModel):
    """Instructor action closing out whatever nobody graded."""

    confirm: bool = True


class RegradeRequest(BaseModel):
    marks: float | None = Field(default=None, ge=0)
    blanks: list[BlankMark] | None = None
    grader_comment: str | None = Field(default=None, max_length=4000)
    response_text: str | None = Field(default=None, max_length=4000)
    #: Required. A recorded mark that changes without a stated reason cannot be
    #: explained back to the student who queried it.
    reason: str = Field(..., min_length=1, max_length=1000)


class GradeHistoryEntry(BaseModel):
    grade_history_id: int
    previous_marks: float | None = None
    new_marks: float
    reason: str | None = None
    changed_by_name: str | None = None
    #: Captured when the change was made, so the row stays answerable even if
    #: the account is later removed and changed_by_name comes back empty.
    changed_by_email: str | None = None
    changed_at: datetime


class GradeHistoryResponse(BaseModel):
    student_question_response_id: int
    entries: list[GradeHistoryEntry] = Field(default_factory=list)


class ResponseSearchItem(BaseModel):
    """A single student's response, found by student number or name."""

    student_question_response_id: int
    exam_question_id: int
    question_number: int
    question_text: str
    student_id: int
    student_number: str
    first_name: str | None = None
    last_name: str | None = None
    variant_label: str
    grading_status: str
    marks_awarded: float
    marks: float
    blanks: list[ClaimedBlank] = Field(default_factory=list)
    accepted_answers: list[AcceptedAnswerGroup] = Field(default_factory=list)
    grader_comment: str | None = None
    response_text: str | None = None

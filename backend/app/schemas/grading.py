"""Request/response shapes for manual grading of written answers."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class GraderProgress(BaseModel):
    """How much of a question one grader has settled."""

    grader_user_id: int
    name: str
    graded_count: int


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
    status: Literal["Not started", "In progress", "Complete"]
    #: What each grader has done on this question, replacing the reservation
    #: that used to be shown here. Nothing is blocked by it: it is there so two
    #: people working the same question can see each other and divide the rest
    #: between them, which is the only coordination left once nothing is locked.
    grader_progress: list[GraderProgress] = Field(default_factory=list)


class GradingQueueResponse(BaseModel):
    exam_id: int
    questions: list[GradingQueueQuestion]


class QuestionProgressResponse(BaseModel):
    """How much of a question is settled, returned by the writes that move it."""

    exam_question_id: int
    graded_count: int
    awaiting_count: int
    is_fully_graded: bool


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


class GradableResponse(BaseModel):
    """One student's answer as the grading grid needs it.

    Carries what has already been recorded as well as who recorded it, because
    nothing is reserved any more: a row another grader has settled is shown
    settled rather than hidden, and it is their name that says why it cannot be
    overwritten without a regrade.
    """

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
    graded_by_user_id: int | None = None
    graded_by_name: str | None = None
    graded_at: datetime | None = None


class QuestionResponsesResponse(BaseModel):
    """A question and every response to it, for the grading grid."""

    exam_id: int
    exam_question_id: int
    question_number: int
    question_text: str
    question_type: str
    marks: float
    blank_keys: list[str] = Field(default_factory=list)
    accepted_answers: list[AcceptedAnswerGroup] = Field(default_factory=list)
    graded_count: int = 0
    awaiting_count: int = 0
    responses: list[GradableResponse] = Field(default_factory=list)


class SaveResponseRequest(BaseModel):
    """One response's marks, saved as soon as the grader has settled it.

    Omitting both `marks` and `blanks` records zero, which is what an answer
    graded Incorrect comes to. There is no answer text: the grader reads the
    paper and records a judgement rather than transcribing what is on it.
    """

    marks: float | None = Field(default=None, ge=0)
    blanks: list[BlankMark] | None = None
    grader_comment: str | None = Field(default=None, max_length=4000)


class SaveResponseResponse(BaseModel):
    student_question_response_id: int
    exam_question_id: int
    marks_awarded: float
    grading_status: str
    graded_by_name: str | None = None
    graded_at: datetime | None = None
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


class ExamGradeHistoryEntry(GradeHistoryEntry):
    """One recorded change, carrying enough to read it out of context.

    The per-response history is read inside a dialog that already names the
    student and the question. This one is a list across the whole exam, so each
    row has to say which response it is about.
    """

    student_question_response_id: int
    exam_question_id: int
    question_number: int
    student_id: int
    student_number: str
    first_name: str | None = None
    last_name: str | None = None


class ExamGradeHistoryResponse(BaseModel):
    exam_id: int
    #: Total matching the current filter, so the caller knows whether another
    #: page exists without asking for it.
    total: int = 0
    entries: list[ExamGradeHistoryEntry] = Field(default_factory=list)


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

"""
Pydantic schemas for Feature 8: Question Creation.

Design notes:
- A Question stores the reusable question prompt and metadata.
- AnswerOption stores the original/default answer labels, such as A, B, C, D.
- Future exam variants should not overwrite these default labels.
- Variant-specific labels belong in variant_answer_option.option_label.
- Correctness is stored on answer_option.is_correct so answer keys/results can map
  back through answer_option_id even when variant labels are shuffled.
- FR3.5: short_answer / cloze store accepted answers as answer_option rows with
  is_displayed=false (never printed as MC choices). cloze may set blank_key.
"""

from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.question_labels import QuestionLabelBadge


QuestionStatus = Literal["draft", "active", "archived"]
QuestionType = Literal["mc", "ma", "tf", "short_answer", "cloze"]
TagAction = Literal["added", "removed"]

#: Every stored type can go on an exam. Short answer and fill in the blank were
#: held back until their marks had somewhere to come from; they are now printed
#: with a write-in area, imported unscored, and graded through analytics.
EXAM_ELIGIBLE_QUESTION_TYPES = ("mc", "ma", "tf", "short_answer", "cloze")

#: Types whose marks cannot come from a scanned answer sheet, because the
#: student writes free text rather than filling in a choice. Responses to these
#: are imported unscored and an instructor or TA enters their marks through
#: analytics afterwards.
MANUALLY_GRADED_QUESTION_TYPES = frozenset({"short_answer", "cloze"})

_TF_OPTION_TEXTS = ("true", "false")


class AnswerOptionCreate(BaseModel):
    option_text: str = Field(..., min_length=1, max_length=2000)
    # Respondus per-choice "@" feedback (MC/MA/TF only). Shown for this
    # choice regardless of whether it's the correct answer.
    feedback: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("option_text")
    @classmethod
    def option_text_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("option_text must not be blank")
        return value

    @field_validator("feedback")
    @classmethod
    def feedback_strip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        return value or None


class AcceptedAnswerCreate(BaseModel):
    """Hidden accepted answer for short_answer / cloze (FR3.5)."""

    answer_text: str = Field(..., min_length=1, max_length=2000)
    blank_key: str | None = Field(default=None, max_length=20)

    @field_validator("answer_text")
    @classmethod
    def answer_text_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("answer_text must not be blank")
        return value

    @field_validator("blank_key")
    @classmethod
    def blank_key_strip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


def validate_cloze_accepted_answers(accepted_answers: list["AcceptedAnswerCreate"]) -> None:
    """All-or-nothing blank_key rule for cloze accepted answers."""
    if len(accepted_answers) < 1:
        raise ValueError("accepted_answers must contain at least 1 entry")
    keys = {entry.blank_key for entry in accepted_answers}
    if None in keys and len(keys) > 1:
        raise ValueError(
            "cloze blank_key must be set on all accepted answers "
            "when any blank_key is provided"
        )


def validate_option_based_answers(
    question_type: QuestionType,
    answer_options: list["AnswerOptionCreate"],
    correct_option_indices: list[int],
) -> None:
    """Type-specific invariants for MC / MA / TF displayed options."""
    if question_type not in ("mc", "ma", "tf"):
        raise ValueError(f"{question_type} is not an option-based question type")

    option_count = len(answer_options)
    if option_count < 2:
        raise ValueError("MC/MA/TF questions require at least 2 answer_options")
    if len(correct_option_indices) < 1:
        raise ValueError("MC/MA/TF questions require correct_option_indices")

    invalid_indices = [
        index
        for index in correct_option_indices
        if index < 0 or index >= option_count
    ]
    if invalid_indices:
        raise ValueError("correct_option_indices contains invalid option index")
    if len(set(correct_option_indices)) != len(correct_option_indices):
        raise ValueError("correct_option_indices must not contain duplicates")

    seen: set[str] = set()
    for option in answer_options:
        key = option.option_text.lower()
        if key in seen:
            raise ValueError("Answer options must not contain duplicate text")
        seen.add(key)

    if question_type == "mc":
        if len(correct_option_indices) != 1:
            raise ValueError("MC questions require exactly one correct answer")
    elif question_type == "ma":
        if len(correct_option_indices) < 2:
            raise ValueError("MA questions require at least two correct answers")
    elif question_type == "tf":
        if option_count != 2:
            raise ValueError("TF questions require exactly two options")
        normalized = [option.option_text.strip().lower() for option in answer_options]
        if set(normalized) != set(_TF_OPTION_TEXTS):
            raise ValueError("TF options must be exactly True and False")
        if len(correct_option_indices) != 1:
            raise ValueError("TF questions require exactly one correct answer")


class QuestionCreate(BaseModel):
    question_text: str = Field(..., min_length=1, max_length=5000)
    difficulty: Literal["easy", "medium", "hard"]
    topic: Optional[str] = Field(default=None, max_length=100)
    learning_outcome: Optional[str] = Field(default=None, max_length=255)
    status: QuestionStatus = "active"
    question_type: QuestionType = "mc"

    # Respondus general feedback: "~" (shown for a correct answer) and "@"
    # (shown for an incorrect answer), placed before any answer choice.
    general_feedback_correct: Optional[str] = Field(default=None, max_length=5000)
    general_feedback_incorrect: Optional[str] = Field(default=None, max_length=5000)

    # Suggested point value (Respondus "Points:"). A bank-level default,
    # distinct from exam_question.marks (the value actually used on a
    # specific exam).
    points: Optional[float] = Field(default=None, ge=0)

    # Reusable question_label rows to attach on creation, alongside the
    # legacy free-text topic above. Both are accepted and written
    # independently until the frontend cuts over to labels.
    label_ids: list[int] = Field(default_factory=list)

    # MC / MA / TF: displayed choices. Optional / empty for short_answer / cloze.
    answer_options: list[AnswerOptionCreate] = Field(default_factory=list, max_length=26)

    # MC / MA / TF: indices into answer_options. Empty for short_answer / cloze.
    correct_option_indices: list[int] = Field(default_factory=list)

    # FR3.5: accepted strings stored as hidden answer_option rows.
    accepted_answers: list[AcceptedAnswerCreate] = Field(default_factory=list, max_length=50)

    @field_validator("question_text")
    @classmethod
    def question_text_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("question_text must not be blank")
        return value

    @field_validator(
        "topic",
        "learning_outcome",
        "general_feedback_correct",
        "general_feedback_incorrect",
    )
    @classmethod
    def optional_text_strip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None

        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def validate_by_question_type(self):
        qtype = self.question_type

        if qtype in ("short_answer", "cloze"):
            if len(self.accepted_answers) < 1:
                raise ValueError(
                    f"{qtype} requires at least one accepted_answers entry"
                )
            if self.answer_options:
                raise ValueError(
                    f"{qtype} must not include displayed answer_options"
                )
            if self.correct_option_indices:
                raise ValueError(
                    f"{qtype} must not include correct_option_indices"
                )
            if qtype == "cloze":
                validate_cloze_accepted_answers(self.accepted_answers)
            return self

        # MC / MA / TF
        if self.accepted_answers:
            raise ValueError("MC/MA/TF questions must not include accepted_answers")
        validate_option_based_answers(
            qtype,
            self.answer_options,
            self.correct_option_indices,
        )
        return self


class QuestionUpdate(BaseModel):
    """Fields accepted when partially updating an existing question."""

    question_text: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: Optional[str] = Field(default=None, max_length=100)
    learning_outcome: Optional[str] = Field(default=None, max_length=255)
    status: QuestionStatus | None = None
    question_type: Optional[QuestionType] = None
    general_feedback_correct: Optional[str] = Field(default=None, max_length=5000)
    general_feedback_incorrect: Optional[str] = Field(default=None, max_length=5000)
    points: Optional[float] = Field(default=None, ge=0)

    # When supplied, replaces the question's full set of assigned labels,
    # independently of the legacy topic field above.
    label_ids: Optional[list[int]] = None
    answer_options: Optional[list[AnswerOptionCreate]] = Field(
        default=None,
        max_length=26,
    )
    correct_option_indices: Optional[list[int]] = Field(default=None)
    accepted_answers: Optional[list[AcceptedAnswerCreate]] = Field(
        default=None,
        max_length=50,
    )

    @field_validator("question_text")
    @classmethod
    def question_text_not_blank(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None

        value = value.strip()
        if not value:
            raise ValueError("question_text must not be blank")
        return value

    @field_validator(
        "topic",
        "learning_outcome",
        "general_feedback_correct",
        "general_feedback_incorrect",
    )
    @classmethod
    def optional_text_strip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None

        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def validate_answer_option_update(self):
        if "question_text" in self.model_fields_set and self.question_text is None:
            raise ValueError("question_text must not be null")

        if "difficulty" in self.model_fields_set and self.difficulty is None:
            raise ValueError("difficulty must not be null")

        accepted_supplied = "accepted_answers" in self.model_fields_set
        options_supplied = "answer_options" in self.model_fields_set
        indices_supplied = "correct_option_indices" in self.model_fields_set
        type_supplied = "question_type" in self.model_fields_set

        # Explicit null would violate question.question_type NOT NULL; reject
        # here with a controlled 422 instead of a raw database error.
        if type_supplied and self.question_type is None:
            raise ValueError("question_type must not be null")

        # Never accept both representations in one request.
        if accepted_supplied and (options_supplied or indices_supplied):
            raise ValueError(
                "accepted_answers cannot be combined with answer_options "
                "or correct_option_indices"
            )

        if options_supplied != indices_supplied:
            raise ValueError(
                "answer_options and correct_option_indices must be updated together"
            )

        def _validate_accepted_answers(effective_type: QuestionType | None) -> None:
            if self.accepted_answers is None or len(self.accepted_answers) < 1:
                raise ValueError("accepted_answers must contain at least 1 entry")
            # Schema only knows the payload type. Router validates against the
            # existing/effective type for PATCH payloads that omit question_type.
            if effective_type == "cloze" or self.question_type == "cloze":
                validate_cloze_accepted_answers(self.accepted_answers)

        def _validate_mc_options(effective_type: QuestionType) -> None:
            if self.answer_options is None or self.correct_option_indices is None:
                raise ValueError(
                    "answer_options and correct_option_indices must not be null"
                )
            validate_option_based_answers(
                effective_type,
                self.answer_options,
                self.correct_option_indices,
            )

        # Type changes require a full replacement payload for the new type.
        if type_supplied:
            if self.question_type in ("short_answer", "cloze"):
                if not accepted_supplied:
                    raise ValueError(
                        f"Changing question_type to {self.question_type} requires "
                        "accepted_answers"
                    )
                _validate_accepted_answers(self.question_type)
            else:
                if not options_supplied:
                    raise ValueError(
                        f"Changing question_type to {self.question_type} requires "
                        "answer_options and correct_option_indices"
                    )
                _validate_mc_options(self.question_type)
            return self

        if accepted_supplied:
            _validate_accepted_answers(self.question_type)

        if options_supplied:
            # Without an explicit type in the PATCH, only shared shape checks
            # run here; type-specific MC/MA/TF rules are enforced in the router
            # against the effective stored type.
            if self.question_type in ("mc", "ma", "tf"):
                _validate_mc_options(self.question_type)
            else:
                if self.answer_options is None or self.correct_option_indices is None:
                    raise ValueError(
                        "answer_options and correct_option_indices must not be null"
                    )
                option_count = len(self.answer_options)
                if option_count < 2:
                    raise ValueError("answer_options must contain at least 2 entries")
                indices = self.correct_option_indices
                if len(indices) < 1:
                    raise ValueError(
                        "correct_option_indices must contain at least 1 entry"
                    )
                if any(index < 0 or index >= option_count for index in indices):
                    raise ValueError(
                        "correct_option_indices contains invalid option index"
                    )
                if len(set(indices)) != len(indices):
                    raise ValueError(
                        "correct_option_indices must not contain duplicates"
                    )

        return self


class AnswerOptionResponse(BaseModel):
    answer_option_id: int
    option_text: str
    default_label: str
    is_correct: bool
    is_displayed: bool = True
    blank_key: str | None = None
    feedback: str | None = None


class QuestionResponse(BaseModel):
    question_id: int
    bank_id: int
    question_text: str
    difficulty: Optional[str] = None
    topic: Optional[str] = None
    general_feedback_correct: Optional[str] = None
    general_feedback_incorrect: Optional[str] = None
    points: Optional[float] = None
    learning_outcome: Optional[str] = None
    status: QuestionStatus
    question_type: QuestionType = "mc"
    answer_options: list[AnswerOptionResponse]
    tags: list[str] = []
    labels: list[QuestionLabelBadge] = []
    exam_eligible: bool = True
    exam_coverage_count: int = 0


class QuestionImportRowError(BaseModel):
    row: int
    message: str


class QuestionImportSkipped(BaseModel):
    question_number: int
    row: int
    message: str


class QuestionImportResponse(BaseModel):
    added: int
    errors: list[QuestionImportRowError]
    skipped: list[QuestionImportSkipped] = []
    warnings: list[QuestionImportSkipped] = []
    file_warnings: list[QuestionImportRowError] = []


class QuestionTagCreate(BaseModel):
    tag: str = Field(..., min_length=1, max_length=100)

    @field_validator("tag")
    @classmethod
    def tag_not_blank(cls, value: str) -> str:
        value = value.strip().lower()
        if not value:
            raise ValueError("tag must not be blank")
        return value


class QuestionTagHistoryEntry(BaseModel):
    tag: str
    action: TagAction
    changed_by_user_id: Optional[int] = None
    changed_at: datetime


class ExamUsageEntry(BaseModel):
    exam_id: int
    exam_title: str
    exam_date: Optional[date] = None
    term: str
    year: int
    course_code: str
    course_name: str
    marks: float
    is_mandatory: bool
    response_count: int
    correct_percentage: Optional[float] = None

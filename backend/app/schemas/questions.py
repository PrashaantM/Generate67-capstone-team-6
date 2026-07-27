"""
Pydantic schemas for Feature 8: Question Creation.

Design notes:
- A Question stores the reusable question prompt and metadata.
- AnswerOption stores the original/default answer labels, such as A, B, C, D.
- Future exam variants should not overwrite these default labels.
- Variant-specific labels belong in variant_answer_option.option_label.
- Correctness is stored on answer_option.is_correct so answer keys/results can map
  back through answer_option_id even when variant labels are shuffled.
"""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.question_labels import QuestionLabelBadge


QuestionStatus = Literal["draft", "active", "archived"]
TagAction = Literal["added", "removed"]


class AnswerOptionCreate(BaseModel):
    option_text: str = Field(..., min_length=1, max_length=2000)

    @field_validator("option_text")
    @classmethod
    def option_text_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("option_text must not be blank")
        return value


class QuestionCreate(BaseModel):
    question_text: str = Field(..., min_length=1, max_length=5000)
    difficulty: Literal["easy", "medium", "hard"]
    topic: Optional[str] = Field(default=None, max_length=100)
    learning_outcome: Optional[str] = Field(default=None, max_length=255)
    status: QuestionStatus = "active"

    # Reusable question_label rows to attach on creation, alongside the
    # legacy free-text topic above. Both are accepted and written
    # independently until the frontend cuts over to labels.
    label_ids: list[int] = Field(default_factory=list)

    # Minimum 2 options for an MCQ. Max 26 keeps default labels within A-Z.
    answer_options: list[AnswerOptionCreate] = Field(..., min_length=2, max_length=26)

    # Indices are based on answer_options order.
    # Example: [0] means option A is correct.
    # Example: [1, 3] means B and D are correct.
    correct_option_indices: list[int] = Field(..., min_length=1)

    @field_validator("question_text")
    @classmethod
    def question_text_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("question_text must not be blank")
        return value

    @field_validator("topic", "learning_outcome")
    @classmethod
    def optional_text_strip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None

        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def correct_indices_must_match_options(self):
        option_count = len(self.answer_options)

        invalid_indices = [
            index
            for index in self.correct_option_indices
            if index < 0 or index >= option_count
        ]

        if invalid_indices:
            raise ValueError("correct_option_indices contains invalid option index")

        if len(set(self.correct_option_indices)) != len(self.correct_option_indices):
            raise ValueError("correct_option_indices must not contain duplicates")

        return self

    @model_validator(mode="after")
    def answer_options_must_not_duplicate_text(self):
        seen = set()
        for option in self.answer_options:
            key = option.option_text.lower()
            if key in seen:
                raise ValueError("Answer options must not contain duplicate text")
            seen.add(key)

        return self


class QuestionUpdate(BaseModel):
    """Fields accepted when partially updating an existing question."""

    question_text: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: Optional[str] = Field(default=None, max_length=100)
    learning_outcome: Optional[str] = Field(default=None, max_length=255)
    status: QuestionStatus | None = None

    # When supplied, replaces the question's full set of assigned labels,
    # independently of the legacy topic field above.
    label_ids: Optional[list[int]] = None
    answer_options: Optional[list[AnswerOptionCreate]] = Field(
        default=None,
        min_length=2,
        max_length=26,
    )
    correct_option_indices: Optional[list[int]] = Field(default=None, min_length=1)

    @field_validator("question_text")
    @classmethod
    def question_text_not_blank(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None

        value = value.strip()
        if not value:
            raise ValueError("question_text must not be blank")
        return value

    @field_validator("topic", "learning_outcome")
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

        # Options and their correct answers form one atomic replacement.
        options_supplied = "answer_options" in self.model_fields_set
        indices_supplied = "correct_option_indices" in self.model_fields_set

        if options_supplied != indices_supplied:
            raise ValueError(
                "answer_options and correct_option_indices must be updated together"
            )

        if options_supplied:
            if self.answer_options is None or self.correct_option_indices is None:
                raise ValueError(
                    "answer_options and correct_option_indices must not be null"
                )

            option_count = len(self.answer_options)
            indices = self.correct_option_indices

            if any(index < 0 or index >= option_count for index in indices):
                raise ValueError(
                    "correct_option_indices contains invalid option index"
                )

            if len(set(indices)) != len(indices):
                raise ValueError(
                    "correct_option_indices must not contain duplicates"
                )

            seen = set()
            for option in self.answer_options:
                key = option.option_text.lower()
                if key in seen:
                    raise ValueError("Answer options must not contain duplicate text")
                seen.add(key)

        return self


class AnswerOptionResponse(BaseModel):
    answer_option_id: int
    option_text: str
    default_label: str
    is_correct: bool


class QuestionResponse(BaseModel):
    question_id: int
    bank_id: int
    question_text: str
    difficulty: Optional[str] = None
    topic: Optional[str] = None
    learning_outcome: Optional[str] = None
    status: QuestionStatus
    answer_options: list[AnswerOptionResponse]
    tags: list[str] = []
    labels: list[QuestionLabelBadge] = []
    exam_coverage_count: int = 0


class QuestionImportRowError(BaseModel):
    row: int
    message: str


class QuestionImportResponse(BaseModel):
    added: int
    errors: list[QuestionImportRowError]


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

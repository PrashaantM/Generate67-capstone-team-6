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

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


QuestionStatus = Literal["draft", "active", "archived"]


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
    difficulty: Optional[str] = Field(default=None, max_length=50)
    topic: Optional[str] = Field(default=None, max_length=100)
    learning_outcome: Optional[str] = Field(default=None, max_length=255)
    status: QuestionStatus = "active"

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

    @field_validator("difficulty", "topic", "learning_outcome")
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
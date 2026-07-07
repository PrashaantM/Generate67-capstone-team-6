from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class AvailableQuestionResponse(BaseModel):
    """
    Compact question metadata needed by the exam-builder selection UI.

    Full answer options are not returned here because Issue #222 only lists
    eligible questions. The frontend only needs an option count at this stage.
    """
    question_id: int
    bank_id: int
    bank_name: str
    question_text: str
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: str | None = None
    learning_outcome: str | None = None
    status: Literal["active"]
    option_count: int


class ExamQuestionCreate(BaseModel):
    question_id: int = Field(..., gt=0)
    question_number: int = Field(..., gt=0)
    marks: float = Field(..., gt=0)
    is_mandatory: bool = False


class ExamQuestionBulkCreate(BaseModel):
    questions: list[ExamQuestionCreate] = Field(..., min_length=1)


class ExamQuestionUpdate(BaseModel):
    question_number: int | None = Field(default=None, gt=0)
    marks: float | None = Field(default=None, gt=0)
    is_mandatory: bool | None = None


class ExamQuestionReorderItem(BaseModel):
    exam_question_id: int = Field(..., gt=0)
    question_number: int = Field(..., gt=0)


class ExamQuestionReorder(BaseModel):
    questions: list[ExamQuestionReorderItem] = Field(..., min_length=1)


class ExamQuestionResponse(BaseModel):
    exam_question_id: int
    exam_id: int
    question_id: int
    question_number: int
    marks: float
    is_mandatory: bool
    question_text: str
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: str | None = None
    learning_outcome: str | None = None
    status: Literal["active", "draft", "archived"]
    bank_id: int
    bank_name: str


class ExamQuestionPoolCreate(BaseModel):
    bank_id: int = Field(..., gt=0)
    questions_to_draw: int | None = Field(default=None, gt=0)
    difficulty_distribution: dict[str, int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_difficulty_distribution(self):
        allowed_difficulties = {"easy", "medium", "hard"}
        unknown_difficulties = set(self.difficulty_distribution) - allowed_difficulties

        if unknown_difficulties:
            raise ValueError(
                "difficulty_distribution can only include easy, medium, and hard"
            )

        if any(count < 0 for count in self.difficulty_distribution.values()):
            raise ValueError("difficulty_distribution values must be non-negative")

        if (
            self.questions_to_draw is not None
            and sum(self.difficulty_distribution.values()) > self.questions_to_draw
        ):
            raise ValueError(
                "difficulty_distribution total cannot exceed questions_to_draw"
            )

        return self


class ExamQuestionPoolResponse(BaseModel):
    pool_id: int
    exam_id: int
    bank_id: int
    bank_name: str
    questions_to_draw: int | None = None
    difficulty_distribution: dict[str, int]
    created_at: datetime


class ExamConstructionConfigUpdate(BaseModel):
    number_of_versions: int = Field(..., gt=0, le=100)
    questions_per_exam: int = Field(..., gt=0)
    shuffle_questions: bool = True
    shuffle_answers: bool = True
    difficulty_distribution: dict[str, int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_difficulty_distribution(self):
        allowed_difficulties = {"easy", "medium", "hard"}
        unknown_difficulties = set(self.difficulty_distribution) - allowed_difficulties

        if unknown_difficulties:
            raise ValueError(
                "difficulty_distribution can only include easy, medium, and hard"
            )

        if any(count < 0 for count in self.difficulty_distribution.values()):
            raise ValueError("difficulty_distribution values must be non-negative")

        if sum(self.difficulty_distribution.values()) > self.questions_per_exam:
            raise ValueError(
                "difficulty_distribution total cannot exceed questions_per_exam"
            )

        return self


class ExamConstructionConfigResponse(BaseModel):
    exam_id: int
    number_of_versions: int
    questions_per_exam: int
    shuffle_questions: bool
    shuffle_answers: bool
    difficulty_distribution: dict[str, int]
    updated_at: datetime

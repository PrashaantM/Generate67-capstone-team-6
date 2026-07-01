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


class ExamQuestionBulkCreate(BaseModel):
    questions: list[ExamQuestionCreate] = Field(..., min_length=1)

    @model_validator(mode="after")
    def prevent_duplicate_questions_and_numbers(self):
        question_ids = [question.question_id for question in self.questions]
        question_numbers = [question.question_number for question in self.questions]

        if len(set(question_ids)) != len(question_ids):
            raise ValueError("Duplicate question_id values are not allowed")

        if len(set(question_numbers)) != len(question_numbers):
            raise ValueError("Duplicate question_number values are not allowed")

        return self


class ExamQuestionResponse(BaseModel):
    exam_question_id: int
    exam_id: int
    question_id: int
    question_number: int
    marks: float
    question_text: str
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: str | None = None
    learning_outcome: str | None = None
    status: Literal["active", "draft", "archived"]
    bank_id: int
    bank_name: str

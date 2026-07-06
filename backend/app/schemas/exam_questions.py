from typing import Literal

from pydantic import BaseModel, Field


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


class ExamQuestionUpdate(BaseModel):
    question_number: int | None = Field(default=None, gt=0)
    marks: float | None = Field(default=None, gt=0)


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
    question_text: str
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: str | None = None
    learning_outcome: str | None = None
    status: Literal["active", "draft", "archived"]
    bank_id: int
    bank_name: str

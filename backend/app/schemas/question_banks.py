from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

class QuestionBankCreate(BaseModel):
    course_id: int = Field(..., gt=0)
    offering_id: int | None = Field(default=None, gt=0)
    bank_name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    status: Literal["active", "archived"] = "active"

    @field_validator("bank_name")
    @classmethod
    def bank_name_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be blank")
        return value.strip()

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            return None
        return value.strip() if value is not None else value

class QuestionBankBase(BaseModel):
    bank_name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    status: Literal["active", "archived"] = "active"
    question_count: int = 0

class QuestionBankResponse(QuestionBankBase):
    bank_id: int
    course_id: int
    created_by_user_id: int
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topics: list[str] | None = None
    learning_outcomes: list[str] | None = None
    is_assigned: bool | None = None
    source_bank_id: int | None = None

class QuestionBankDetailResponse(QuestionBankResponse):
    course_name: str
    is_owner: bool

class SharedQuestionBankResponse(QuestionBankBase):
    bank_id: int
    course_name: str

class QuestionBankQuestionCreate(BaseModel):
    bank_id: int
    question_id: int
    source_label: str | None = Field(default=None, max_length=10)
    source_exam_name: str | None = Field(default=None, max_length=100)
    source_year: int | None = None
    notes: str | None = None

class QuestionBankQuestionResponse(BaseModel):
    question_bank_question_id: int
    bank_id: int
    question_id: int
    source_label: str | None = Field(default=None, max_length=10)
    source_exam_name: str | None = Field(default=None, max_length=100)
    source_year: int | None = None
    notes: str | None = None

# For temporary Basemodel for testing QuestionBankQuestion
class Question(BaseModel):
    question_text: str
    difficulty: str | None = Field(default=None, max_length=50)
    topic: str | None = Field(default=None, max_length=100)
    learning_outcome: str | None = Field(default=None, max_length=255)
    status: Literal["active", "archived", "draft"] = "active"


class QuestionBankUpdate(BaseModel):
    bank_name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    status: Literal["active", "archived"] | None = None

    @field_validator("bank_name")
    @classmethod
    def bank_name_not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("must not be blank")
        return value.strip() if value is not None else value

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            return None
        return value.strip() if value is not None else value

    @model_validator(mode="after")
    def at_least_one_field(self) -> "QuestionBankUpdate":
        if all(v is None for v in (self.bank_name, self.description, self.status)):
            raise ValueError("At least one field must be provided")
        return self

class QuestionBankDuplicateRequest(BaseModel):
    new_name: str = Field(min_length=1, max_length=200)
    target_course_id: int = Field(..., gt=0)

    @field_validator("new_name")
    @classmethod
    def new_name_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value

class QuestionBankMeta(BaseModel):
    difficulty: str | None = None
    topic: str| None = None
    learning_outcome: str | None = None

class QuestionBankUpdateStatus(BaseModel):
    status: Literal["active", "archived"]
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.schemas.questions import QuestionImportRowError
from app.name_validation import validate_display_name

BankPermission = Literal["view", "edit"]

class QuestionBankCreate(BaseModel):
    course_id: int = Field(..., gt=0)
    offering_id: int | None = Field(default=None, gt=0)
    bank_name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    status: Literal["active", "archived"] = "active"

    @field_validator("bank_name")
    @classmethod
    def bank_name_not_blank(cls, value: str) -> str:
        return validate_display_name(value, "Question bank name")

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            return None
        return value.strip() if value is not None else value

class QuestionBankResponse(BaseModel):
    bank_id: int
    course_id: int
    created_by_user_id: int
    bank_name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    status: Literal["active", "archived"] = "active"
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topics: list[str] | None = None
    learning_outcomes: list[str] | None = None
    question_count: int = 0
    is_assigned: bool | None = None
    # UR2.27: how many instructors this bank has been shared with. Populated
    # for the bank's own owner and for share recipients (shared-with-me); 0
    # for anyone else who happens to see the bank.
    share_count: int = 0
    # Populated on list/detail responses so the frontend can gate controls
    # from a single backend source of truth (see get_bank_access_summary).
    can_edit: bool | None = None
    can_copy: bool | None = None
    can_manage_shares: bool | None = None
    can_delete_bank: bool | None = None

class QuestionBankDetailResponse(QuestionBankResponse):
    course_name: str
    can_edit: bool
    can_copy: bool
    can_manage_shares: bool
    can_delete_bank: bool

class QuestionBankDuplicateRequest(BaseModel):
    target_course_id: int = Field(..., gt=0)
    target_offering_id: int | None = Field(default=None, gt=0)
    new_name: str | None = Field(default=None, min_length=1, max_length=100)

    @field_validator("new_name")
    @classmethod
    def clean_new_name(cls, value: str | None) -> str | None:
        return validate_display_name(value, "Question bank name") if value is not None else value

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
    bank_name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None
    status: Literal["active", "archived"] | None = None

    @field_validator("bank_name")
    @classmethod
    def bank_name_not_blank(cls, value: str | None) -> str | None:
        return validate_display_name(value, "Question bank name") if value is not None else value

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

class QuestionBankMeta(BaseModel):
    difficulty: str | None = None
    topic: str| None = None
    learning_outcome: str | None = None

class QuestionBankUpdateStatus(BaseModel):
    status: Literal["active", "archived"]


class QuestionBankImportSkipped(BaseModel):
    # question_number is this block's 1-based position among every question
    # block located in the file (valid and invalid alike) — not its position
    # within the created bank, which would be misleading since skipped
    # questions leave gaps in the bank's own numbering.
    question_number: int
    row: int
    message: str


class QuestionBankShareResponse(BaseModel):
    user_id: int
    email: str
    first_name: str
    last_name: str
    permission: BankPermission
    can_manage_shares: bool

class QuestionBankShareAdd(BaseModel):
    email: EmailStr
    permission: BankPermission
    # Only the bank creator may set this to True (see add_bank_share);
    # a non-creator share manager's request silently keeps it False.
    can_manage_shares: bool = False

class QuestionBankShareUpdate(BaseModel):
    permission: BankPermission
    # None means "leave can_manage_shares unchanged"; only the bank creator
    # may pass a non-None value (see update_bank_share).
    can_manage_shares: bool | None = None

class SharedQuestionBankResponse(QuestionBankResponse):
    permission: BankPermission


class QuestionBankHistoryEntry(BaseModel):
    # A synthesized "source-table"-id string (e.g. "bank-3", "tag-12"), since
    # this merges rows from three separate tables (question_bank_history,
    # question_tag_history, question_label_history) with independent id
    # sequences -- see get_bank_history in routers/question_banks.py.
    history_id: str
    bank_id: int
    entity_type: Literal["bank", "question", "share", "tag", "label"]
    entity_id: int | None = None
    entity_label_snapshot: str | None = None
    action: str
    field_name: str | None = None
    old_value: str | None = None
    new_value: str | None = None
    changed_by_user_id: int | None = None
    changed_by_email_snapshot: str | None = None
    # Looked up live via changed_by_user_id, not stored -- unlike
    # changed_by_email_snapshot (fixed at write time for this bank's own
    # rows), this reflects the actor's *current* name and will change if
    # they rename, or go NULL if their account is later deleted.
    changed_by_first_name: str | None = None
    changed_by_last_name: str | None = None
    changed_at: datetime


class QuestionBankImportResponse(BaseModel):
    bank_id: int
    course_id: int
    offering_id: int | None = None
    bank_name: str
    question_count: int
    skipped: list[QuestionBankImportSkipped] = []
    # Non-blocking, per-question notices for questions that WERE imported
    # (e.g. Respondus defaulting an unmarked correct answer to choice A).
    # Same shape as `skipped` -- question_number is the block's 1-based
    # position among every question located in the file.
    warnings: list[QuestionBankImportSkipped] = []
    # File-level notices not tied to any one question (e.g. a blank line
    # inside a Respondus "Answers:" list). `row` refers to a line number
    # for line-numbered formats, or is otherwise best-effort.
    file_warnings: list[QuestionImportRowError] = []

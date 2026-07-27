"""
Pydantic schemas for the reusable QuestionLabel system.

Design notes:
- A QuestionLabel is a reusable entity (name, description, color) that many
  questions can share, scoped to a course (or 'global' for cross-course
  labels). This replaces question.topic and question_tag as the source of
  truth; both are kept in place and dual-written for backward compatibility
  until the frontend cuts over.
- LabelSummary is the lightweight shape embedded on QuestionResponse.
"""

import re
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


LabelAction = Literal["added", "removed"]
LabelScope = Literal["course", "global"]

_HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


class LabelSummary(BaseModel):
    label_id: int
    name: str
    description: Optional[str] = None
    color: Optional[str] = None
    usage_count: int = 0


class QuestionLabelBadge(BaseModel):
    """Compact label shape embedded on question/exam-question responses."""

    label_id: int
    name: str
    color: Optional[str] = None


class QuestionLabelUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=1000)
    color: Optional[str] = Field(default=None, max_length=7)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("name must not be blank")
        return value

    @field_validator("description")
    @classmethod
    def description_strip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("color")
    @classmethod
    def color_must_be_hex(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if not value:
            return None
        if not _HEX_COLOR_RE.fullmatch(value):
            raise ValueError("color must be a hex value like #FF8800")
        return value


class QuestionLabelCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=1000)
    color: Optional[str] = Field(default=None, max_length=7)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("name must not be blank")
        return value

    @field_validator("description")
    @classmethod
    def description_strip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("color")
    @classmethod
    def color_must_be_hex(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if not value:
            return None
        if not _HEX_COLOR_RE.fullmatch(value):
            raise ValueError("color must be a hex value like #FF8800")
        return value


class QuestionLabelResponse(BaseModel):
    label_id: int
    name: str
    description: Optional[str] = None
    color: Optional[str] = None
    scope_type: LabelScope
    course_id: Optional[int] = None
    usage_count: int
    created_at: datetime


class QuestionLabelHistoryEntry(BaseModel):
    label_id: Optional[int] = None
    label_name_snapshot: str
    action: LabelAction
    changed_by_user_id: Optional[int] = None
    changed_at: datetime

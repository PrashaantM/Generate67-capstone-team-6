"""Schemas for admin student PII scrub / offering retention (FR12.2)."""

from datetime import date
from typing import Optional

from pydantic import BaseModel, Field


DEFAULT_STUDENT_PII_RETENTION_MONTHS = 12


class RetentionPolicyInfo(BaseModel):
    student_pii_retention_months: int = DEFAULT_STUDENT_PII_RETENTION_MONTHS
    compliance_frameworks: list[str] = ["FIPPA", "GDPR"]
    notes: str = (
        "Student name and email can be cleared after an offering ends, "
        "while student numbers and anonymous IDs stay for scoring and reports. "
        "Default window: 12 months after offering end date (see legal notice)."
    )


class RetentionInventory(BaseModel):
    students_total: int
    students_with_name: int
    students_with_email: int
    offerings_eligible_for_scrub: int
    students_with_pii_on_eligible_offerings: int


class RetentionOverviewResponse(BaseModel):
    policy: RetentionPolicyInfo
    inventory: RetentionInventory


class AnonymizeStudentRequest(BaseModel):
    student_number: Optional[str] = None
    email: Optional[str] = None


class AnonymizeStudentResponse(BaseModel):
    student_id: int
    student_number: str
    anonymous_id: Optional[str] = None
    rows_updated: int


class ScrubOfferingRequest(BaseModel):
    offering_id: int
    retention_months: int = Field(
        default=DEFAULT_STUDENT_PII_RETENTION_MONTHS,
        ge=1,
        le=120,
    )
    dry_run: bool = False
    force: bool = False


class ScrubOfferingResponse(BaseModel):
    offering_id: int
    end_date: Optional[date] = None
    eligible: bool
    students_considered: int
    students_scrubbed: int
    students_skipped_active_elsewhere: int
    dry_run: bool
    message: str

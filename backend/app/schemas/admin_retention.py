"""Application-level student PII retention controls supporting FR12.1."""

from datetime import date, datetime

from pydantic import BaseModel, Field


STUDENT_PII_RETENTION_MONTHS = 12
_CANONICAL_ANONYMOUS_ID_PATTERN = r"^STU-[0-9A-F]{24}$"


class RetentionPolicyInfo(BaseModel):
    student_pii_retention_months: int = STUDENT_PII_RETENTION_MONTHS
    eligibility_rule: str = (
        "Student PII may be scrubbed only when every linked course offering "
        "has an end date at least 12 calendar months in the past."
    )
    fields_removed: list[str] = Field(
        default_factory=lambda: [
            "student_number",
            "first_name",
            "last_name",
            "email",
        ]
    )
    history_retained: list[str] = Field(
        default_factory=lambda: [
            "student_id",
            "anonymous_id",
            "offering_roster",
            "variant_assignments",
            "exam_results",
            "question_responses",
            "analytics_history",
        ]
    )


class RetentionInventory(BaseModel):
    students_total: int
    students_with_pii: int
    students_scrubbed: int
    students_currently_eligible: int
    offerings_total: int
    offerings_currently_eligible: int


class RetentionOverviewResponse(BaseModel):
    policy: RetentionPolicyInfo = Field(default_factory=RetentionPolicyInfo)
    inventory: RetentionInventory


class StudentRetentionRequest(BaseModel):
    anonymous_id: str = Field(
        ...,
        min_length=28,
        max_length=28,
        pattern=_CANONICAL_ANONYMOUS_ID_PATTERN,
    )


class StudentRetentionExecuteRequest(StudentRetentionRequest):
    confirm: bool = False


class StudentOfferingRetentionStatus(BaseModel):
    offering_id: int
    course_code: str
    term: str
    year: int
    section: str
    end_date: date | None = None
    eligible_on: date | None = None
    eligible: bool
    reason: str


class StudentRetentionPreview(BaseModel):
    student_id: int
    anonymous_id: str
    eligible: bool
    already_scrubbed: bool
    pii_scrubbed_at: datetime | None = None
    fields_to_remove: list[str] = Field(default_factory=list)
    retained_data: list[str] = Field(default_factory=list)
    reason: str
    offerings: list[StudentOfferingRetentionStatus] = Field(default_factory=list)


class StudentRetentionExecuteResponse(BaseModel):
    student_id: int
    anonymous_id: str
    scrubbed: bool
    already_scrubbed: bool
    pii_scrubbed_at: datetime | None = None
    audit_labels_redacted: int = 0
    upload_filenames_normalized: int = 0
    message: str


class OfferingRetentionRequest(BaseModel):
    offering_id: int = Field(..., ge=1)


class OfferingRetentionExecuteRequest(OfferingRetentionRequest):
    confirm: bool = False


class OfferingStudentRetentionStatus(BaseModel):
    anonymous_id: str
    eligible: bool
    already_scrubbed: bool
    fields_to_remove: list[str] = Field(default_factory=list)
    reason: str


class OfferingRetentionPreview(BaseModel):
    offering_id: int
    course_code: str
    term: str
    year: int
    section: str
    end_date: date | None = None
    eligible_on: date | None = None
    eligible: bool
    reason: str
    students_total: int
    students_eligible: int
    students_already_scrubbed: int
    students_skipped: int
    students: list[OfferingStudentRetentionStatus] = Field(default_factory=list)


class OfferingRetentionExecuteResponse(BaseModel):
    offering_id: int
    students_total: int
    students_scrubbed: int
    students_already_scrubbed: int
    students_skipped: int
    audit_labels_redacted: int
    upload_filenames_normalized: int
    message: str

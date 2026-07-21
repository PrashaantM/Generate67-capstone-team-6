from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ResultImportIssue(BaseModel):
    row: int | None = None
    severity: Literal["error", "warning"] = "error"
    code: str
    message: str


class ResultImportValidationSummary(BaseModel):
    rows_total: int = 0
    rows_accepted: int = 0
    rows_rejected: int = 0
    warning_count: int = 0
    error_count: int = 0
    issues: list[ResultImportIssue] = Field(default_factory=list)


class ResultImportResponse(BaseModel):
    exam_id: int
    upload_id: int
    file_name: str
    status: str
    students_imported: int
    responses_imported: int
    analyze_url: str
    validation_summary: ResultImportValidationSummary


class ResultUploadHistoryItem(BaseModel):
    upload_id: int
    file_name: str
    status: str
    upload_date: datetime


def build_validation_summary(
    *,
    rows_total: int,
    rows_accepted: int,
    issues: list[ResultImportIssue],
) -> ResultImportValidationSummary:
    warning_count = sum(1 for issue in issues if issue.severity == "warning")
    error_count = sum(1 for issue in issues if issue.severity == "error")
    rejected_rows = {
        issue.row
        for issue in issues
        if issue.severity == "error" and issue.row is not None
    }
    rows_rejected = (
        len(rejected_rows)
        if rejected_rows
        else (rows_total - rows_accepted if error_count else 0)
    )

    # Hard / pre-parse failures often have rows_total=0 and no per-row ids.
    # Still report at least one rejected unit so the summary does not show
    # error_count > 0 with rows_rejected = 0.
    if error_count > 0 and rows_accepted == 0 and rows_rejected == 0:
        rows_rejected = 1
        if rows_total == 0:
            rows_total = 1

    return ResultImportValidationSummary(
        rows_total=rows_total,
        rows_accepted=rows_accepted,
        rows_rejected=rows_rejected,
        warning_count=warning_count,
        error_count=error_count,
        issues=list(issues),
    )


def validation_failure_detail(
    message: str,
    summary: ResultImportValidationSummary,
) -> dict:
    return {
        "message": message,
        "validation_summary": summary.model_dump(),
    }

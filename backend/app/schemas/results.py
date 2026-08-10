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
    #: Responses imported unscored because their question is graded by hand.
    #: Zero for an all-MC exam, so the caller can skip the notice entirely.
    responses_awaiting_grading: int = 0
    analyze_url: str
    validation_summary: ResultImportValidationSummary


class ResultUploadHistoryItem(BaseModel):
    upload_id: int
    file_name: str
    status: str
    upload_date: datetime


class ResultDeletionResponse(BaseModel):
    exam_id: int
    results_deleted: int
    responses_deleted: int
    uploads_deleted: int
    message: str


def build_validation_summary(
    *,
    rows_total: int,
    rows_accepted: int,
    issues: list[ResultImportIssue],
) -> ResultImportValidationSummary:
    """Build upload outcome totals for results CSV import.

    Uploads are transactional (all-or-nothing). When any error fails the
    upload and no rows were accepted:

    - Parsed student rows: ``rows_rejected`` equals ``rows_total`` so the
      summary reflects the full rollback, while ``issues`` still lists the
      specific invalid rows.
    - Pre-parse / file-level failures: leave ``rows_total`` and
      ``rows_rejected`` at 0 (do not invent a student-row count); callers
      rely on ``error_count`` / ``issues`` for the file rejection.
    """
    warning_count = sum(1 for issue in issues if issue.severity == "warning")
    error_count = sum(1 for issue in issues if issue.severity == "error")

    if error_count > 0 and rows_accepted == 0:
        # Failed upload outcome: reject every parsed student row, or none
        # when the failure happened before any student rows were parsed.
        rows_rejected = rows_total
    else:
        rows_rejected = max(rows_total - rows_accepted, 0)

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
    # Preserve a machine-readable code for audit logging even when several
    # row-level issues are aggregated into one validation response.
    error_issue = next(
        (issue for issue in summary.issues if issue.severity == "error"),
        None,
    )
    code = error_issue.code if error_issue else "validation_failed"
    return {
        "message": message,
        "code": code,
        "validation_summary": summary.model_dump(),
    }

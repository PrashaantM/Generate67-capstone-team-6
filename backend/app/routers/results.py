import csv
from datetime import timezone
from io import StringIO
import re
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import EmailStr, TypeAdapter, ValidationError

from app.auth_utils import require_course_staff, require_instructor
from app.database import get_db
from app.schemas.questions import MANUALLY_GRADED_QUESTION_TYPES
from app.schemas.results import (
    ResultDeletionResponse,
    ResultImportIssue,
    ResultImportResponse,
    ResultUploadHistoryItem,
    build_validation_summary,
    validation_failure_detail,
)
from app.services.course_access import record_ta_access, require_exam_access
from app.services.audit_log import write_audit_log
from app.services.exam_history_lock import lock_exam_history


router = APIRouter(prefix="/results", tags=["results"])


REQUIRED_COLUMNS = {
    "student_number",
    "first_name",
    "last_name",
    "email",
    "variant_label",
}

OPTIONAL_COLUMNS = {
    "variant_id",
    "generation_id",
}

# Results CSVs have no row/size cap unlike the question-bank importer's
# MAX_IMPORT_FILE_SIZE_BYTES / MAX_IMPORT_QUESTION_BLOCKS
# (question_banks.py). An oversized or malformed file could otherwise tie up
# a request — and the exam-history lock held for the whole upload — for an
# extended period.
MAX_RESULT_FILE_SIZE_BYTES = 2 * 1024 * 1024
MAX_RESULT_ROWS = 1000

_EMAIL_VALIDATOR = TypeAdapter(EmailStr)


def _question_number(column_name: str) -> int:
    return int(column_name.lower().replace("q", ""))


def _raise_validation_failure(
    message: str,
    *,
    rows_total: int = 0,
    issues: list[ResultImportIssue] | None = None,
) -> None:
    summary = build_validation_summary(
        rows_total=rows_total,
        rows_accepted=0,
        issues=issues or [
            ResultImportIssue(
                severity="error",
                code="validation_failed",
                message=message,
            )
        ],
    )
    raise HTTPException(
        status_code=400,
        detail=validation_failure_detail(message, summary),
    )


def _import_error_detail(
    message: str,
    *,
    code: str,
    row: int | None = None,
) -> dict[str, Any]:
    """Structured import error so handlers do not guess codes from wording."""
    detail: dict[str, Any] = {
        "message": message,
        "code": code,
    }
    if row is not None:
        detail["row"] = row
    return detail


def _safe_audit_error(upload_id: int, exc: HTTPException) -> str:
    """Return an audit details string that never includes PII from error messages.

    Import errors store student numbers in their human-readable message field.
    Only the structured error code (which never contains user data) is recorded.
    """
    detail = exc.detail
    if isinstance(detail, dict):
        code = detail.get("code", "unknown")
        row = detail.get("row")
        suffix = f"; row={row}" if row is not None else ""
        return f"upload_id={upload_id}; error_code={code}{suffix}"
    return f"upload_id={upload_id}; error=upload_failed"


def _raise_import_error(
    message: str,
    *,
    code: str,
    row: int | None = None,
    status_code: int = 400,
) -> None:
    raise HTTPException(
        status_code=status_code,
        detail=_import_error_detail(message, code=code, row=row),
    )


def _collect_import_error(
    exc: HTTPException,
    issues: list[ResultImportIssue],
    status_codes: list[int],
) -> None:
    """Add a structured row error to an aggregate validation response."""
    detail = exc.detail
    issues.append(
        ResultImportIssue(
            row=detail.get("row"),
            severity="error",
            code=detail["code"],
            message=detail["message"],
        )
    )
    status_codes.append(exc.status_code)


def _read_csv_rows(
    file_contents: bytes,
) -> tuple[list[dict[str, str]], list[str]]:
    try:
        decoded = file_contents.decode("utf-8-sig")
    except UnicodeDecodeError:
        _raise_validation_failure("CSV file is not valid UTF-8.")

    reader = csv.DictReader(StringIO(decoded))

    if not reader.fieldnames:
        _raise_validation_failure("CSV is missing headers.")

    normalized_headers = [
        (header or "").strip().lower()
        for header in reader.fieldnames
    ]

    if any(not header for header in normalized_headers):
        _raise_validation_failure("CSV contains a blank column header.")

    duplicate_headers = sorted(
        {
            header
            for header in normalized_headers
            if normalized_headers.count(header) > 1
        }
    )
    if duplicate_headers:
        _raise_validation_failure(
            "CSV contains duplicate columns: "
            f"{', '.join(duplicate_headers)}"
        )

    reader.fieldnames = normalized_headers

    missing = REQUIRED_COLUMNS - set(normalized_headers)
    if missing:
        _raise_validation_failure(
            f"CSV missing required columns: {', '.join(sorted(missing))}"
        )

    question_columns = [
        column
        for column in normalized_headers
        if column.startswith("q") and column[1:].isdigit()
    ]

    if not question_columns:
        _raise_validation_failure(
            "CSV must include question columns such as q1, q2, q3."
        )

    unexpected_columns = sorted(
        column
        for column in normalized_headers
        if column not in REQUIRED_COLUMNS
        and column not in OPTIONAL_COLUMNS
        and column not in question_columns
    )
    if unexpected_columns:
        _raise_validation_failure(
            "CSV contains unexpected columns: "
            f"{', '.join(unexpected_columns)}"
        )

    question_columns.sort(key=_question_number)
    question_numbers = [
        _question_number(column)
        for column in question_columns
    ]
    expected_numbers = list(range(1, max(question_numbers) + 1))

    if question_numbers != expected_numbers:
        _raise_validation_failure(
            "Question columns must be contiguous and start at q1. "
            f"Received: {', '.join(question_columns)}."
        )

    rows = list(reader)

    if not rows:
        _raise_validation_failure("CSV file has no student rows.")

    if len(rows) > MAX_RESULT_ROWS:
        _raise_validation_failure(
            f"CSV has {len(rows)} student rows, which exceeds the "
            f"{MAX_RESULT_ROWS} limit per upload. Split it into smaller files."
        )

    seen_student_numbers: set[str] = set()
    issues: list[ResultImportIssue] = []

    for row_number, row in enumerate(rows, start=2):
        if None in row:
            issues.append(
                ResultImportIssue(
                    row=row_number,
                    severity="error",
                    code="malformed_row",
                    message=(
                        f"Row {row_number}: CSV row contains more values "
                        "than the header defines."
                    ),
                )
            )
            continue

        for column in REQUIRED_COLUMNS:
            if not (row.get(column) or "").strip():
                issues.append(
                    ResultImportIssue(
                        row=row_number,
                        severity="error",
                        code="missing_required_field",
                        message=(
                            f"Row {row_number}: Missing required field: "
                            f"{column}."
                        ),
                    )
                )

        student_number = (row.get("student_number") or "").strip()
        if student_number:
            if student_number in seen_student_numbers:
                issues.append(
                    ResultImportIssue(
                        row=row_number,
                        severity="error",
                        code="duplicate_student_number",
                        message=(
                            f"Row {row_number}: Duplicate student_number "
                            f"{student_number} in this upload."
                        ),
                    )
                )
            else:
                seen_student_numbers.add(student_number)

        email = (row.get("email") or "").strip()
        if email:
            try:
                _EMAIL_VALIDATOR.validate_python(email)
            except ValidationError:
                issues.append(
                    ResultImportIssue(
                        row=row_number,
                        severity="error",
                        code="invalid_email",
                        message=f"Row {row_number}: Invalid email address.",
                    )
                )

    if issues:
        message = (
            issues[0].message
            if len(issues) == 1
            else "Results CSV validation failed."
        )
        _raise_validation_failure(
            message,
            rows_total=len(rows),
            issues=issues,
        )

    return rows, question_columns


async def _verify_exam_owner(
    db: Any,
    exam_id: int,
    instructor_id: int,
) -> dict:
    """Confirms the exam exists and belongs to this instructor.

    This is a pure ownership check with no opinion on the exam's lifecycle
    status — it backs both the results-upload endpoint (which layers
    _enforce_uploadable_exam_status on top) and the read-only upload-history
    endpoint, which must stay reachable for archived exams too.
    """
    exam = await db.fetchrow(
        """
        SELECT
            e.exam_id,
            e.offering_id,
            e.exam_title,
            e.status AS exam_status,
            co.status AS offering_status,
            c.status AS course_status
        FROM exam e
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN course c
          ON c.course_id = co.course_id
        WHERE e.exam_id = $1
          AND user_can_access_course(c.course_id, $2)
        """,
        exam_id,
        instructor_id,
    )

    if not exam:
        raise HTTPException(
            status_code=404,
            detail="Exam not found.",
        )

    return dict(exam)


def _enforce_uploadable_exam_status(exam: dict) -> None:
    """Raises 409 unless this exam is currently eligible for a new results
    upload. Only the upload endpoint should call this — history/read access
    must remain available regardless of the exam's current lifecycle status.
    """
    if exam["course_status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Results cannot be uploaded under an archived course.",
        )

    if exam["offering_status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Results cannot be uploaded under an archived course offering.",
        )

    if exam["exam_status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Results cannot be uploaded for an archived exam.",
        )

    if exam["exam_status"] not in ("ready", "analytics_available"):
        raise HTTPException(
            status_code=409,
            detail="Results can only be uploaded for a ready exam.",
        )


async def _find_roster_student(
    db: Any,
    offering_id: int,
    row: dict[str, str],
):
    student = await db.fetchrow(
        """
        SELECT
            s.student_id,
            s.student_number,
            s.first_name,
            s.last_name,
            s.email
        FROM offering_roster r
        JOIN student s
          ON s.student_id = r.student_id
        WHERE r.offering_id = $1
          AND s.student_number = $2
        """,
        offering_id,
        row["student_number"].strip(),
    )

    if student is None:
        return None

    if student["email"].strip().lower() != row["email"].strip().lower():
        return None

    return student


async def _load_exam_grading_config(
    db: Any,
    exam_id: int,
) -> dict:
    row = await db.fetchrow(
        """
        SELECT
            e.total_marks,
            COUNT(eq.exam_question_id)::int AS question_count,
            COALESCE(SUM(eq.marks), 0) AS question_marks
        FROM exam e
        LEFT JOIN exam_question eq
          ON eq.exam_id = e.exam_id
        WHERE e.exam_id = $1
        GROUP BY e.exam_id, e.total_marks
        """,
        exam_id,
    )

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Exam not found.",
        )

    config = dict(row)
    question_count = int(config["question_count"])
    total_marks = float(config["total_marks"] or 0)
    question_marks = float(config["question_marks"] or 0)

    if question_count == 0:
        raise HTTPException(
            status_code=409,
            detail="Results cannot be uploaded because the exam has no questions.",
        )

    if total_marks <= 0 or question_marks <= 0:
        raise HTTPException(
            status_code=409,
            detail=(
                "Results cannot be uploaded because exam marks "
                "must be greater than zero."
            ),
        )

    if total_marks != question_marks:
        raise HTTPException(
            status_code=409,
            detail=(
                "Exam total_marks does not match the sum of "
                "exam question marks."
            ),
        )

    return {
        "question_count": question_count,
        "total_marks": total_marks,
    }


async def _find_existing_student_result(
    db: Any,
    exam_id: int,
    student_id: int,
):
    return await db.fetchrow(
        """
        SELECT ser.student_exam_result_id
        FROM student_exam_result ser
        JOIN result_upload ru
          ON ru.upload_id = ser.upload_id
        WHERE ru.exam_id = $1
          AND ser.student_id = $2
        LIMIT 1
        """,
        exam_id,
        student_id,
    )


async def _find_variant(
    db: Any,
    exam_id: int,
    *,
    variant_label: str,
    variant_id: int | None = None,
    generation_id: int | None = None,
    row_number: int,
):
    if variant_id is not None:
        variant = await db.fetchrow(
            """
            SELECT variant_id, variant_label, generation_id
            FROM exam_variant
            WHERE variant_id = $1
              AND exam_id = $2
            """,
            variant_id,
            exam_id,
        )
        if variant is None:
            _raise_import_error(
                (
                    f"Row {row_number}: "
                    f"Variant id {variant_id} does not exist for this exam."
                ),
                code="variant_mismatch",
                row=row_number,
            )

        if variant["variant_label"] != variant_label:
            _raise_import_error(
                (
                    f"Row {row_number}: Variant id {variant_id} belongs to "
                    f"variant label {variant['variant_label']}, not "
                    f"{variant_label}."
                ),
                code="variant_mismatch",
                row=row_number,
            )

        if (
            generation_id is not None
            and variant["generation_id"] != generation_id
        ):
            _raise_import_error(
                (
                    f"Row {row_number}: Variant id {variant_id} belongs to "
                    f"generation {variant['generation_id']}, not "
                    f"{generation_id}."
                ),
                code="variant_mismatch",
                row=row_number,
            )

        return variant

    if generation_id is not None:
        variant = await db.fetchrow(
            """
            SELECT variant_id
            FROM exam_variant
            WHERE exam_id = $1
              AND generation_id = $2
              AND variant_label = $3
            """,
            exam_id,
            generation_id,
            variant_label,
        )
        if variant is None:
            _raise_import_error(
                (
                    f"Row {row_number}: "
                    f"Variant {variant_label} does not exist for generation "
                    f"{generation_id}."
                ),
                code="variant_mismatch",
                row=row_number,
            )
        return variant

    match_count = await db.fetchval(
        """
        SELECT COUNT(*)
        FROM exam_variant
        WHERE exam_id = $1
          AND variant_label = $2
        """,
        exam_id,
        variant_label,
    )

    if match_count == 0:
        _raise_import_error(
            (
                f"Row {row_number}: "
                f"Variant {variant_label} does not exist for this exam."
            ),
            code="variant_mismatch",
            row=row_number,
        )

    if match_count > 1:
        _raise_import_error(
            (
                f"Row {row_number}: "
                f"Variant label {variant_label} matches {match_count} "
                "generations. Include generation_id or variant_id in the CSV."
            ),
            code="variant_mismatch",
            row=row_number,
        )

    return await db.fetchrow(
        """
        SELECT variant_id
        FROM exam_variant
        WHERE exam_id = $1
          AND variant_label = $2
        """,
        exam_id,
        variant_label,
    )


def _parse_optional_positive_int(
    value: str | None,
    field_name: str,
    row_number: int,
) -> int | None:
    if value is None or not value.strip():
        return None

    stripped = value.strip()
    if not stripped.isdigit() or int(stripped) <= 0:
        _raise_import_error(
            (
                f"Row {row_number}: "
                f"{field_name} must be a positive integer."
            ),
            code="invalid_identifier",
            row=row_number,
        )

    return int(stripped)


def _parse_selected_labels(value: str | None) -> list[str]:
    if value is None or not value.strip():
        return []

    labels = [
        label.strip().upper()
        for label in re.split(r"[\s,]+", value.strip())
        if label.strip()
    ]

    return list(dict.fromkeys(labels))


async def _find_question_answers(
    db: Any,
    variant_id: int,
    question_number: int,
):
    rows = await db.fetch(
        """
        SELECT
            vq.variant_question_id,
            vao.variant_answer_option_id,
            vao.option_label,
            ao.is_correct,
            eq.marks,
            eq.grading_mode,
            COALESCE(q.question_type, 'mc') AS question_type
        FROM variant_question vq
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        JOIN question q
            ON q.question_id = eq.question_id
        LEFT JOIN variant_answer_option vao
            ON vao.variant_question_id = vq.variant_question_id
        LEFT JOIN answer_option ao
            ON ao.answer_option_id = vao.answer_option_id
        WHERE vq.variant_id = $1
          AND vq.question_number = $2
        ORDER BY vao.option_label
        """,
        variant_id,
        question_number,
    )

    return [dict(row) for row in rows]


_INSERT_STUDENT_EXAM_RESULTS_SQL = """
    INSERT INTO student_exam_result (
        upload_id, student_id, variant_id, total_score, percentage
    )
    SELECT $1, student_id, variant_id, total_score, percentage
    FROM UNNEST($2::int[], $3::int[], $4::numeric[], $5::numeric[])
        AS t(student_id, variant_id, total_score, percentage)
    RETURNING student_exam_result_id, student_id
"""

_INSERT_STUDENT_QUESTION_RESPONSES_SQL = """
    INSERT INTO student_question_response (
        student_exam_result_id, variant_question_id, is_correct, marks_awarded,
        grading_status
    )
    SELECT student_exam_result_id, variant_question_id, is_correct, marks_awarded,
        grading_status
    FROM UNNEST($1::int[], $2::int[], $3::bool[], $4::numeric[], $5::text[])
        AS t(student_exam_result_id, variant_question_id, is_correct, marks_awarded,
             grading_status)
    RETURNING student_question_response_id, student_exam_result_id, variant_question_id
"""

_INSERT_STUDENT_RESPONSE_SELECTED_OPTIONS_SQL = """
    INSERT INTO student_response_selected_option (
        student_question_response_id, variant_answer_option_id
    )
    SELECT student_question_response_id, variant_answer_option_id
    FROM UNNEST($1::int[], $2::int[])
        AS t(student_question_response_id, variant_answer_option_id)
"""


@router.post(
    "/exams/{exam_id}/upload",
    response_model=ResultImportResponse,
)
async def upload_exam_results(
    exam_id: int,
    file: UploadFile = File(...),
    current_user: dict = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    if not file.filename or not file.filename.endswith(".csv"):
        _raise_validation_failure("Only CSV files are supported.")

    instructor_id = int(current_user["sub"])

    exam = await _verify_exam_owner(
        db,
        exam_id,
        instructor_id,
    )
    _enforce_uploadable_exam_status(exam)

    # Cap the read itself so an oversized upload isn't fully buffered in
    # memory just to be rejected afterward (mirrors question_banks.py's
    # MAX_IMPORT_FILE_SIZE_BYTES guard).
    file_contents = await file.read(MAX_RESULT_FILE_SIZE_BYTES + 1)
    if len(file_contents) > MAX_RESULT_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=(
                f"File exceeds the "
                f"{MAX_RESULT_FILE_SIZE_BYTES // (1024 * 1024)}MB import limit"
            ),
        )
    rows, question_columns = _read_csv_rows(file_contents)

    students_imported = 0
    responses_imported = 0
    responses_awaiting_grading = 0
    issues: list[ResultImportIssue] = []

    upload = None
    processed_upload = None
    processing_error = None

    async with db.transaction():
        # Serialize result writes with destructive variant replacement.
        await lock_exam_history(db, exam_id)

        upload = await db.fetchrow(
            """
            INSERT INTO result_upload (
                exam_id,
                uploaded_by_user_id,
                file_name,
                status
            )
            VALUES ($1, $2, $3, 'uploaded')
            RETURNING upload_id, status
            """,
            exam_id,
            instructor_id,
            file.filename,
        )

        try:
            # Invalid content rolls back partial result rows to this savepoint,
            # while the outer transaction preserves one failed upload record.
            async with db.transaction():
                grading_config = await _load_exam_grading_config(
                    db,
                    exam_id,
                )

                if (
                    len(question_columns)
                    != grading_config["question_count"]
                ):
                    expected_columns = ", ".join(
                        f"q{number}"
                        for number in range(
                            1,
                            grading_config["question_count"] + 1,
                        )
                    )
                    raise HTTPException(
                        status_code=400,
                        detail=_import_error_detail(
                            (
                                "CSV question columns do not match the exam. "
                                f"Expected: {expected_columns}."
                            ),
                            code="question_column_mismatch",
                        ),
                    )

                total_marks = grading_config["total_marks"]

                prepared_rows: list[dict[str, Any]] = []
                error_status_codes: list[int] = []

                for row_number, row in enumerate(rows, start=2):
                    variant_label = row["variant_label"].strip()
                    row_error_count = len(error_status_codes)
                    identifiers_valid = True
                    parsed_variant_id = None
                    parsed_generation_id = None

                    try:
                        parsed_variant_id = _parse_optional_positive_int(
                            row.get("variant_id"),
                            "variant_id",
                            row_number,
                        )
                    except HTTPException as exc:
                        _collect_import_error(
                            exc,
                            issues,
                            error_status_codes,
                        )
                        identifiers_valid = False

                    try:
                        parsed_generation_id = _parse_optional_positive_int(
                            row.get("generation_id"),
                            "generation_id",
                            row_number,
                        )
                    except HTTPException as exc:
                        _collect_import_error(
                            exc,
                            issues,
                            error_status_codes,
                        )
                        identifiers_valid = False

                    if not variant_label.isdigit():
                        issues.append(
                            ResultImportIssue(
                                row=row_number,
                                severity="error",
                                code="invalid_variant_label",
                                message=(
                                    f"Row {row_number}: "
                                    "Variant label must be a number."
                                ),
                            )
                        )
                        error_status_codes.append(400)

                    variant = None
                    if variant_label.isdigit() and identifiers_valid:
                        try:
                            variant = await _find_variant(
                                db,
                                exam_id,
                                variant_label=variant_label,
                                variant_id=parsed_variant_id,
                                generation_id=parsed_generation_id,
                                row_number=row_number,
                            )
                        except HTTPException as exc:
                            _collect_import_error(
                                exc,
                                issues,
                                error_status_codes,
                            )

                    student = await _find_roster_student(
                        db,
                        exam["offering_id"],
                        row,
                    )

                    if student is None:
                        issues.append(
                            ResultImportIssue(
                                row=row_number,
                                severity="error",
                                code="unrecognized_student",
                                message=(
                                    f"Row {row_number}: Student "
                                    f"{row['student_number'].strip()} is not on this "
                                    "offering roster or the roster email does not match."
                                ),
                            )
                        )
                        error_status_codes.append(400)
                    else:
                        existing_result = await _find_existing_student_result(
                            db,
                            exam_id,
                            student["student_id"],
                        )

                        if existing_result is not None:
                            issues.append(
                                ResultImportIssue(
                                    row=row_number,
                                    severity="error",
                                    code="duplicate_result",
                                    message=(
                                        f"Row {row_number}: Student "
                                        f"{row['student_number'].strip()} already has "
                                        "a result for this exam."
                                    ),
                                )
                            )
                            error_status_codes.append(409)

                    prepared_questions: list[dict[str, Any]] = []
                    # Once the roster lookup fails, the row cannot be
                    # accepted regardless of its printed answers. Keep the
                    # student error as the sole row-level failure and avoid
                    # adding misleading answer-validation noise.
                    if variant is not None and student is not None:
                        for column in question_columns:
                            selected_labels = _parse_selected_labels(
                                row.get(column)
                            )
                            question_number = _question_number(column)

                            question_answers = await _find_question_answers(
                                db,
                                variant["variant_id"],
                                question_number,
                            )

                            if not question_answers:
                                issues.append(
                                    ResultImportIssue(
                                        row=row_number,
                                        severity="error",
                                        code="invalid_answer",
                                        message=(
                                            f"Row {row_number}: "
                                            f"Question {column} does not exist for "
                                            f"variant {variant_label}."
                                        ),
                                    )
                                )
                                error_status_codes.append(400)
                                continue

                            # A manually graded question still occupies its
                            # column, because the column layout mirrors the
                            # scanner's output rather than the subset of
                            # questions it can actually score. Whatever landed
                            # in that column is not a mark, so it is reported
                            # and dropped instead of being validated as a
                            # choice or warned about as an incomplete scan.
                            graded_manually = (
                                question_answers[0]["question_type"]
                                in MANUALLY_GRADED_QUESTION_TYPES
                            )
                            if graded_manually:
                                if selected_labels:
                                    issues.append(
                                        ResultImportIssue(
                                            row=row_number,
                                            severity="warning",
                                            code="manual_grading_value_ignored",
                                            message=(
                                                f"Row {row_number}: {column} is graded "
                                                "manually. The scanned value was ignored."
                                            ),
                                        )
                                    )

                                prepared_questions.append(
                                    {
                                        "selected_labels": [],
                                        "question_answers": question_answers,
                                    }
                                )
                                continue

                            if not selected_labels:
                                issues.append(
                                    ResultImportIssue(
                                        row=row_number,
                                        severity="warning",
                                        code="incomplete_scan",
                                        message=(
                                            f"Row {row_number}: Incomplete scan — "
                                            f"{column} has no selected answer."
                                        ),
                                    )
                                )

                            answer_by_label = {
                                answer["option_label"].strip().upper(): answer
                                for answer in question_answers
                                if answer["option_label"] is not None
                            }
                            invalid_labels = [
                                label
                                for label in selected_labels
                                if label not in answer_by_label
                            ]

                            if invalid_labels:
                                issues.append(
                                    ResultImportIssue(
                                        row=row_number,
                                        severity="error",
                                        code="invalid_answer",
                                        message=(
                                            f"Row {row_number}: "
                                            f"Answer {', '.join(invalid_labels)} is not "
                                            f"valid for {column} in variant "
                                            f"{variant_label}."
                                        ),
                                    )
                                )
                                error_status_codes.append(400)
                                continue

                            prepared_questions.append(
                                {
                                    "selected_labels": selected_labels,
                                    "question_answers": question_answers,
                                }
                            )

                    if (
                        len(error_status_codes) == row_error_count
                        and variant is not None
                        and student is not None
                    ):
                        prepared_rows.append(
                            {
                                "variant": variant,
                                "student": student,
                                "questions": prepared_questions,
                            }
                        )

                if error_status_codes:
                    error_issues = [
                        issue
                        for issue in issues
                        if issue.severity == "error"
                    ]
                    message = (
                        error_issues[0].message
                        if len(error_issues) == 1
                        else "Results CSV validation failed."
                    )
                    summary = build_validation_summary(
                        rows_total=len(rows),
                        rows_accepted=0,
                        issues=issues,
                    )
                    status_code = (
                        409
                        if all(code == 409 for code in error_status_codes)
                        else 400
                    )
                    raise HTTPException(
                        status_code=status_code,
                        detail=validation_failure_detail(message, summary),
                    )

                # Score every row/question in Python first (no DB round
                # trips needed — everything scoring depends on was already
                # fetched while preparing prepared_rows). This lets the
                # three tables below each be filled with one batch
                # INSERT ... SELECT ... FROM UNNEST statement instead of a
                # per-student, per-question, per-selected-option loop of
                # single-row round trips (same technique used by
                # variant_generation.py::_persist_plans).
                exam_result_student_ids: list[int] = []
                exam_result_variant_ids: list[int] = []
                exam_result_total_scores: list[float] = []
                exam_result_percentages: list[float] = []
                per_student_questions: list[list[dict[str, Any]]] = []

                for prepared_row in prepared_rows:
                    variant = prepared_row["variant"]
                    student = prepared_row["student"]

                    total_score = 0.0
                    question_entries: list[dict[str, Any]] = []

                    for prepared_question in prepared_row["questions"]:
                        selected_labels = prepared_question["selected_labels"]
                        question_answers = prepared_question[
                            "question_answers"
                        ]
                        answer_by_label = {
                            answer["option_label"].strip().upper(): answer
                            for answer in question_answers
                            if answer["option_label"] is not None
                        }

                        correct_labels = {
                            label
                            for label, answer in answer_by_label.items()
                            if answer["is_correct"]
                        }
                        selected_label_set = set(selected_labels)
                        selected_correct_labels = (
                            selected_label_set & correct_labels
                        )
                        selected_incorrect_labels = (
                            selected_label_set - correct_labels
                        )

                        grading_mode = question_answers[0][
                            "grading_mode"
                        ]
                        question_marks = float(
                            question_answers[0]["marks"]
                        )
                        graded_manually = (
                            question_answers[0]["question_type"]
                            in MANUALLY_GRADED_QUESTION_TYPES
                        )

                        if graded_manually:
                            # A scanned sheet carries no mark for a written
                            # answer, so these are imported unscored and wait
                            # for a grader. Short-circuited here rather than
                            # falling through: with no options mapped,
                            # correct_labels and selected_label_set are both
                            # empty, and the all_or_nothing branch below would
                            # read that as a match and award full marks to
                            # every student.
                            marks_awarded = 0.0
                            is_correct = False
                        elif grading_mode == "partial_credit":
                            correct_selection_count = len(
                                selected_correct_labels
                            )
                            incorrect_selection_count = len(
                                selected_incorrect_labels
                            )
                            correct_answer_count = len(correct_labels)

                            if correct_answer_count:
                                earned_fraction = max(
                                    0.0,
                                    (
                                        correct_selection_count
                                        - incorrect_selection_count
                                    )
                                    / correct_answer_count,
                                )
                            else:
                                earned_fraction = 0.0

                            marks_awarded = round(
                                question_marks * earned_fraction,
                                2,
                            )
                        else:
                            marks_awarded = (
                                question_marks
                                if selected_label_set == correct_labels
                                else 0.0
                            )

                        is_correct = (
                            bool(correct_labels)
                            and selected_label_set == correct_labels
                        )
                        total_score += marks_awarded

                        selected_option_ids = [
                            answer_by_label[label][
                                "variant_answer_option_id"
                            ]
                            for label in selected_labels
                        ]

                        question_entries.append(
                            {
                                "variant_question_id": question_answers[0][
                                    "variant_question_id"
                                ],
                                "is_correct": is_correct,
                                "marks_awarded": marks_awarded,
                                "grading_status": (
                                    "pending" if graded_manually else "auto"
                                ),
                                "selected_option_ids": selected_option_ids,
                            }
                        )

                        responses_imported += 1
                        if graded_manually:
                            responses_awaiting_grading += 1

                    percentage = round(
                        (total_score / total_marks) * 100,
                        2,
                    )

                    exam_result_student_ids.append(student["student_id"])
                    exam_result_variant_ids.append(variant["variant_id"])
                    exam_result_total_scores.append(total_score)
                    exam_result_percentages.append(percentage)
                    per_student_questions.append(question_entries)

                    students_imported += 1

                # Batch 1: one insert for every student_exam_result row.
                exam_result_rows = await db.fetch(
                    _INSERT_STUDENT_EXAM_RESULTS_SQL,
                    upload["upload_id"],
                    exam_result_student_ids,
                    exam_result_variant_ids,
                    exam_result_total_scores,
                    exam_result_percentages,
                )

                # Matched back by student_id rather than by array position:
                # Postgres does not guarantee that INSERT ... SELECT ... FROM
                # UNNEST ... RETURNING preserves source-array order (that's
                # an unspecified detail of the current plan shape, not a
                # documented contract), so pairing exam_result_rows[i] with
                # exam_result_student_ids[i] positionally could silently
                # attach one student's result row to another student's
                # question responses. student_id is safe to key on instead
                # because student_exam_result has a UNIQUE
                # (upload_id, student_id) constraint and every row in this
                # batch shares the same upload_id, so student_id alone is
                # guaranteed unique across these rows -- a duplicate would
                # have failed the INSERT outright rather than silently
                # colliding.
                student_exam_result_id_by_student_id = {
                    row["student_id"]: row["student_exam_result_id"]
                    for row in exam_result_rows
                }

                # Batch 2: one insert for every student_question_response row
                # across every student. exam_result_student_ids and
                # per_student_questions are both pure-Python lists built
                # together in the loop above (no DB round trip between
                # them), so zipping them is safe -- unlike zipping against a
                # RETURNING result.
                response_records: list[dict[str, Any]] = []
                for student_id, question_entries in zip(
                    exam_result_student_ids, per_student_questions
                ):
                    student_exam_result_id = student_exam_result_id_by_student_id[
                        student_id
                    ]
                    for entry in question_entries:
                        response_records.append(
                            {
                                "student_exam_result_id": student_exam_result_id,
                                "variant_question_id": entry["variant_question_id"],
                                "is_correct": entry["is_correct"],
                                "marks_awarded": entry["marks_awarded"],
                                "grading_status": entry["grading_status"],
                                "selected_option_ids": entry["selected_option_ids"],
                            }
                        )

                response_rows = (
                    await db.fetch(
                        _INSERT_STUDENT_QUESTION_RESPONSES_SQL,
                        [r["student_exam_result_id"] for r in response_records],
                        [r["variant_question_id"] for r in response_records],
                        [r["is_correct"] for r in response_records],
                        [r["marks_awarded"] for r in response_records],
                        [r["grading_status"] for r in response_records],
                    )
                    if response_records
                    else []
                )

                # Matched back by (student_exam_result_id, variant_question_id)
                # rather than by position, for the same reason as batch 1:
                # student_question_response has a UNIQUE
                # (student_exam_result_id, variant_question_id) constraint,
                # so this pair is guaranteed unique across these rows.
                response_id_by_key = {
                    (
                        row["student_exam_result_id"],
                        row["variant_question_id"],
                    ): row["student_question_response_id"]
                    for row in response_rows
                }

                # Batch 3: one insert for every selected-option row, expanding
                # each question response's (possibly multiple) selected
                # options.
                selected_response_ids: list[int] = []
                selected_option_ids: list[int] = []

                for record in response_records:
                    response_id = response_id_by_key[
                        (
                            record["student_exam_result_id"],
                            record["variant_question_id"],
                        )
                    ]
                    for option_id in record["selected_option_ids"]:
                        selected_response_ids.append(response_id)
                        selected_option_ids.append(option_id)

                if selected_response_ids:
                    await db.execute(
                        _INSERT_STUDENT_RESPONSE_SELECTED_OPTIONS_SQL,
                        selected_response_ids,
                        selected_option_ids,
                    )
        except HTTPException as exc:
            await db.fetchrow(
                """
                UPDATE result_upload
                SET status = 'failed'
                WHERE upload_id = $1
                RETURNING upload_id
                """,
                upload["upload_id"],
            )
            processing_error = exc
            await write_audit_log(
                db,
                action="results.upload",
                success=False,
                actor_user_id=instructor_id,
                target_type="exam",
                target_id=exam_id,
                target_label=exam["exam_title"],
                details=_safe_audit_error(upload["upload_id"], exc),
            )
        else:
            processed_upload = await db.fetchrow(
                """
                UPDATE result_upload
                SET status = 'processed'
                WHERE upload_id = $1
                RETURNING status
                """,
                upload["upload_id"],
            )

            analytics_row = await db.fetchrow(
                """
                UPDATE exam
                SET status = 'analytics_available'
                WHERE exam_id = $1 AND status = 'ready'
                RETURNING exam_id
                """,
                exam_id,
            )

            # Ask the worker's compute_analytics task to refresh this exam's
            # cached summary (see analysis.py::get_exam_summary) instead of
            # leaving every dashboard view to recompute it from scratch.
            #
            # This touches analytics_refresh_queue before exam_analytics_cache
            # below, and delete_exam_results does the same. Match that order
            # here rather than the more narratively obvious cache-then-queue
            # one: compute_analytics (worker/worker_app/tasks.py) always
            # claims a queue row before it can know which cache row to touch,
            # so its lock order is fixed as queue-then-cache. If a request
            # handler ever locked cache-then-queue for the same exam_id while
            # the worker held queue-then-cache, a concurrent claim and
            # request could deadlock (each transaction holding the lock the
            # other one wants next). Keeping every writer's lock order
            # consistent (queue, then cache) rules that out.
            await db.execute(
                """
                INSERT INTO analytics_refresh_queue (exam_id)
                VALUES ($1)
                ON CONFLICT (exam_id) DO UPDATE SET requested_at = now()
                """,
                exam_id,
            )

            # The just-uploaded results make any existing cached summary
            # stale. Remove it now rather than waiting on the worker to
            # overwrite it (mirrors delete_exam_results, which does the same)
            # so a request that lands before the worker's next poll tick
            # recomputes live instead of serving pre-upload numbers — if the
            # worker never runs, this is a lost cache-warm optimization, not
            # a correctness bug.
            await db.execute(
                "DELETE FROM exam_analytics_cache WHERE exam_id = $1",
                exam_id,
            )

            await write_audit_log(
                db,
                action="results.upload",
                success=True,
                actor_user_id=instructor_id,
                target_type="exam",
                target_id=exam_id,
                target_label=exam["exam_title"],
                details=f"upload_id={upload['upload_id']}",
            )

            if analytics_row is not None:
                await write_audit_log(
                    db,
                    action="exam.analytics_available",
                    success=True,
                    actor_user_id=instructor_id,
                    target_type="exam",
                    target_id=exam_id,
                    target_label=exam["exam_title"],
                )

    if processing_error is not None:
        detail = processing_error.detail
        # Aggregated validation failures already contain the complete
        # row-level summary. Do not collapse them into a synthetic one-issue
        # summary while converting the error for the HTTP response.
        if isinstance(detail, dict) and "validation_summary" in detail:
            raise processing_error
        if isinstance(detail, dict) and "code" in detail and "message" in detail:
            message = detail["message"]
            summary = build_validation_summary(
                rows_total=len(rows),
                rows_accepted=0,
                issues=[
                    ResultImportIssue(
                        row=detail.get("row"),
                        severity="error",
                        code=detail["code"],
                        message=message,
                    )
                ],
            )
            raise HTTPException(
                status_code=processing_error.status_code,
                detail=validation_failure_detail(message, summary),
            )
        if isinstance(detail, str):
            # Legacy string-only errors (exam/marks setup) still wrap a summary.
            summary = build_validation_summary(
                rows_total=len(rows),
                rows_accepted=0,
                issues=[
                    ResultImportIssue(
                        severity="error",
                        code="import_error",
                        message=detail,
                    )
                ],
            )
            raise HTTPException(
                status_code=processing_error.status_code,
                detail=validation_failure_detail(detail, summary),
            )
        raise processing_error

    if upload is None or processed_upload is None:
        raise RuntimeError("Result upload did not complete")

    return ResultImportResponse(
        exam_id=exam_id,
        upload_id=upload["upload_id"],
        file_name=file.filename,
        status=processed_upload["status"],
        students_imported=students_imported,
        responses_imported=responses_imported,
        responses_awaiting_grading=responses_awaiting_grading,
        analyze_url=f"/exams/{exam_id}/analysis",
        validation_summary=build_validation_summary(
            rows_total=len(rows),
            rows_accepted=students_imported,
            issues=issues,
        ),
    )


@router.get(
    "/exams/{exam_id}/uploads",
    response_model=list[ResultUploadHistoryItem],
)
async def list_result_uploads(
    exam_id: int,
    current_user: dict = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    if current_user.get("role") == "ta":
        await require_exam_access(
            db,
            exam_id,
            int(current_user["sub"]),
            "results",
        )
    else:
        await _verify_exam_owner(db, exam_id, int(current_user["sub"]))
    await record_ta_access(
        db,
        current_user,
        action="ta.results.view",
        target_type="exam",
        target_id=exam_id,
    )

    uploads = await db.fetch(
        """
        SELECT upload_id, file_name, status, upload_date
        FROM result_upload
        WHERE exam_id = $1
        ORDER BY upload_date DESC
        LIMIT 5
        """,
        exam_id,
    )

    return [
        ResultUploadHistoryItem(
            **{**dict(row), "upload_date": row["upload_date"].replace(tzinfo=timezone.utc)}
        )
        for row in uploads
    ]


@router.delete(
    "/exams/{exam_id}",
    response_model=ResultDeletionResponse,
)
async def delete_exam_results(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    instructor_id = int(current_user["sub"])

    exam = await _verify_exam_owner(
        db,
        exam_id,
        instructor_id,
    )

    if exam["exam_status"] != "analytics_available":
        raise HTTPException(
            status_code=409,
            detail="This exam does not have processed results to remove.",
        )

    async with db.transaction():
        # Prevent result deletion from racing with an upload or variant-history
        # replacement for the same exam.
        await lock_exam_history(db, exam_id)

        results_deleted = await db.fetchval(
            """
            SELECT COUNT(*)::int
            FROM student_exam_result ser
            JOIN result_upload ru
              ON ru.upload_id = ser.upload_id
            WHERE ru.exam_id = $1
            """,
            exam_id,
        )

        responses_deleted = await db.fetchval(
            """
            SELECT COUNT(*)::int
            FROM student_question_response sqr
            JOIN student_exam_result ser
              ON ser.student_exam_result_id =
                 sqr.student_exam_result_id
            JOIN result_upload ru
              ON ru.upload_id = ser.upload_id
            WHERE ru.exam_id = $1
            """,
            exam_id,
        )

        uploads_deleted = await db.fetchval(
            """
            SELECT COUNT(*)::int
            FROM result_upload
            WHERE exam_id = $1
            """,
            exam_id,
        )

        # Delete selected options first because they belong to individual
        # question responses.
        await db.execute(
            """
            DELETE FROM student_response_selected_option
            WHERE student_question_response_id IN (
                SELECT sqr.student_question_response_id
                FROM student_question_response sqr
                JOIN student_exam_result ser
                  ON ser.student_exam_result_id =
                     sqr.student_exam_result_id
                JOIN result_upload ru
                  ON ru.upload_id = ser.upload_id
                WHERE ru.exam_id = $1
            )
            """,
            exam_id,
        )

        await db.execute(
            """
            DELETE FROM student_question_response
            WHERE student_exam_result_id IN (
                SELECT ser.student_exam_result_id
                FROM student_exam_result ser
                JOIN result_upload ru
                  ON ru.upload_id = ser.upload_id
                WHERE ru.exam_id = $1
            )
            """,
            exam_id,
        )

        await db.execute(
            """
            DELETE FROM student_exam_result
            WHERE upload_id IN (
                SELECT upload_id
                FROM result_upload
                WHERE exam_id = $1
            )
            """,
            exam_id,
        )

      
        await db.execute(
            """
            DELETE FROM result_upload
            WHERE exam_id = $1
            """,
            exam_id,
        )

        # Deleted results invalidate any cached analytics summary — remove
        # it outright rather than leaving stale statistics for whatever
        # data used to exist (also drop any pending refresh, since there's
        # nothing left to compute). Queue before cache, same lock order as
        # upload_exam_results and compute_analytics — see the comment on
        # the queue insert in upload_exam_results for why that order
        # matters for avoiding a lock-order deadlock against the worker.
        await db.execute(
            "DELETE FROM analytics_refresh_queue WHERE exam_id = $1",
            exam_id,
        )
        await db.execute(
            "DELETE FROM exam_analytics_cache WHERE exam_id = $1",
            exam_id,
        )

        updated_exam = await db.fetchrow(
            """
            UPDATE exam
            SET status = 'ready'
            WHERE exam_id = $1
              AND status = 'analytics_available'
            RETURNING exam_id
            """,
            exam_id,
        )

        if updated_exam is None:
            raise HTTPException(
                status_code=409,
                detail="Exam results could not be removed because the exam status changed.",
            )

        await write_audit_log(
            db,
            action="results.delete",
            success=True,
            actor_user_id=instructor_id,
            target_type="exam",
            target_id=exam_id,
            target_label=exam["exam_title"],
            details=(
                f"results_deleted={results_deleted}; "
                f"responses_deleted={responses_deleted}; "
                f"uploads_deleted={uploads_deleted}"
            ),
        )

    return ResultDeletionResponse(
        exam_id=exam_id,
        results_deleted=results_deleted,
        responses_deleted=responses_deleted,
        uploads_deleted=uploads_deleted,
        message="Exam results and analysis removed successfully.",
    )

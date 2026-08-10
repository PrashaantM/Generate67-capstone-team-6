"""
Feature 5: Student roster endpoints per course offering.

UR2.8 — Instructor manages roster for an offering they own.
FR5.2 — Roster entries include student_number, first_name, last_name, email.
FR5.3 — CSV files are validated before processing.
FR5.4 — Instructors may only access rosters for their own offerings.
"""

import csv
import io
import re

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import EmailStr, TypeAdapter, ValidationError

from app.auth_utils import require_course_staff, require_instructor
from app.database import get_db
from app.services.audit_log import write_audit_log
from app.schemas.roster import (
    STUDENT_NUMBER_PATTERN,
    RosterEntryCreate,
    RosterEntryResponse,
    RosterEntryUpdate,
    RosterImportResponse,
    RosterImportRowError,
)
from app.services.course_access import record_ta_access, require_offering_access
from app.services.student_identity import anonymize_student_record
from app.services.roster_enrollment import (
    RosterEnrollmentConflictError,
    StudentEnrollmentInput,
    StudentUpdateInput,
    enroll_student,
    ensure_student_can_leave_roster,
    enrollment_conflict_http,
    import_enrollment_rows,
    update_student,
    validate_enrollment_rows,
)

router = APIRouter(prefix="/offerings", tags=["roster"])

_REQUIRED_CSV_COLUMNS = ("student_number", "first_name", "last_name", "email")
_EMAIL_VALIDATOR = TypeAdapter(EmailStr)

# Unlike question_banks.py's import cap, roster CSVs had no row limit at
# all. A class roster realistically tops out in the low hundreds, so this
# is generous headroom while still bounding one request's work.
MAX_ROSTER_ROWS = 1000

_ROSTER_SELECT = """
    SELECT
        r.offering_roster_id,
        r.offering_id,
        s.student_id,
        s.student_number,
        s.first_name,
        s.last_name,
        s.email,
        s.anonymous_id,
        r.enrolled_at
    FROM offering_roster r
    JOIN student s ON s.student_id = r.student_id
    WHERE r.offering_id = $1
    ORDER BY s.last_name, s.first_name, s.student_number
"""


async def _require_offering_owner(
    db,
    offering_id: int,
    current_user: dict,
    *,
    require_active: bool = False,
) -> dict:
    """
    Validate the instructor -> course -> offering access chain (UR2.20:
    the course owner or any co-instructor added as a course_member).

    Despite the name, this is an access check, not an ownership check —
    every roster action here is shared collaboration territory, unlike
    course-level owner-only actions.

    A single access-filtered query returns 404 for missing and inaccessible
    offerings so another instructor's data is not disclosed.

    Archived offerings remain readable for historical purposes, while roster
    mutations require both the course and offering to remain active.
    """
    row = await db.fetchrow(
        """
        SELECT
            co.offering_id,
            co.course_id,
            co.status AS offering_status,
            c.status AS course_status,
            c.created_by_user_id
        FROM course_offering co
        JOIN course c ON c.course_id = co.course_id
        WHERE co.offering_id = $1
          AND user_can_access_course(c.course_id, $2)
        """,
        offering_id,
        int(current_user["sub"]),
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Offering not found",
        )

    result = dict(row)

    if require_active:
        if result["course_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived courses cannot be modified",
            )

        if result["offering_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived course offering rosters are read-only",
            )

    return result


def _row_to_response(row) -> dict:
    return dict(row)


def _anonymize_entry(entry: dict) -> dict:
    """FR2.1: remove direct PII and keep only the canonical anonymous ID."""
    return anonymize_student_record(entry)


def _anonymize_entries(entries: list[dict]) -> list[dict]:
    try:
        return [_anonymize_entry(entry) for entry in entries]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Anonymized roster is unavailable because one or more students "
                "do not have a canonical anonymous ID."
            ),
        ) from exc


def _parse_csv_rows(
    content: bytes,
) -> tuple[list[tuple[int, dict[str, str]]], list[RosterImportRowError]]:
    try:
        text = content.decode("utf-8-sig").strip()
    except UnicodeDecodeError:
        return [], [RosterImportRowError(row=1, message="CSV file is not valid UTF-8")]

    if not text:
        return [], [RosterImportRowError(row=1, message="CSV file is empty")]

    try:
        reader = csv.DictReader(io.StringIO(text), strict=True)
        if reader.fieldnames is None:
            return [], [RosterImportRowError(row=1, message="CSV file is empty")]

        normalized_header_names = [
            name.strip().lower()
            for name in reader.fieldnames
            if name is not None
        ]
    except csv.Error as exc:
        return [], [
            RosterImportRowError(
                row=1,
                message=f"Invalid CSV structure: {exc}",
            )
        ]

    duplicate_headers = sorted(
        {
            name
            for name in normalized_header_names
            if name and normalized_header_names.count(name) > 1
        }
    )
    if duplicate_headers:
        return [], [
            RosterImportRowError(
                row=1,
                message=(
                    "Duplicate column header(s): "
                    + ", ".join(duplicate_headers)
                ),
            )
        ]

    normalized_headers = {
        name.strip().lower(): name
        for name in reader.fieldnames
        if name is not None
    }
    missing_columns = [
        column for column in _REQUIRED_CSV_COLUMNS if column not in normalized_headers
    ]
    if missing_columns:
        return [], [
            RosterImportRowError(
                row=1,
                message=f"Missing required column(s): {', '.join(missing_columns)}",
            )
        ]

    parsed_rows: list[tuple[int, dict[str, str]]] = []
    errors: list[RosterImportRowError] = []
    seen_numbers: set[str] = set()
    seen_emails: set[str] = set()

    try:
        csv_rows = list(reader)
    except csv.Error as exc:
        return [], [
            RosterImportRowError(
                row=max(reader.line_num, 1),
                message=f"Invalid CSV structure: {exc}",
            )
        ]

    if len(csv_rows) > MAX_ROSTER_ROWS:
        return [], [
            RosterImportRowError(
                row=1,
                message=(
                    f"CSV has {len(csv_rows)} rows, which exceeds the "
                    f"{MAX_ROSTER_ROWS} limit per import. Split it into "
                    "smaller files."
                ),
            )
        ]

    for row_number, raw_row in enumerate(csv_rows, start=2):
        if None in raw_row:
            errors.append(
                RosterImportRowError(
                    row=row_number,
                    message="Row contains more values than the CSV header",
                )
            )
            continue

        row = {
            column: (raw_row.get(normalized_headers[column]) or "").strip()
            for column in _REQUIRED_CSV_COLUMNS
        }

        if not any(row.values()):
            continue

        for column in _REQUIRED_CSV_COLUMNS:
            if not row[column]:
                errors.append(
                    RosterImportRowError(
                        row=row_number,
                        message=f"Missing required field: {column}",
                    )
                )

        if row["student_number"] and not re.fullmatch(
            STUDENT_NUMBER_PATTERN, row["student_number"]
        ):
            errors.append(
                RosterImportRowError(
                    row=row_number,
                    message="student_number must be an 8-digit number",
                )
            )

        try:
            _EMAIL_VALIDATOR.validate_python(row["email"])
        except ValidationError:
            errors.append(
                RosterImportRowError(
                    row=row_number,
                    message="Invalid email address",
                )
            )

        normalized_email = row["email"].lower()

        if row["student_number"] in seen_numbers:
            errors.append(
                RosterImportRowError(
                    row=row_number,
                    message="Duplicate student_number in CSV file",
                )
            )
        if normalized_email in seen_emails:
            errors.append(
                RosterImportRowError(
                    row=row_number,
                    message="Duplicate email in CSV file",
                )
            )
        seen_numbers.add(row["student_number"])
        seen_emails.add(normalized_email)
        parsed_rows.append((row_number, row))

    if not parsed_rows and not errors:
        errors.append(RosterImportRowError(row=1, message="CSV file has no student rows"))

    return parsed_rows, errors


async def _validate_enrollment(
    db,
    offering_id: int,
    rows: list[tuple[int, dict[str, str]]],
) -> list[RosterImportRowError]:
    return await validate_enrollment_rows(db, offering_id, rows)


async def _import_rows(
    db,
    offering_id: int,
    rows: list[tuple[int, dict[str, str]]],
) -> int:
    """
    Persist rows inside the transaction owned by the route.

    Preflight enrollment validation and writes must share one transaction so a
    failed row cannot leave students or roster links partially imported.
    """
    return await import_enrollment_rows(db, offering_id, rows)


@router.get("/{offering_id}/roster", response_model=list[RosterEntryResponse])
async def list_roster(
    offering_id: int,
    anonymize: bool = False,
    db=Depends(get_db),
    current_user: dict = Depends(require_course_staff),
):
    """
    FR2.1: `anonymize=true` removes direct student PII from the response and
    retains the persisted canonical `anonymous_id`. The frontend refetches
    when the privacy toggle changes so identifying fields are not retained in
    anonymized-mode application state.
    """
    if current_user.get("role") == "ta":
        await require_offering_access(
            db,
            offering_id,
            int(current_user["sub"]),
            "roster",
        )
    else:
        # Keep the established instructor/co-instructor access path. TA access
        # is the only path that needs the additional workflow permission.
        await _require_offering_owner(db, offering_id, current_user)
    rows = await db.fetch(_ROSTER_SELECT, offering_id)
    await record_ta_access(
        db,
        current_user,
        action="ta.roster.view",
        target_type="offering",
        target_id=offering_id,
    )
    entries = [_row_to_response(row) for row in rows]
    if anonymize:
        entries = _anonymize_entries(entries)
    return entries


@router.post(
    "/{offering_id}/roster",
    response_model=RosterEntryResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_roster_entry(
    offering_id: int,
    payload: RosterEntryCreate,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(
        db,
        offering_id,
        current_user,
        require_active=True,
    )

    try:
        student_id = await enroll_student(
            db,
            offering_id,
            StudentEnrollmentInput(
                student_number=payload.student_number,
                first_name=payload.first_name,
                last_name=payload.last_name,
                email=str(payload.email),
            ),
        )
    except RosterEnrollmentConflictError as exc:
        raise enrollment_conflict_http(exc) from exc

    row = await db.fetchrow(
        """
        SELECT
            r.offering_roster_id,
            r.offering_id,
            s.student_id,
            s.student_number,
            s.first_name,
            s.last_name,
            s.email,
            s.anonymous_id,
            r.enrolled_at
        FROM offering_roster r
        JOIN student s ON s.student_id = r.student_id
        WHERE r.offering_id = $1 AND r.student_id = $2
        """,
        offering_id,
        student_id,
    )
    await write_audit_log(
        db,
        action="roster.student.add",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="student",
        target_id=student_id,
        target_label=payload.student_number or str(payload.email),
        details=f"offering_id={offering_id}",
    )
    return _row_to_response(row)


@router.post(
    "/{offering_id}/roster/import",
    response_model=RosterImportResponse,
    status_code=status.HTTP_201_CREATED,
)
async def import_roster_csv(
    offering_id: int,
    file: UploadFile = File(...),
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(
        db,
        offering_id,
        current_user,
        require_active=True,
    )

    filename = (file.filename or "").lower()
    if not filename.endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=RosterImportResponse(
                added=0,
                errors=[
                    RosterImportRowError(
                        row=1,
                        message="Unsupported import format. Upload a CSV file.",
                    )
                ],
            ).model_dump(),
        )

    content = await file.read()
    rows, errors = _parse_csv_rows(content)
    if errors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=RosterImportResponse(added=0, errors=errors).model_dump(),
        )

    async with db.transaction():
        try:
            enrollment_errors = await _validate_enrollment(
                db,
                offering_id,
                rows,
            )
            if enrollment_errors:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=RosterImportResponse(
                        added=0,
                        errors=enrollment_errors,
                    ).model_dump(),
                )

            added = await _import_rows(db, offering_id, rows)
        except RosterEnrollmentConflictError as exc:
            raise enrollment_conflict_http(exc) from exc

    await write_audit_log(
        db,
        action="roster.import",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="course_offering",
        target_id=offering_id,
        details=f"added={added}",
    )

    return RosterImportResponse(added=added, errors=[])


@router.patch(
    "/{offering_id}/roster/{student_id}",
    response_model=RosterEntryResponse,
)
async def update_roster_entry(
    offering_id: int,
    student_id: int,
    payload: RosterEntryUpdate,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(db, offering_id, current_user, require_active=True)

    update_fields = payload.model_dump(exclude_unset=True)
    if not update_fields:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided to update",
        )

    try:
        await update_student(
            db,
            offering_id,
            student_id,
            int(current_user["sub"]),
            StudentUpdateInput(
                student_number=payload.student_number,
                first_name=payload.first_name,
                last_name=payload.last_name,
                email=str(payload.email) if payload.email is not None else None,
            ),
        )
    except RosterEnrollmentConflictError as exc:
        raise enrollment_conflict_http(exc) from exc

    row = await db.fetchrow(
        """
        SELECT
            r.offering_roster_id,
            r.offering_id,
            s.student_id,
            s.student_number,
            s.first_name,
            s.last_name,
            s.email,
            s.anonymous_id,
            r.enrolled_at
        FROM offering_roster r
        JOIN student s ON s.student_id = r.student_id
        WHERE r.offering_id = $1 AND r.student_id = $2
        """,
        offering_id,
        student_id,
    )
    await write_audit_log(
        db,
        action="roster.student.update",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="student",
        target_id=student_id,
        target_label=row["student_number"] or row["email"],
        details=f"offering_id={offering_id}",
    )
    return _row_to_response(row)


@router.delete("/{offering_id}/roster/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_roster_entry(
    offering_id: int,
    student_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(db, offering_id, current_user, require_active=True)
    await ensure_student_can_leave_roster(db, offering_id, student_id)

    deleted = await db.fetchrow(
        """
        DELETE FROM offering_roster
        WHERE offering_id = $1 AND student_id = $2
        RETURNING offering_roster_id
        """,
        offering_id,
        student_id,
    )
    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not found on this roster",
        )

    await write_audit_log(
        db,
        action="roster.student.remove",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="student",
        target_id=student_id,
        details=f"offering_id={offering_id}",
    )

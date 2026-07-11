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

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.roster import (
    STUDENT_NUMBER_PATTERN,
    RosterEntryCreate,
    RosterEntryResponse,
    RosterImportResponse,
    RosterImportRowError,
)

router = APIRouter(prefix="/offerings", tags=["roster"])

_REQUIRED_CSV_COLUMNS = ("student_number", "first_name", "last_name", "email")
_EMAIL_VALIDATOR = TypeAdapter(EmailStr)

_ROSTER_SELECT = """
    SELECT
        r.offering_roster_id,
        r.offering_id,
        s.student_id,
        s.student_number,
        s.first_name,
        s.last_name,
        s.email,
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
    Validate the complete instructor -> course -> offering chain.

    A single ownership-filtered query returns 404 for missing and non-owned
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
          AND c.created_by_user_id = $2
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
            if normalized_header_names.count(name) > 1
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
    errors: list[RosterImportRowError] = []

    for csv_row_number, row in rows:
        existing_email = await db.fetchrow(
            'SELECT student_number FROM student WHERE lower(email) = lower($1)',
            row["email"],
        )
        if existing_email and existing_email["student_number"] != row["student_number"]:
            errors.append(
                RosterImportRowError(
                    row=csv_row_number,
                    message="Email already in use by a different student",
                )
            )

        existing = await db.fetchrow(
            'SELECT student_id, email FROM student WHERE student_number = $1',
            row["student_number"],
        )
        if existing is None:
            continue

        if existing["email"].lower() != row["email"].lower():
            errors.append(
                RosterImportRowError(
                    row=csv_row_number,
                    message="student_number already exists with a different email",
                )
            )
            continue

        already_enrolled = await db.fetchrow(
            """
            SELECT offering_roster_id FROM offering_roster
            WHERE offering_id = $1 AND student_id = $2
            """,
            offering_id,
            existing["student_id"],
        )
        if already_enrolled:
            errors.append(
                RosterImportRowError(
                    row=csv_row_number,
                    message="Student is already on this roster",
                )
            )

    return errors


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
    added = 0

    for _, row in rows:
        existing = await db.fetchrow(
            'SELECT student_id FROM student WHERE student_number = $1',
            row["student_number"],
        )

        if existing:
            student_id = existing["student_id"]
        else:
            created = await db.fetchrow(
                """
                INSERT INTO student (student_number, first_name, last_name, email)
                VALUES ($1, $2, $3, $4)
                RETURNING student_id
                """,
                row["student_number"],
                row["first_name"],
                row["last_name"],
                row["email"],
            )
            student_id = created["student_id"]

        await db.execute(
            """
            INSERT INTO offering_roster (offering_id, student_id)
            VALUES ($1, $2)
            """,
            offering_id,
            student_id,
        )
        added += 1

    return added


@router.get("/{offering_id}/roster", response_model=list[RosterEntryResponse])
async def list_roster(
    offering_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(db, offering_id, current_user)
    rows = await db.fetch(_ROSTER_SELECT, offering_id)
    return [_row_to_response(row) for row in rows]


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

    existing_email = await db.fetchrow(
        'SELECT student_number FROM student WHERE lower(email) = lower($1)',
        str(payload.email),
    )
    if existing_email and existing_email["student_number"] != payload.student_number:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already in use by a different student",
        )

    existing = await db.fetchrow(
        'SELECT student_id, email FROM student WHERE student_number = $1',
        payload.student_number,
    )

    if existing:
        if existing["email"].lower() != str(payload.email).lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="student_number already exists with a different email",
            )
        student_id = existing["student_id"]
    else:
        created = await db.fetchrow(
            """
            INSERT INTO student (student_number, first_name, last_name, email)
            VALUES ($1, $2, $3, $4)
            RETURNING student_id
            """,
            payload.student_number,
            payload.first_name,
            payload.last_name,
            str(payload.email),
        )
        student_id = created["student_id"]

    already_enrolled = await db.fetchrow(
        """
        SELECT offering_roster_id FROM offering_roster
        WHERE offering_id = $1 AND student_id = $2
        """,
        offering_id,
        student_id,
    )
    if already_enrolled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student is already on this roster",
        )

    await db.execute(
        """
        INSERT INTO offering_roster (offering_id, student_id)
        VALUES ($1, $2)
        """,
        offering_id,
        student_id,
    )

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
            r.enrolled_at
        FROM offering_roster r
        JOIN student s ON s.student_id = r.student_id
        WHERE r.offering_id = $1 AND r.student_id = $2
        """,
        offering_id,
        student_id,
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

    return RosterImportResponse(added=added, errors=[])


@router.delete("/{offering_id}/roster/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_roster_entry(
    offering_id: int,
    student_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(db, offering_id, current_user, require_active=True)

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

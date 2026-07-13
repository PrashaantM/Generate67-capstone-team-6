"""
Feature 5: Shared roster enrollment helpers.

Used by manual add and CSV import so validation and upsert rules stay in one place.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, status

from app.schemas.roster import RosterImportRowError


@dataclass(frozen=True)
class StudentEnrollmentInput:
    student_number: str
    first_name: str
    last_name: str
    email: str


class RosterEnrollmentConflictError(Exception):
    """Raised when a single-student add violates roster rules."""

    def __init__(self, detail: str):
        self.detail = detail
        super().__init__(detail)


async def validate_enrollment_rows(
    db: Any,
    offering_id: int,
    rows: list[tuple[int, StudentEnrollmentInput | dict[str, str]]],
) -> list[RosterImportRowError]:
    errors: list[RosterImportRowError] = []

    for csv_row_number, raw in rows:
        row = (
            raw
            if isinstance(raw, dict)
            else {
                "student_number": raw.student_number,
                "first_name": raw.first_name,
                "last_name": raw.last_name,
                "email": raw.email,
            }
        )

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


async def resolve_or_create_student_id(db: Any, payload: StudentEnrollmentInput) -> int:
    existing_email = await db.fetchrow(
        'SELECT student_number FROM student WHERE lower(email) = lower($1)',
        payload.email,
    )
    if existing_email and existing_email["student_number"] != payload.student_number:
        raise RosterEnrollmentConflictError(
            "Email already in use by a different student",
        )

    existing = await db.fetchrow(
        'SELECT student_id, email FROM student WHERE student_number = $1',
        payload.student_number,
    )

    if existing:
        if existing["email"].lower() != payload.email.lower():
            raise RosterEnrollmentConflictError(
                "student_number already exists with a different email",
            )
        return existing["student_id"]

    created = await db.fetchrow(
        """
        INSERT INTO student (student_number, first_name, last_name, email)
        VALUES ($1, $2, $3, $4)
        RETURNING student_id
        """,
        payload.student_number,
        payload.first_name,
        payload.last_name,
        payload.email,
    )
    return created["student_id"]


async def enroll_student(db: Any, offering_id: int, payload: StudentEnrollmentInput) -> int:
    student_id = await resolve_or_create_student_id(db, payload)

    already_enrolled = await db.fetchrow(
        """
        SELECT offering_roster_id FROM offering_roster
        WHERE offering_id = $1 AND student_id = $2
        """,
        offering_id,
        student_id,
    )
    if already_enrolled:
        raise RosterEnrollmentConflictError("Student is already on this roster")

    await db.execute(
        """
        INSERT INTO offering_roster (offering_id, student_id)
        VALUES ($1, $2)
        """,
        offering_id,
        student_id,
    )
    return student_id


async def import_enrollment_rows(
    db: Any,
    offering_id: int,
    rows: list[tuple[int, dict[str, str]]],
) -> int:
    """
    Persist validated CSV rows using the shared enroll path.

    The caller owns the surrounding transaction so validation and writes
    stay atomic. This helper does not open its own transaction.
    """
    added = 0

    for _, row in rows:
        await enroll_student(
            db,
            offering_id,
            StudentEnrollmentInput(
                student_number=row["student_number"],
                first_name=row["first_name"],
                last_name=row["last_name"],
                email=row["email"],
            ),
        )
        added += 1

    return added


def enrollment_conflict_http(exc: RosterEnrollmentConflictError) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=exc.detail,
    )

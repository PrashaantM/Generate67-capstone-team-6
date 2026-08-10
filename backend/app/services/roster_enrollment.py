"""
Feature 5: Shared roster enrollment helpers.

Used by manual add and CSV import so validation and upsert rules stay in one place.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, status

from app.schemas.roster import RosterImportRowError
from app.services.student_identity import generate_anonymous_id, generate_anonymous_ids


@dataclass(frozen=True)
class StudentEnrollmentInput:
    student_number: str
    first_name: str
    last_name: str
    email: str


class RosterEnrollmentConflictError(Exception):
    """Raised when a roster enrollment mutation violates identity rules."""

    def __init__(self, detail: str):
        self.detail = detail
        super().__init__(detail)


_SCRUBBED_ROSTER_ENROLLMENT_CONFLICT = (
    "This roster contains a student whose PII has been scrubbed. "
    "New identifying enrollment data is blocked to prevent duplicate "
    "or re-identified student identities."
)


async def _ensure_offering_accepts_identifying_enrollment(
    db: Any,
    offering_id: int,
) -> None:
    # Retention intentionally removes student_number/email. Once a retained
    # roster identity is scrubbed, later identifying input cannot be safely
    # distinguished from a re-identification attempt without retaining PII.
    scrubbed = await db.fetchrow(
        """
        SELECT s.student_id
        FROM student s
        JOIN offering_roster r ON r.student_id = s.student_id
        WHERE r.offering_id = $1
          AND s.pii_scrubbed_at IS NOT NULL
        ORDER BY s.student_id
        LIMIT 1
        """,
        offering_id,
    )
    if scrubbed is not None:
        raise RosterEnrollmentConflictError(
            _SCRUBBED_ROSTER_ENROLLMENT_CONFLICT,
        )


async def validate_enrollment_rows(
    db: Any,
    offering_id: int,
    rows: list[tuple[int, StudentEnrollmentInput | dict[str, str]]],
) -> list[RosterImportRowError]:
    errors: list[RosterImportRowError] = []

    normalized_rows: list[tuple[int, dict[str, str]]] = [
        (
            csv_row_number,
            raw
            if isinstance(raw, dict)
            else {
                "student_number": raw.student_number,
                "first_name": raw.first_name,
                "last_name": raw.last_name,
                "email": raw.email,
            },
        )
        for csv_row_number, raw in rows
    ]

    if not normalized_rows:
        return errors

    # Two batched lookups replace what used to be 3 round trips per CSV
    # row (email check, student_number check, already-enrolled check):
    # pre-fetch every student that could possibly conflict with this CSV
    # (by email or by student_number) in one query, then check
    # already-enrolled status for exactly those candidates in a second
    # query, and do the rest of the per-row logic in Python.
    student_numbers = [row["student_number"] for _, row in normalized_rows]
    emails_lower = [row["email"].lower() for _, row in normalized_rows]

    existing_students = await db.fetch(
        """
        SELECT student_id, student_number, email
        FROM student
        WHERE lower(email) = ANY($1::text[]) OR student_number = ANY($2::text[])
        """,
        emails_lower,
        student_numbers,
    )
    existing_by_email = {s["email"].lower(): s for s in existing_students}
    existing_by_number = {s["student_number"]: s for s in existing_students}

    already_enrolled_ids: set[int] = set()
    candidate_student_ids = [s["student_id"] for s in existing_students]
    if candidate_student_ids:
        enrolled_rows = await db.fetch(
            """
            SELECT student_id FROM offering_roster
            WHERE offering_id = $1 AND student_id = ANY($2::int[])
            """,
            offering_id,
            candidate_student_ids,
        )
        already_enrolled_ids = {row["student_id"] for row in enrolled_rows}

    for csv_row_number, row in normalized_rows:
        email_match = existing_by_email.get(row["email"].lower())
        if email_match and email_match["student_number"] != row["student_number"]:
            errors.append(
                RosterImportRowError(
                    row=csv_row_number,
                    message="Email already in use by a different student",
                )
            )

        existing = existing_by_number.get(row["student_number"])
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

        if existing["student_id"] in already_enrolled_ids:
            errors.append(
                RosterImportRowError(
                    row=csv_row_number,
                    message="Student is already on this roster",
                )
            )

    return errors


async def resolve_or_create_student_id(db: Any, payload: StudentEnrollmentInput) -> int:
    existing_email = await db.fetchrow(
        """
        SELECT student_number, pii_scrubbed_at
        FROM student
        WHERE lower(email) = lower($1)
        FOR UPDATE
        """,
        payload.email,
    )
    if existing_email and existing_email["pii_scrubbed_at"] is not None:
        raise RosterEnrollmentConflictError(
            "Student PII has been scrubbed and cannot be re-identified",
        )
    if existing_email and existing_email["student_number"] != payload.student_number:
        raise RosterEnrollmentConflictError(
            "Email already in use by a different student",
        )

    existing = await db.fetchrow(
        """
        SELECT student_id, email, pii_scrubbed_at
        FROM student
        WHERE student_number = $1
        FOR UPDATE
        """,
        payload.student_number,
    )

    if existing:
        if existing["pii_scrubbed_at"] is not None:
            raise RosterEnrollmentConflictError(
                "Student PII has been scrubbed and cannot be re-identified",
            )
        if (existing["email"] or "").lower() != payload.email.lower():
            raise RosterEnrollmentConflictError(
                "student_number already exists with a different email",
            )
        return existing["student_id"]

    anonymous_id = generate_anonymous_id()
    created = await db.fetchrow(
        """
        INSERT INTO student (
            student_number,
            first_name,
            last_name,
            email,
            anonymous_id
        )
        VALUES ($1, $2, $3, $4, $5)
        RETURNING student_id
        """,
        payload.student_number,
        payload.first_name,
        payload.last_name,
        payload.email,
        anonymous_id,
    )
    return created["student_id"]


async def enroll_student(db: Any, offering_id: int, payload: StudentEnrollmentInput) -> int:
    # Lock the offering before the student so manual enrollment and offering-
    # level retention use the same lock order. This avoids the old-offering
    # retention path racing a concurrent roster attachment.
    async with db.transaction():
        offering = await db.fetchrow(
            "SELECT offering_id FROM course_offering WHERE offering_id = $1 FOR UPDATE",
            offering_id,
        )
        if offering is None:
            raise RosterEnrollmentConflictError("Offering not found")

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


_INSERT_NEW_ROSTER_STUDENTS_SQL = """
    INSERT INTO student (
        student_number,
        first_name,
        last_name,
        email,
        anonymous_id
    )
    SELECT student_number, first_name, last_name, email, anonymous_id
    FROM UNNEST(
        $1::text[],
        $2::text[],
        $3::text[],
        $4::text[],
        $5::text[]
    ) AS t(student_number, first_name, last_name, email, anonymous_id)
    RETURNING student_id, student_number
"""

_INSERT_OFFERING_ROSTER_ROWS_SQL = """
    INSERT INTO offering_roster (offering_id, student_id)
    SELECT $1, student_id
    FROM UNNEST($2::int[]) AS t(student_id)
"""


async def import_enrollment_rows(
    db: Any,
    offering_id: int,
    rows: list[tuple[int, dict[str, str]]],
) -> int:
    """
    Persist validated CSV rows in a handful of batch statements instead of
    calling enroll_student/resolve_or_create_student_id (2-3 round trips
    each) once per row. Safe to batch because the caller already ran
    validate_enrollment_rows in the same transaction, which rules out
    email/student_number conflicts and already-enrolled duplicates — every
    row here is either a genuinely new student or an unambiguous match on
    student_number.

    The caller owns the surrounding transaction so validation and writes
    stay atomic. This helper does not open its own transaction.
    """
    if not rows:
        return 0

    student_numbers = [row["student_number"] for _, row in rows]

    # The route owns the transaction. Lock the offering first, matching the
    # offering-retention lock order, then lock matching students deterministically.
    offering = await db.fetchrow(
        "SELECT offering_id FROM course_offering WHERE offering_id = $1 FOR UPDATE",
        offering_id,
    )
    if offering is None:
        raise RosterEnrollmentConflictError("Offering not found")

    # Authoritative post-lock recheck immediately before any identity insert.
    await _ensure_offering_accepts_identifying_enrollment(
        db,
        offering_id,
    )

    existing_students = await db.fetch(
        "SELECT student_id, student_number FROM student WHERE student_number = ANY($1::text[]) ORDER BY student_id FOR UPDATE",
        student_numbers,
    )
    student_id_by_number = {
        s["student_number"]: s["student_id"] for s in existing_students
    }

    new_rows = [
        (row_number, row)
        for row_number, row in rows
        if row["student_number"] not in student_id_by_number
    ]

    if new_rows:
        anonymous_ids = generate_anonymous_ids(len(new_rows))
        created = await db.fetch(
            _INSERT_NEW_ROSTER_STUDENTS_SQL,
            [row["student_number"] for _, row in new_rows],
            [row["first_name"] for _, row in new_rows],
            [row["last_name"] for _, row in new_rows],
            [row["email"] for _, row in new_rows],
            anonymous_ids,
        )
        # Matched back by student_number rather than by position: Postgres
        # does not guarantee INSERT ... SELECT ... FROM UNNEST ... RETURNING
        # preserves source-array order. student_number is safe to key on
        # here because `student.student_number` is UNIQUE and every row in
        # new_rows was already filtered to "not an existing student_number"
        # above, so a duplicate within new_rows itself would fail this
        # INSERT outright rather than silently collide.
        student_id_by_new_number = {
            created_row["student_number"]: created_row["student_id"]
            for created_row in created
        }

        for _, row in new_rows:
            student_id_by_number[row["student_number"]] = student_id_by_new_number[
                row["student_number"]
            ]

    await db.execute(
        _INSERT_OFFERING_ROSTER_ROWS_SQL,
        offering_id,
        [student_id_by_number[row["student_number"]] for _, row in rows],
    )

    return len(rows)


@dataclass(frozen=True)
class StudentUpdateInput:
    student_number: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    email: str | None = None


async def _update_student_in_transaction(
    db: Any,
    offering_id: int,
    student_id: int,
    instructor_id: int,
    payload: StudentUpdateInput,
) -> dict:
    """
    Update a student's profile fields, enforcing the same uniqueness rules as
    enrollment. The `student` table is shared across offerings, so edits here
    would otherwise be visible on every roster the student appears on. To
    keep an instructor from silently overwriting how a student's identity
    shows up on a roster they cannot access, the edit is blocked whenever the
    student is enrolled in any offering whose course this instructor (or
    their course_member collaborators, UR2.20) cannot access.
    """
    enrolled = await db.fetchrow(
        """
        SELECT offering_roster_id FROM offering_roster
        WHERE offering_id = $1 AND student_id = $2
        """,
        offering_id,
        student_id,
    )
    if enrolled is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not found on this roster",
        )

    inaccessible_enrollment = await db.fetchrow(
        """
        SELECT 1
        FROM offering_roster r
        JOIN course_offering co ON co.offering_id = r.offering_id
        JOIN course c ON c.course_id = co.course_id
        WHERE r.student_id = $1
          AND NOT user_can_access_course(c.course_id, $2)
        LIMIT 1
        """,
        student_id,
        instructor_id,
    )
    if inaccessible_enrollment is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "This student is enrolled in an offering you cannot access, "
                "so shared profile fields cannot be edited here"
            ),
        )

    current = await db.fetchrow(
        """
        SELECT
            student_number,
            first_name,
            last_name,
            email,
            pii_scrubbed_at
        FROM student
        WHERE student_id = $1
        FOR UPDATE
        """,
        student_id,
    )
    if current is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not found",
        )
    if current["pii_scrubbed_at"] is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student PII has been scrubbed and cannot be re-identified",
        )

    new_student_number = (
        payload.student_number
        if payload.student_number is not None
        else current["student_number"]
    )
    new_first_name = (
        payload.first_name
        if payload.first_name is not None
        else current["first_name"]
    )
    new_last_name = (
        payload.last_name
        if payload.last_name is not None
        else current["last_name"]
    )
    new_email = (
        payload.email
        if payload.email is not None
        else current["email"]
    )

    if new_student_number != current["student_number"]:
        conflict = await db.fetchrow(
            "SELECT student_id FROM student WHERE student_number = $1 AND student_id != $2",
            new_student_number,
            student_id,
        )
        if conflict:
            raise RosterEnrollmentConflictError(
                "student_number already in use by a different student"
            )

    if (new_email or "").lower() != (current["email"] or "").lower():
        conflict = await db.fetchrow(
            "SELECT student_id FROM student WHERE lower(email) = lower($1) AND student_id != $2",
            new_email,
            student_id,
        )
        if conflict:
            raise RosterEnrollmentConflictError(
                "Email already in use by a different student"
            )

    await db.execute(
        """
        UPDATE student
        SET student_number = $1, first_name = $2, last_name = $3, email = $4
        WHERE student_id = $5
        """,
        new_student_number,
        new_first_name,
        new_last_name,
        new_email,
        student_id,
    )


async def update_student(
    db: Any,
    offering_id: int,
    student_id: int,
    instructor_id: int,
    payload: StudentUpdateInput,
) -> dict:
    # Hold the student row lock through the full identity update so a retention
    # scrub and an instructor edit cannot race past each other.
    async with db.transaction():
        return await _update_student_in_transaction(
            db,
            offering_id,
            student_id,
            instructor_id,
            payload,
        )


def enrollment_conflict_http(exc: RosterEnrollmentConflictError) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=exc.detail,
    )


async def ensure_student_can_leave_roster(
    db: Any,
    offering_id: int,
    student_id: int,
) -> None:
    """Block roster removal when the student is tied to variants or results."""
    assigned = await db.fetchrow(
        """
        SELECT 1
        FROM student_variant_assignment sva
        JOIN exam e ON e.exam_id = sva.exam_id
        WHERE e.offering_id = $1
          AND sva.student_id = $2
        LIMIT 1
        """,
        offering_id,
        student_id,
    )
    if assigned is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Cannot remove this student because they have variant assignments "
                "for an exam in this offering"
            ),
        )

    has_results = await db.fetchrow(
        """
        SELECT 1
        FROM student_exam_result ser
        JOIN result_upload ru ON ru.upload_id = ser.upload_id
        JOIN exam e ON e.exam_id = ru.exam_id
        WHERE e.offering_id = $1
          AND ser.student_id = $2
        LIMIT 1
        """,
        offering_id,
        student_id,
    )
    if has_results is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Cannot remove this student because uploaded results exist "
                "for an exam in this offering"
            ),
        )


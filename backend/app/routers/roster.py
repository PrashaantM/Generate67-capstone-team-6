"""
Feature 5: Student roster endpoints per course offering.

UR2.8 — Instructor manages roster for an offering they own.
FR5.2 — Roster entries include student_number, first_name, last_name, email.
FR5.4 — Instructors may only access rosters for their own offerings.
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.roster import RosterEntryCreate, RosterEntryResponse

router = APIRouter(prefix="/offerings", tags=["roster"])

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


async def _require_offering_owner(db, offering_id: int, current_user: dict) -> None:
    row = await db.fetchrow(
        """
        SELECT c.created_by_user_id
        FROM course_offering co
        JOIN course c ON c.course_id = co.course_id
        WHERE co.offering_id = $1
        """,
        offering_id,
    )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Offering not found",
        )

    if int(current_user["sub"]) != row["created_by_user_id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to manage this roster",
        )


def _row_to_response(row) -> dict:
    return dict(row)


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
    await _require_offering_owner(db, offering_id, current_user)

    existing = await db.fetchrow(
        'SELECT student_id FROM student WHERE student_number = $1',
        payload.student_number,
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


@router.delete("/{offering_id}/roster/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_roster_entry(
    offering_id: int,
    student_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(db, offering_id, current_user)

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

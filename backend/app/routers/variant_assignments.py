"""
Feature 5 / Feature 13: Student variant assignment endpoints.

UR2.13 — Track which student receives which variant.
UR2.16 — Track which students receive which version for scoring alignment.
FR13.5 — Support assigning variants for students where roster data exists.
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.variant_assignments import (
    VariantAssignmentResponse,
    VariantAssignmentUpsert,
)
from app.services.audit_log import write_audit_log
from app.services.exam_history_lock import lock_exam_history
from app.services.variant_labels import attach_sequential_version_numbers

router = APIRouter(prefix="/exams", tags=["variant-assignments"])

_EXAM_OWNER_SELECT = """
    SELECT
        e.exam_id,
        e.offering_id,
        e.created_by_user_id,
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
"""

_ASSIGNMENT_SELECT = """
    SELECT
        sva.assignment_id,
        sva.exam_id,
        sva.student_id,
        s.student_number,
        s.first_name,
        s.last_name,
        sva.variant_id,
        ev.variant_label,
        sva.assigned_at
    FROM student_variant_assignment sva
    JOIN student s ON s.student_id = sva.student_id
    JOIN exam_variant ev ON ev.variant_id = sva.variant_id
"""


async def _require_owned_exam(
    db,
    exam_id: int,
    current_user: dict,
    *,
    require_mutable: bool = False,
) -> dict:
    row = await db.fetchrow(
        _EXAM_OWNER_SELECT,
        exam_id,
        int(current_user["sub"]),
    )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam not found",
        )

    exam = dict(row)

    if require_mutable:
        if exam["course_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Variant assignments cannot be modified under an archived course",
            )

        if exam["offering_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Variant assignments cannot be modified under an archived course offering",
            )

        if exam["exam_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived exam variant assignments are read-only",
            )

    return exam


async def _require_roster_student(db, offering_id: int, student_id: int) -> None:
    row = await db.fetchrow(
        """
        SELECT offering_roster_id
        FROM offering_roster
        WHERE offering_id = $1
          AND student_id = $2
        """,
        offering_id,
        student_id,
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not found on offering roster",
        )


async def _require_exam_variant(db, exam_id: int, variant_id: int) -> None:
    row = await db.fetchrow(
        """
        SELECT variant_id
        FROM exam_variant
        WHERE variant_id = $1
          AND exam_id = $2
        """,
        variant_id,
        exam_id,
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Variant not found for this exam",
        )


async def _ensure_assignment_has_no_result(
    db,
    exam_id: int,
    student_id: int,
) -> None:
    row = await db.fetchrow(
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

    if row is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Variant assignment cannot be changed after results are uploaded",
        )


async def _fetch_assignment(db, assignment_id: int) -> dict:
    row = await db.fetchrow(
        f"{_ASSIGNMENT_SELECT} WHERE sva.assignment_id = $1",
        assignment_id,
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Assignment could not be loaded",
        )
    return dict(row)


async def _enrich_assignments_with_version_numbers(db, exam_id: int, rows) -> list[dict]:
    variant_rows = await db.fetch(
        """
        SELECT variant_id, variant_label, generated_at, generation_id
        FROM exam_variant
        WHERE exam_id = $1
        """,
        exam_id,
    )
    version_by_id = {
        row["variant_id"]: row["version_number"]
        for row in attach_sequential_version_numbers(variant_rows)
    }

    enriched: list[dict] = []
    for row in rows:
        payload = dict(row)
        payload["version_number"] = version_by_id.get(payload["variant_id"])
        enriched.append(payload)
    return enriched


@router.get(
    "/{exam_id}/variant-assignments",
    response_model=list[VariantAssignmentResponse],
)
async def list_variant_assignments(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List variant assignments for an owned exam."""
    await _require_owned_exam(db, exam_id, current_user)

    rows = await db.fetch(
        f"{_ASSIGNMENT_SELECT} WHERE sva.exam_id = $1 "
        "ORDER BY s.last_name, s.first_name, s.student_number",
        exam_id,
    )
    return await _enrich_assignments_with_version_numbers(db, exam_id, rows)


@router.put(
    "/{exam_id}/variant-assignments/{student_id}",
    response_model=VariantAssignmentResponse,
)
async def upsert_variant_assignment(
    exam_id: int,
    student_id: int,
    payload: VariantAssignmentUpsert,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Assign or update which variant a roster student receives."""
    async with db.transaction():
        exam = await _require_owned_exam(
            db,
            exam_id,
            current_user,
            require_mutable=True,
        )
        await lock_exam_history(db, exam_id)
        await _require_roster_student(db, exam["offering_id"], student_id)
        await _require_exam_variant(db, exam_id, payload.variant_id)
        await _ensure_assignment_has_no_result(db, exam_id, student_id)

        row = await db.fetchrow(
            """
            INSERT INTO student_variant_assignment (exam_id, student_id, variant_id)
            VALUES ($1, $2, $3)
            ON CONFLICT (exam_id, student_id) DO UPDATE SET
                variant_id = EXCLUDED.variant_id,
                assigned_at = CURRENT_TIMESTAMP
            RETURNING assignment_id
            """,
            exam_id,
            student_id,
            payload.variant_id,
        )

        assignment = (
            await _enrich_assignments_with_version_numbers(
                db,
                exam_id,
                [await _fetch_assignment(db, row["assignment_id"])],
            )
        )[0]

    await write_audit_log(
        db,
        action="exam.variant_assignment.upsert",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="student",
        target_id=student_id,
        details=f"exam_id={exam_id}; variant_id={payload.variant_id}",
    )
    return assignment


@router.delete(
    "/{exam_id}/variant-assignments/{student_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_variant_assignment(
    exam_id: int,
    student_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Remove a student's variant assignment for an exam."""
    await _require_owned_exam(
        db,
        exam_id,
        current_user,
        require_mutable=True,
    )
    await _ensure_assignment_has_no_result(db, exam_id, student_id)

    result = await db.execute(
        """
        DELETE FROM student_variant_assignment
        WHERE exam_id = $1
          AND student_id = $2
        """,
        exam_id,
        student_id,
    )

    if result == "DELETE 0":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignment not found",
        )

    await write_audit_log(
        db,
        action="exam.variant_assignment.delete",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="student",
        target_id=student_id,
        details=f"exam_id={exam_id}",
    )

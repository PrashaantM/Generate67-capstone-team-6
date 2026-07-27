"""
Question-bank-to-course-offering assignment endpoints.

Mirrors the offering_roster pattern: banks are scoped at the course level
(question_bank.course_id) but must be explicitly assigned to a course
offering before the exam builder can draw from them.
"""

from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.roster import _require_offering_owner
from app.schemas.offering_banks import OfferingBankAssign, OfferingBankResponse
from app.services.audit_log import write_audit_log

router = APIRouter(prefix="/offerings", tags=["offering-banks"])


_OFFERING_BANKS_SELECT = """
    SELECT
        oqb.offering_question_bank_id,
        oqb.offering_id,
        qb.bank_id,
        qb.bank_name,
        qb.description,
        qb.status,
        qb.difficulty,
        qb.topics,
        qb.learning_outcomes,
        oqb.assigned_at,
        COUNT(qbq.question_bank_question_id) FILTER (
            WHERE q.status != 'archived'
        ) AS question_count
    FROM offering_question_bank oqb
    JOIN question_bank qb ON qb.bank_id = oqb.bank_id
    LEFT JOIN question_bank_question qbq ON qbq.bank_id = qb.bank_id
    LEFT JOIN question q ON q.question_id = qbq.question_id
    WHERE oqb.offering_id = $1
      AND ($2::text IS NULL OR qb.status = $2::text)
    GROUP BY oqb.offering_question_bank_id, oqb.offering_id, qb.bank_id, qb.bank_name,
             qb.description, qb.status, qb.difficulty, qb.topics, qb.learning_outcomes,
             oqb.assigned_at
    ORDER BY qb.bank_name
"""

_OFFERING_BANK_BY_ID_SELECT = """
    SELECT
        oqb.offering_question_bank_id,
        oqb.offering_id,
        qb.bank_id,
        qb.bank_name,
        qb.description,
        qb.status,
        qb.difficulty,
        qb.topics,
        qb.learning_outcomes,
        oqb.assigned_at,
        COUNT(qbq.question_bank_question_id) FILTER (
            WHERE q.status != 'archived'
        ) AS question_count
    FROM offering_question_bank oqb
    JOIN question_bank qb ON qb.bank_id = oqb.bank_id
    LEFT JOIN question_bank_question qbq ON qbq.bank_id = qb.bank_id
    LEFT JOIN question q ON q.question_id = qbq.question_id
    WHERE oqb.offering_id = $1
      AND oqb.bank_id = $2
    GROUP BY oqb.offering_question_bank_id, oqb.offering_id, qb.bank_id, qb.bank_name,
             qb.description, qb.status, qb.difficulty, qb.topics, qb.learning_outcomes,
             oqb.assigned_at
"""


@router.get("/{offering_id}/banks", response_model=list[OfferingBankResponse])
async def list_offering_banks(
    offering_id: int,
    status: Optional[Literal["active", "archived"]] = None,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(db, offering_id, current_user)
    rows = await db.fetch(_OFFERING_BANKS_SELECT, offering_id, status)
    return [dict(row) for row in rows]


@router.post(
    "/{offering_id}/banks",
    response_model=OfferingBankResponse,
    status_code=status.HTTP_201_CREATED,
)
async def assign_offering_bank(
    offering_id: int,
    payload: OfferingBankAssign,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    user_id = int(current_user["sub"])
    offering = await _require_offering_owner(
        db,
        offering_id,
        current_user,
        require_active=True,
    )

    bank = await db.fetchrow(
        """
        SELECT bank_id, course_id, status
        FROM question_bank qb
        WHERE qb.bank_id = $1
          AND user_can_access_course(qb.course_id, $2)
        """,
        payload.bank_id,
        user_id,
    )

    if not bank:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question bank not found",
        )

    if bank["course_id"] != offering["course_id"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Question bank does not belong to this course",
        )

    if bank["status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived question banks cannot be assigned",
        )

    existing = await db.fetchrow(
        """
        SELECT offering_question_bank_id
        FROM offering_question_bank
        WHERE offering_id = $1 AND bank_id = $2
        """,
        offering_id,
        payload.bank_id,
    )

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Question bank is already assigned to this offering",
        )

    await db.execute(
        """
        INSERT INTO offering_question_bank (offering_id, bank_id)
        VALUES ($1, $2)
        """,
        offering_id,
        payload.bank_id,
    )

    row = await db.fetchrow(_OFFERING_BANK_BY_ID_SELECT, offering_id, payload.bank_id)
    await write_audit_log(
        db,
        action="offering_bank.assign",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=payload.bank_id,
        details=f"offering_id={offering_id}",
    )
    return dict(row)


@router.delete(
    "/{offering_id}/banks/{bank_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_offering_bank(
    offering_id: int,
    bank_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    await _require_offering_owner(db, offering_id, current_user, require_active=True)
    user_id = int(current_user["sub"])

    deleted = await db.fetchrow(
        """
        DELETE FROM offering_question_bank
        WHERE offering_id = $1 AND bank_id = $2
        RETURNING offering_question_bank_id
        """,
        offering_id,
        bank_id,
    )
    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question bank is not assigned to this offering",
        )

    await write_audit_log(
        db,
        action="offering_bank.remove",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=bank_id,
        details=f"offering_id={offering_id}",
    )

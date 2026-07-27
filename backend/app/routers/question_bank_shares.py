"""
Question bank sharing — UR2.27 / FR3.6-3.8.

Endpoints
---------
GET    /banks/shared-with-me      (discovery: banks shared with the caller)
GET    /banks/{bank_id}/shares    (bank creator only)
POST   /banks/{bank_id}/shares    (bank creator only)
PATCH  /banks/{bank_id}/shares/{user_id}  (bank creator only)
DELETE /banks/{bank_id}/shares/{user_id}  (bank creator only)

Kept in a separate router (mirroring question_bank_export.py) rather than
folded into question_banks.py, which is already close to the project's
line-count lint threshold. Must be included in main.py BEFORE
question_banks.router: the static "/shared-with-me" path would otherwise be
shadowed by question_banks.py's "GET /{course_id}" route, since FastAPI
matches routes across all included routers in inclusion order.
"""

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.question_banks import (
    QuestionBankShareAdd,
    QuestionBankShareResponse,
    QuestionBankShareUpdate,
    SharedQuestionBankResponse,
)
from app.services.audit_log import write_audit_log
from app.services.bank_access import require_bank_creator, share_access_from_permission

router = APIRouter(prefix="/banks", tags=["questions"])

_SHARE_UNIQUE_CONSTRAINT = "question_bank_share_bank_id_user_id_key"


@router.get("/shared-with-me", response_model=list[SharedQuestionBankResponse])
async def list_shared_with_me(
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Lists every bank shared with the caller, along with their permission level."""
    user_id = int(current_user["sub"])

    rows = await db.fetch(
        """
        SELECT qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
               qb.status, qb.difficulty, qb.topics, qb.learning_outcomes,
               COUNT(qbq.question_bank_question_id) FILTER (
                   WHERE q.status != 'archived'
               ) AS question_count,
               qbs.permission
        FROM question_bank_share qbs
            INNER JOIN question_bank qb ON qb.bank_id = qbs.bank_id
            LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
            LEFT JOIN question q ON q.question_id = qbq.question_id
        WHERE qbs.user_id = $1
        GROUP BY qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
                 qb.status, qb.difficulty, qb.topics, qb.learning_outcomes, qbs.permission
        ORDER BY qb.bank_name
        """,
        user_id,
    )

    results = []
    for row in rows:
        bank = dict(row)
        bank.update(share_access_from_permission(bank.get("permission")))
        results.append(bank)
    return results


@router.get("/{bank_id}/shares", response_model=list[QuestionBankShareResponse])
async def list_bank_shares(
    bank_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Lists every instructor a bank has been shared with. Bank creator only."""
    user_id = int(current_user["sub"])
    await require_bank_creator(db, bank_id, user_id)

    rows = await db.fetch(
        """
        SELECT u.user_id, u.email, u.first_name, u.last_name, qbs.permission
        FROM question_bank_share qbs
        JOIN "user" u ON u.user_id = qbs.user_id
        WHERE qbs.bank_id = $1
        ORDER BY u.last_name, u.first_name
        """,
        bank_id,
    )
    return [dict(row) for row in rows]


@router.post(
    "/{bank_id}/shares",
    response_model=QuestionBankShareResponse,
    status_code=201,
)
async def add_bank_share(
    bank_id: int,
    payload: QuestionBankShareAdd,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Shares a bank with an active instructor at the given permission level."""
    user_id = int(current_user["sub"])
    bank = await require_bank_creator(db, bank_id, user_id)

    invitee = await db.fetchrow(
        """
        SELECT user_id, email, first_name, last_name, role, is_active
        FROM "user"
        WHERE LOWER(email) = LOWER($1)
        """,
        str(payload.email),
    )

    if invitee is None or invitee["role"] != "instructor" or not invitee["is_active"]:
        raise HTTPException(
            status_code=404,
            detail=(
                "No active instructor was found with this email. "
                "Check the spelling and use their registered login email "
                "(local dev seed: instructor2@example.com)."
            ),
        )

    if invitee["user_id"] == user_id:
        raise HTTPException(status_code=400, detail="You already own this question bank")

    existing_share = await db.fetchrow(
        "SELECT 1 FROM question_bank_share WHERE bank_id = $1 AND user_id = $2",
        bank_id,
        invitee["user_id"],
    )
    if existing_share is not None:
        raise HTTPException(status_code=409, detail="This instructor already has access to this question bank")

    try:
        await db.execute(
            """
            INSERT INTO question_bank_share (bank_id, user_id, permission)
            VALUES ($1, $2, $3)
            """,
            bank_id,
            invitee["user_id"],
            payload.permission,
        )
    except asyncpg.UniqueViolationError as exc:
        if getattr(exc, "constraint_name", None) != _SHARE_UNIQUE_CONSTRAINT:
            raise
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This instructor already has access to this question bank",
        ) from exc

    await write_audit_log(
        db,
        action="question_bank.share.add",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=bank_id,
        target_label=bank["bank_name"],
        details=f"shared with user_id={invitee['user_id']} at permission={payload.permission}",
    )

    return {
        "user_id": invitee["user_id"],
        "email": invitee["email"],
        "first_name": invitee["first_name"],
        "last_name": invitee["last_name"],
        "permission": payload.permission,
    }


@router.patch("/{bank_id}/shares/{user_id}", response_model=QuestionBankShareResponse)
async def update_bank_share(
    bank_id: int,
    user_id: int,
    payload: QuestionBankShareUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Changes an existing share's permission level. Bank creator only."""
    actor_id = int(current_user["sub"])
    await require_bank_creator(db, bank_id, actor_id)

    updated = await db.fetchrow(
        """
        UPDATE question_bank_share
        SET permission = $3
        WHERE bank_id = $1 AND user_id = $2
        RETURNING user_id
        """,
        bank_id,
        user_id,
        payload.permission,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="This instructor does not have access to this question bank")

    invitee = await db.fetchrow(
        'SELECT user_id, email, first_name, last_name FROM "user" WHERE user_id = $1',
        user_id,
    )

    await write_audit_log(
        db,
        action="question_bank.share.update",
        success=True,
        actor_user_id=actor_id,
        target_type="question_bank",
        target_id=bank_id,
        details=f"changed user_id={user_id} to permission={payload.permission}",
    )

    return {**dict(invitee), "permission": payload.permission}


@router.delete("/{bank_id}/shares/{user_id}", status_code=204)
async def remove_bank_share(
    bank_id: int,
    user_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Revokes a share. Bank creator only."""
    actor_id = int(current_user["sub"])
    await require_bank_creator(db, bank_id, actor_id)

    deleted = await db.fetchrow(
        """
        DELETE FROM question_bank_share
        WHERE bank_id = $1 AND user_id = $2
        RETURNING share_id
        """,
        bank_id,
        user_id,
    )
    if deleted is None:
        raise HTTPException(status_code=404, detail="This instructor does not have access to this question bank")

    await write_audit_log(
        db,
        action="question_bank.share.remove",
        success=True,
        actor_user_id=actor_id,
        target_type="question_bank",
        target_id=bank_id,
        details=f"removed user_id={user_id}",
    )

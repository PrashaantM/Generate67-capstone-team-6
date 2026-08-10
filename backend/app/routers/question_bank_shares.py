"""
Question bank sharing — UR2.27 / FR3.6-3.8.

Endpoints
---------
GET    /banks/shared-with-me      (discovery: banks shared with the caller)
GET    /banks/{bank_id}/shares    (bank creator or a delegated share manager)
POST   /banks/{bank_id}/shares    (bank creator or a delegated share manager)
PATCH  /banks/{bank_id}/shares/{user_id}  (bank creator or a delegated share manager)
DELETE /banks/{bank_id}/shares/{user_id}  (bank creator or a delegated share manager)

Only the bank creator may grant or revoke a share's own can_manage_shares
flag (no delegation chains) -- see app/services/bank_access.py.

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
from app.services.bank_access import (
    is_bank_creator,
    require_bank_share_manager,
    share_access_from_permission,
)
from app.services.question_bank_history import get_actor_email, record_field_diffs, record_history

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
               (SELECT COUNT(*) FROM question_bank_share qbs2
                WHERE qbs2.bank_id = qb.bank_id) AS share_count,
               qbs.permission, qbs.can_manage_shares
        FROM question_bank_share qbs
            INNER JOIN question_bank qb ON qb.bank_id = qbs.bank_id
            LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
            LEFT JOIN question q ON q.question_id = qbq.question_id
        WHERE qbs.user_id = $1
        GROUP BY qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
                 qb.status, qb.difficulty, qb.topics, qb.learning_outcomes, qbs.permission,
                 qbs.can_manage_shares
        ORDER BY qb.bank_name
        """,
        user_id,
    )

    results = []
    for row in rows:
        bank = dict(row)
        bank.update(
            share_access_from_permission(
                bank.get("permission"), bank.get("can_manage_shares", False)
            )
        )
        results.append(bank)
    return results


@router.get("/{bank_id}/shares", response_model=list[QuestionBankShareResponse])
async def list_bank_shares(
    bank_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Lists every instructor a bank has been shared with. Creator or share manager only."""
    user_id = int(current_user["sub"])
    await require_bank_share_manager(db, bank_id, user_id)

    rows = await db.fetch(
        """
        SELECT u.user_id, u.email, u.first_name, u.last_name,
               qbs.permission, qbs.can_manage_shares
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
    bank = await require_bank_share_manager(db, bank_id, user_id)

    if payload.can_manage_shares and not await is_bank_creator(db, bank_id, user_id):
        raise HTTPException(
            status_code=403,
            detail="Only the bank creator can grant another instructor manage-shares access",
        )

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
                "Check the spelling and use their registered login email."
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

    async with db.transaction():
        try:
            await db.execute(
                """
                INSERT INTO question_bank_share (bank_id, user_id, permission, can_manage_shares)
                VALUES ($1, $2, $3, $4)
                """,
                bank_id,
                invitee["user_id"],
                payload.permission,
                payload.can_manage_shares,
            )
        except asyncpg.UniqueViolationError as exc:
            if getattr(exc, "constraint_name", None) != _SHARE_UNIQUE_CONSTRAINT:
                raise
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This instructor already has access to this question bank",
            ) from exc

        actor_email = await get_actor_email(db, user_id)
        await record_history(
            db,
            bank_id=bank_id,
            entity_type="share",
            entity_id=invitee["user_id"],
            entity_label=invitee["email"],
            action="share.add",
            field_name="permission",
            new_value=payload.permission,
            changed_by_user_id=user_id,
            changed_by_email=actor_email,
        )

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
        "can_manage_shares": payload.can_manage_shares,
    }


@router.patch("/{bank_id}/shares/{user_id}", response_model=QuestionBankShareResponse)
async def update_bank_share(
    bank_id: int,
    user_id: int,
    payload: QuestionBankShareUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Changes a share's permission, and (creator-only) its can_manage_shares flag."""
    actor_id = int(current_user["sub"])
    await require_bank_share_manager(db, bank_id, actor_id)

    actor_is_creator = await is_bank_creator(db, bank_id, actor_id)
    if payload.can_manage_shares is not None and not actor_is_creator:
        raise HTTPException(
            status_code=403,
            detail="Only the bank creator can change this instructor's manage-shares access",
        )
    if user_id == actor_id and not actor_is_creator:
        raise HTTPException(
            status_code=403,
            detail="You cannot change your own share permissions",
        )
    new_can_manage_shares = payload.can_manage_shares if actor_is_creator else None

    async with db.transaction():
        old_share = await db.fetchrow(
            """
            SELECT permission, can_manage_shares
            FROM question_bank_share
            WHERE bank_id = $1 AND user_id = $2
            FOR UPDATE
            """,
            bank_id,
            user_id,
        )
        if old_share is None:
            raise HTTPException(status_code=404, detail="This instructor does not have access to this question bank")

        updated = await db.fetchrow(
            """
            UPDATE question_bank_share
            SET permission = $3,
                can_manage_shares = COALESCE($4, can_manage_shares)
            WHERE bank_id = $1 AND user_id = $2
            RETURNING user_id, permission, can_manage_shares
            """,
            bank_id,
            user_id,
            payload.permission,
            new_can_manage_shares,
        )

        invitee = await db.fetchrow(
            'SELECT user_id, email, first_name, last_name FROM "user" WHERE user_id = $1',
            user_id,
        )

        actor_email = await get_actor_email(db, actor_id)
        await record_field_diffs(
            db,
            bank_id=bank_id,
            entity_type="share",
            entity_id=user_id,
            entity_label=invitee["email"] if invitee else None,
            action="share.update",
            old_row=dict(old_share),
            new_row=dict(updated),
            fields=["permission", "can_manage_shares"],
            changed_by_user_id=actor_id,
            changed_by_email=actor_email,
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

    return {
        **dict(invitee),
        "permission": payload.permission,
        "can_manage_shares": updated["can_manage_shares"],
    }


@router.delete("/{bank_id}/shares/{user_id}", status_code=204)
async def remove_bank_share(
    bank_id: int,
    user_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Revokes a share. Creator or share manager only."""
    actor_id = int(current_user["sub"])
    await require_bank_share_manager(db, bank_id, actor_id)

    async with db.transaction():
        deleted = await db.fetchrow(
            """
            DELETE FROM question_bank_share
            WHERE bank_id = $1 AND user_id = $2
            RETURNING share_id, permission, can_manage_shares
            """,
            bank_id,
            user_id,
        )
        if deleted is None:
            raise HTTPException(status_code=404, detail="This instructor does not have access to this question bank")

        invitee = await db.fetchrow(
            'SELECT email FROM "user" WHERE user_id = $1',
            user_id,
        )

        actor_email = await get_actor_email(db, actor_id)
        await record_history(
            db,
            bank_id=bank_id,
            entity_type="share",
            entity_id=user_id,
            entity_label=invitee["email"] if invitee else None,
            action="share.remove",
            field_name="permission",
            old_value=deleted["permission"],
            changed_by_user_id=actor_id,
            changed_by_email=actor_email,
        )

    await write_audit_log(
        db,
        action="question_bank.share.remove",
        success=True,
        actor_user_id=actor_id,
        target_type="question_bank",
        target_id=bank_id,
        details=f"removed user_id={user_id}",
    )

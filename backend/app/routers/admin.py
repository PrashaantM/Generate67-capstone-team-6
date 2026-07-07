# Admin-only endpoints for managing instructor accounts

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_admin
from app.database import get_db
from app.schemas.admin import (
    AdminStatsResponse,
    CreateInstructorRequest,
    InstructorResponse,
    UpdateInstructorRequest,
)
from app.schemas.audit_log import AuditLogListResponse, AuditLogResponse
from app.security.passwords import hash_password
from app.services.audit_log import write_audit_log

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post(
    "/users",
    response_model=InstructorResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_instructor(
    payload: CreateInstructorRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    existing = await db.fetchrow(
        'SELECT user_id FROM "user" WHERE email = $1',
        payload.email,
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    admin_id = int(current_user["sub"])
    password_hash = hash_password(payload.password)

    row = await db.fetchrow(
        """
        INSERT INTO "user"
            (first_name, last_name, email, password_hash, role,
             is_active, department, created_by_user_id)
        VALUES ($1, $2, $3, $4, 'instructor', $5, $6, $7)
        RETURNING
            user_id, first_name, last_name, email, role,
            is_active, department, last_login, created_at
        """,
        payload.first_name,
        payload.last_name,
        payload.email,
        password_hash,
        payload.is_active,
        payload.department,
        admin_id,
    )

    await write_audit_log(
        db,
        action="admin.instructor.create",
        success=True,
        actor_user_id=admin_id,
        target_type="user",
        target_id=row["user_id"],
        target_label=row["email"],
    )

    return dict(row)


@router.get("/users", response_model=list[InstructorResponse])
async def list_instructors(
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    rows = await db.fetch(
        """
        SELECT
            user_id, first_name, last_name, email, role,
            is_active, department, last_login, created_at
        FROM "user"
        WHERE role = 'instructor'
        ORDER BY created_at DESC
        """
    )
    return [dict(row) for row in rows]


@router.patch("/users/{user_id}", response_model=InstructorResponse)
async def update_instructor(
    user_id: int,
    payload: UpdateInstructorRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    existing = await db.fetchrow(
        'SELECT user_id FROM "user" WHERE user_id = $1 AND role = \'instructor\'',
        user_id,
    )
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Instructor not found")

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update")

    set_parts = [f"{k} = ${i + 2}" for i, k in enumerate(updates.keys())]
    row = await db.fetchrow(
        f"""
        UPDATE "user"
        SET {', '.join(set_parts)}
        WHERE user_id = $1
        RETURNING
            user_id, first_name, last_name, email, role,
            is_active, department, last_login, created_at
        """,
        user_id,
        *updates.values(),
    )

    action = "admin.instructor.update"
    if updates.get("is_active") is False:
        action = "admin.instructor.deactivate"
    elif updates.get("is_active") is True:
        action = "admin.instructor.activate"

    await write_audit_log(
        db,
        action=action,
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="user",
        target_id=row["user_id"],
        target_label=row["email"],
        details=",".join(sorted(updates.keys())),
    )

    return dict(row)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_instructor(
    user_id: int,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    existing = await db.fetchrow(
        'SELECT user_id FROM "user" WHERE user_id = $1 AND role = \'instructor\'',
        user_id,
    )
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Instructor not found")

    async with db.transaction():
        await write_audit_log(
            db,
            action="admin.instructor.delete",
            success=True,
            actor_user_id=int(current_user["sub"]),
            target_type="user",
            target_id=user_id,
        )

        await db.execute('DELETE FROM "user" WHERE user_id = $1', user_id)


@router.get("/stats", response_model=AdminStatsResponse)
async def get_admin_stats(
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    row = await db.fetchrow(
        """
        SELECT
            COUNT(*)                                                     AS instructor_count,
            COUNT(*) FILTER (WHERE is_active = TRUE AND last_login IS NULL)  AS pending_count,
            COUNT(*) FILTER (WHERE is_active = TRUE AND last_login IS NOT NULL) AS active_count,
            COUNT(*) FILTER (WHERE is_active = FALSE)                    AS inactive_count
        FROM "user"
        WHERE role = 'instructor'
        """
    )
    return dict(row)


@router.get("/audit-logs", response_model=AuditLogListResponse)
async def list_audit_logs(
    limit: int = 50,
    action: str | None = None,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """
    Admin-only audit log viewer.

    Audit records capture authentication events and privileged/destructive actions.
    """
    bounded_limit = max(1, min(limit, 200))

    if action:
        rows = await db.fetch(
            """
            SELECT
                audit_id,
                actor_user_id,
                actor_email,
                action,
                target_type,
                target_id,
                target_label,
                success,
                details,
                created_at
            FROM audit_log
            WHERE action = $1
            ORDER BY created_at DESC, audit_id DESC
            LIMIT $2
            """,
            action,
            bounded_limit,
        )
    else:
        rows = await db.fetch(
            """
            SELECT
                audit_id,
                actor_user_id,
                actor_email,
                action,
                target_type,
                target_id,
                target_label,
                success,
                details,
                created_at
            FROM audit_log
            ORDER BY created_at DESC, audit_id DESC
            LIMIT $1
            """,
            bounded_limit,
        )

    logs = [AuditLogResponse(**dict(row)) for row in rows]
    return {"logs": logs, "count": len(logs)}

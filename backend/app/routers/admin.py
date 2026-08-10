# Admin-only endpoints for managing instructor accounts

import logging
import re
import secrets
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth_utils import require_admin, require_god_admin
from app.database import get_db
from app.schemas.admin import (
    AdminAccountResponse,
    AdminStatsResponse,
    CreateAdminRequest,
    CreateAdminResponse,
    CreateInstructorRequest,
    CreateInstructorResponse,
    InstructorResponse,
    ResendActivationResponse,
    UpdateInstructorRequest,
)
from app.schemas.audit_log import (
    AuditLogListResponse,
    AuditLogQueryParams,
    AuditLogResponse,
)
from app.security.passwords import hash_password
from app.services.account_activation import (
    activation_code_expires_at,
    activation_code_expiry_minutes,
    build_activation_url,
)
from app.services.audit_log import write_audit_log
from app.services.email_service import send_account_activation_email
from app.services.god_admin import get_god_admin_email, is_god_admin_email
from app.services.otp import generate_otp_code, hash_otp_code

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["admin"])

# Matches audit_log.action's VARCHAR(100) column (see
# infrastructure/database/init/09_audit_log.sql).
_ACTION_FILTER_RE = re.compile(r"^[a-zA-Z0-9._-]{1,100}$")


def _as_naive_utc(value: datetime) -> datetime:
    """Normalize aware timestamps to naive UTC for naive created_at columns."""
    if value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def _escape_like_pattern(value: str) -> str:
    """Escape LIKE wildcards so user input cannot broaden the match."""
    return (
        value.replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )


async def _write_activation_code(db, user_id: int) -> str:
    """
    (Re)issue an activation code row for a pending instructor: invalidate
    any outstanding code and store a fresh one. Returns the raw code —
    sending it is a separate step (see _email_activation_code) so callers
    can choose not to do it inside a DB transaction: SMTP can be slow, and
    holding a transaction open for it risks exhausting the connection pool.
    """
    otp_code = generate_otp_code()
    token_hash = hash_otp_code(otp_code)
    expires_at = activation_code_expires_at()

    await db.execute(
        """
        DELETE FROM account_activation_token
        WHERE user_id = $1
          AND used_at IS NULL
        """,
        user_id,
    )
    await db.execute(
        """
        INSERT INTO account_activation_token (user_id, token_hash, expires_at)
        VALUES ($1, $2, $3)
        """,
        user_id,
        token_hash,
        expires_at,
    )

    return otp_code


def _email_activation_code(
    email: str,
    otp_code: str,
    *,
    account_role: str = "account",
) -> bool:
    return send_account_activation_email(
        email,
        otp_code,
        activation_code_expiry_minutes(),
        build_activation_url(email),
        account_role=account_role,
    )


@router.post(
    "/users",
    response_model=CreateInstructorResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_instructor(
    payload: CreateInstructorRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    email = str(payload.email).strip().lower()
    existing = await db.fetchrow(
        'SELECT user_id FROM "user" WHERE LOWER(email) = LOWER($1)',
        email,
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    admin_id = int(current_user["sub"])
    # Instructors set their own password during activation, so the admin never
    # sees or chooses one — this hash is unusable until then.
    placeholder_password_hash = hash_password(secrets.token_urlsafe(32))

    # The user row and its activation code must be created atomically —
    # otherwise a failure while issuing the code (e.g. a transient DB error)
    # would leave a committed instructor account with no way to activate it.
    async with db.transaction():
        row = await db.fetchrow(
            """
            INSERT INTO "user"
                (first_name, last_name, email, password_hash, role,
                 is_active, department, created_by_user_id, activated_at)
            VALUES ($1, $2, $3, $4, 'instructor', $5, $6, $7, NULL)
            RETURNING
                user_id, first_name, last_name, email, role,
                is_active, department, last_login, created_at, activated_at
            """,
            payload.first_name,
            payload.last_name,
            email,
            placeholder_password_hash,
            payload.is_active,
            payload.department,
            admin_id,
        )

        otp_code = await _write_activation_code(db, row["user_id"])

    activation_email_sent = _email_activation_code(
        row["email"], otp_code, account_role="instructor"
    )
    if not activation_email_sent:
        logger.error(
            "Activation email delivery failed for user_id=%s",
            row["user_id"],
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

    return {**dict(row), "activation_email_sent": activation_email_sent}


@router.post(
    "/users/{user_id}/resend-activation",
    response_model=ResendActivationResponse,
)
async def resend_activation(
    user_id: int,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    row = await db.fetchrow(
        """
        SELECT user_id, email
        FROM "user"
        WHERE user_id = $1
          AND role = 'instructor'
          AND activated_at IS NULL
        """,
        user_id,
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending instructor account not found",
        )

    otp_code = await _write_activation_code(db, row["user_id"])
    activation_email_sent = _email_activation_code(
        row["email"], otp_code, account_role="instructor"
    )

    await write_audit_log(
        db,
        action="admin.instructor.resend_activation",
        success=activation_email_sent,
        actor_user_id=int(current_user["sub"]),
        target_type="user",
        target_id=row["user_id"],
        target_label=row["email"],
    )

    return {"activation_email_sent": activation_email_sent}


def _admin_account_payload(row) -> dict:
    data = dict(row)
    data["is_god_admin"] = is_god_admin_email(data.get("email"))
    return data


@router.post(
    "/tas",
    response_model=CreateInstructorResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_ta(
    payload: CreateInstructorRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Create a TA account that receives no course data until assigned."""
    email = str(payload.email).strip().lower()
    existing = await db.fetchrow(
        'SELECT user_id FROM "user" WHERE LOWER(email) = LOWER($1)',
        email,
    )
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    admin_id = int(current_user["sub"])
    async with db.transaction():
        row = await db.fetchrow(
            """
            INSERT INTO "user" (
                first_name, last_name, email, password_hash, role,
                is_active, department, created_by_user_id, activated_at
            )
            VALUES ($1, $2, $3, $4, 'ta', $5, $6, $7, NULL)
            RETURNING user_id, first_name, last_name, email, role,
                      is_active, department, last_login, created_at, activated_at
            """,
            payload.first_name,
            payload.last_name,
            email,
            hash_password(secrets.token_urlsafe(32)),
            payload.is_active,
            payload.department,
            admin_id,
        )
        otp_code = await _write_activation_code(db, row["user_id"])
    sent = _email_activation_code(row["email"], otp_code, account_role="ta")
    await write_audit_log(
        db,
        action="admin.ta.create",
        success=True,
        actor_user_id=admin_id,
        target_type="user",
        target_id=row["user_id"],
        target_label=row["email"],
    )
    return {**dict(row), "activation_email_sent": sent}


@router.get("/tas", response_model=list[InstructorResponse])
async def list_tas(
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    rows = await db.fetch(
        """
        SELECT user_id, first_name, last_name, email, role,
               is_active, department, last_login, created_at, activated_at
        FROM "user"
        WHERE role = 'ta'
        ORDER BY created_at DESC
        """
    )
    return [dict(row) for row in rows]


@router.patch("/tas/{user_id}", response_model=InstructorResponse)
async def update_ta(
    user_id: int,
    payload: UpdateInstructorRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    existing = await db.fetchrow(
        'SELECT user_id FROM "user" WHERE user_id = $1 AND role = \'ta\'',
        user_id,
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Teaching assistant not found")
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    set_parts = [f"{key} = ${index + 2}" for index, key in enumerate(updates)]
    row = await db.fetchrow(
        f"""
        UPDATE "user" SET {', '.join(set_parts)} WHERE user_id = $1
        RETURNING user_id, first_name, last_name, email, role,
                  is_active, department, last_login, created_at, activated_at
        """,
        user_id,
        *updates.values(),
    )
    action = "admin.ta.update"
    if updates.get("is_active") is False:
        action = "admin.ta.deactivate"
    elif updates.get("is_active") is True:
        action = "admin.ta.activate"
    await write_audit_log(
        db,
        action=action,
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="user",
        target_id=user_id,
        target_label=row["email"],
        details=",".join(sorted(updates)),
    )
    return dict(row)


@router.post("/tas/{user_id}/resend-activation", response_model=ResendActivationResponse)
async def resend_ta_activation(
    user_id: int,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    row = await db.fetchrow(
        """
        SELECT user_id, email FROM "user"
        WHERE user_id = $1 AND role = 'ta' AND activated_at IS NULL
        """,
        user_id,
    )
    if not row:
        raise HTTPException(status_code=404, detail="Pending teaching assistant not found")
    otp_code = await _write_activation_code(db, user_id)
    sent = _email_activation_code(row["email"], otp_code, account_role="ta")
    await write_audit_log(
        db,
        action="admin.ta.resend_activation",
        success=sent,
        actor_user_id=int(current_user["sub"]),
        target_type="user",
        target_id=user_id,
        target_label=row["email"],
    )
    return {"activation_email_sent": sent}


@router.delete("/tas/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_ta(
    user_id: int,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    row = await db.fetchrow(
        'SELECT email FROM "user" WHERE user_id = $1 AND role = \'ta\'',
        user_id,
    )
    if not row:
        raise HTTPException(status_code=404, detail="Teaching assistant not found")
    async with db.transaction():
        await write_audit_log(
            db,
            action="admin.ta.delete",
            success=True,
            actor_user_id=int(current_user["sub"]),
            target_type="user",
            target_id=user_id,
            target_label=row["email"],
        )
        await db.execute('DELETE FROM "user" WHERE user_id = $1', user_id)


@router.post(
    "/admins",
    response_model=CreateAdminResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_admin(
    payload: CreateAdminRequest,
    current_user: dict = Depends(require_god_admin),
    db=Depends(get_db),
):
    """
    God-admin only: invite another admin. They set their own password via
    the same activation email flow instructors use.
    """
    if is_god_admin_email(str(payload.email)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "That email is reserved for the god admin "
                f"({get_god_admin_email()}). Change GOD_ADMIN_EMAIL to transfer ownership."
            ),
        )

    email = str(payload.email).strip().lower()
    existing = await db.fetchrow(
        'SELECT user_id FROM "user" WHERE LOWER(email) = LOWER($1)',
        email,
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    actor_id = int(current_user["sub"])
    placeholder_password_hash = hash_password(secrets.token_urlsafe(32))

    async with db.transaction():
        row = await db.fetchrow(
            """
            INSERT INTO "user"
                (first_name, last_name, email, password_hash, role,
                 is_active, department, created_by_user_id, activated_at)
            VALUES ($1, $2, $3, $4, 'admin', $5, $6, $7, NULL)
            RETURNING
                user_id, first_name, last_name, email, role,
                is_active, department, last_login, created_at, activated_at
            """,
            payload.first_name,
            payload.last_name,
            email,
            placeholder_password_hash,
            True,
            payload.department,
            actor_id,
        )
        otp_code = await _write_activation_code(db, row["user_id"])

    activation_email_sent = _email_activation_code(
        row["email"], otp_code, account_role="admin"
    )
    if not activation_email_sent:
        logger.error(
            "Activation email delivery failed for admin user_id=%s",
            row["user_id"],
        )

    await write_audit_log(
        db,
        action="admin.admin.create",
        success=True,
        actor_user_id=actor_id,
        target_type="user",
        target_id=row["user_id"],
        target_label=row["email"],
    )

    return {
        **_admin_account_payload(row),
        "activation_email_sent": activation_email_sent,
    }


@router.get("/admins", response_model=list[AdminAccountResponse])
async def list_admins(
    current_user: dict = Depends(require_god_admin),
    db=Depends(get_db),
):
    rows = await db.fetch(
        """
        SELECT
            user_id, first_name, last_name, email, role,
            is_active, department, last_login, created_at, activated_at
        FROM "user"
        WHERE role = 'admin'
        ORDER BY created_at DESC
        """
    )
    return [_admin_account_payload(row) for row in rows]


@router.post(
    "/admins/{user_id}/resend-activation",
    response_model=ResendActivationResponse,
)
async def resend_admin_activation(
    user_id: int,
    current_user: dict = Depends(require_god_admin),
    db=Depends(get_db),
):
    row = await db.fetchrow(
        """
        SELECT user_id, email
        FROM "user"
        WHERE user_id = $1
          AND role = 'admin'
          AND activated_at IS NULL
        """,
        user_id,
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending admin account not found",
        )
    if is_god_admin_email(row["email"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot resend activation for the god admin account",
        )

    otp_code = await _write_activation_code(db, row["user_id"])
    activation_email_sent = _email_activation_code(
        row["email"], otp_code, account_role="admin"
    )

    await write_audit_log(
        db,
        action="admin.admin.resend_activation",
        success=activation_email_sent,
        actor_user_id=int(current_user["sub"]),
        target_type="user",
        target_id=row["user_id"],
        target_label=row["email"],
    )

    return {"activation_email_sent": activation_email_sent}


@router.get("/users", response_model=list[InstructorResponse])
async def list_instructors(
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    rows = await db.fetch(
        """
        SELECT
            user_id, first_name, last_name, email, role,
            is_active, department, last_login, created_at, activated_at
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
            is_active, department, last_login, created_at, activated_at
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
    context: str | None = None,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    # Bucketing must match InstructorAccounts.jsx's deriveStatus(): pending
    # means "not yet activated", not "never logged in" — an instructor can
    # activate their account and not log in again for a while.
    admin_id = int(current_user["sub"])
    # Only treat an explicit retry as auditable recovery. Routine Overview loads
    # must not write success rows or they flood Recent activity and inflate
    # audit_event_count on every refresh.
    is_retry = (context or "").strip().lower() == "retry"
    details = "retry" if is_retry else "view"
    try:
        row = await db.fetchrow(
            """
            SELECT
                (
                    SELECT COUNT(*)
                    FROM "user"
                    WHERE role = 'instructor'
                ) AS instructor_count,
                (
                    SELECT COUNT(*)
                    FROM "user"
                    WHERE role = 'instructor'
                      AND is_active = TRUE
                      AND activated_at IS NULL
                ) AS pending_count,
                (
                    SELECT COUNT(*)
                    FROM "user"
                    WHERE role = 'instructor'
                      AND is_active = TRUE
                      AND activated_at IS NOT NULL
                ) AS active_count,
                (
                    SELECT COUNT(*)
                    FROM "user"
                    WHERE role = 'instructor'
                      AND is_active = FALSE
                ) AS inactive_count,
                (
                    SELECT COUNT(*)
                    FROM course
                    WHERE status = 'active'
                ) AS active_course_count,
                (
                    SELECT COUNT(*)
                    FROM exam
                    WHERE status <> 'archived'
                ) AS exam_count,
                (
                    SELECT COUNT(*)
                    FROM student_exam_result
                ) AS result_row_count,
                (
                    SELECT COUNT(*)
                    FROM audit_log
                ) AS audit_event_count
            """
        )
    except Exception:
        await write_audit_log(
            db,
            action="admin.stats.view",
            success=False,
            actor_user_id=admin_id,
            details=details,
        )
        raise

    if is_retry:
        await write_audit_log(
            db,
            action="admin.stats.view",
            success=True,
            actor_user_id=admin_id,
            details="retry",
        )
    return dict(row)


@router.get("/audit-logs", response_model=AuditLogListResponse)
async def list_audit_logs(
    filters: Annotated[AuditLogQueryParams, Query()],
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """
    Admin-only audit log viewer.

    Filter by action, actor email (partial, case-insensitive), success, and
    created_at time window (created_after / created_before).
    Supports pagination via limit (max 200) and offset.
    """
    bounded_limit = max(1, min(filters.limit, 200))
    bounded_offset = max(0, filters.offset)

    action = filters.action
    actor_email = filters.actor_email
    success = filters.success

    after_utc = _as_naive_utc(filters.created_after) if filters.created_after is not None else None
    before_utc = _as_naive_utc(filters.created_before) if filters.created_before is not None else None

    if after_utc is not None and before_utc is not None and after_utc > before_utc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="created_after must be earlier than or equal to created_before.",
        )

    clauses: list[str] = []
    params: list = []

    if action and action.strip():
        cleaned_action = action.strip()
        if not _ACTION_FILTER_RE.fullmatch(cleaned_action):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="action must contain only letters, numbers, dots, underscores, or hyphens.",
            )
        params.append(cleaned_action)
        clauses.append(f"action = ${len(params)}")

    if actor_email and actor_email.strip():
        # Cap length and escape LIKE wildcards so user input cannot widen matches
        # or abuse oversized patterns. Values stay parameterized ($N).
        cleaned_email = actor_email.strip().lower()
        if len(cleaned_email) > 254:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="actor_email must be at most 254 characters.",
            )
        escaped = _escape_like_pattern(cleaned_email)
        params.append(f"%{escaped}%")
        clauses.append(
            f"LOWER(COALESCE(actor_email, '')) LIKE ${len(params)} ESCAPE '\\'"
        )

    if success is not None:
        params.append(success)
        clauses.append(f"success = ${len(params)}")

    if after_utc is not None:
        params.append(after_utc)
        clauses.append(f"created_at >= ${len(params)}")

    if before_utc is not None:
        params.append(before_utc)
        clauses.append(f"created_at <= ${len(params)}")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    total = await db.fetchval(
        f"SELECT COUNT(*) FROM audit_log {where_sql}",
        *params,
    )

    limit_idx = len(params) + 1
    offset_idx = len(params) + 2
    rows = await db.fetch(
        f"""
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
        {where_sql}
        ORDER BY created_at DESC, audit_id DESC
        LIMIT ${limit_idx} OFFSET ${offset_idx}
        """,
        *params,
        bounded_limit,
        bounded_offset,
    )

    logs = [AuditLogResponse(**dict(row)) for row in rows]
    return {
        "logs": logs,
        "count": len(logs),
        "total": int(total or 0),
        "limit": bounded_limit,
        "offset": bounded_offset,
    }

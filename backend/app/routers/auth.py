"""
Authentication endpoints
"""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import get_current_user
from app.database import get_db
from app.schemas.account_activation import (
    AccountActivationConfirmRequest,
    AccountActivationConfirmResponse,
)
from app.schemas.auth import (
    LegalNoticeAcceptRequest,
    LegalNoticeAcceptResponse,
    LoginRequest,
    LoginResponse,
)
from app.schemas.password_reset import (
    PasswordResetConfirmRequest,
    PasswordResetConfirmResponse,
    PasswordResetRequest,
    PasswordResetRequestResponse,
)
from app.security.password_rules import PASSWORD_REUSE_MESSAGE
from app.security.passwords import hash_password, verify_password
from app.jwt_utils import create_token
from app.services.audit_log import write_audit_log
from app.services.email_service import send_password_reset_email
from app.services.god_admin import is_god_admin_email
from app.services.legal_notice import (
    LEGAL_NOTICE_VERSION,
    has_accepted_current_legal_notice,
)
from app.services.otp import generate_otp_code, hash_otp_code, verify_and_lock_otp
from app.services.password_reset import (
    build_password_reset_url,
    reset_token_expires_at,
    reset_token_expiry_minutes,
)


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])

_PASSWORD_RESET_REQUEST_MESSAGE = (
    "If an active account exists for that email, "
    "password reset instructions have been sent."
)
_INVALID_RESET_CODE_MESSAGE = "Invalid or expired verification code"
_INVALID_ACTIVATION_CODE_MESSAGE = "Invalid or expired activation code"


@router.post("/login", response_model=LoginResponse)
async def login(
    payload: LoginRequest,
    db=Depends(get_db),
):
    user = await db.fetchrow(
        """
        SELECT user_id, first_name, last_name, email, password_hash, role,
               is_active, activated_at,
               legal_notice_accepted_at, legal_notice_version
        FROM "user"
        WHERE LOWER(email) = LOWER($1)
        """,
        str(payload.email).strip(),
    )

    if user is None:
        await write_audit_log(
            db,
            action="auth.login.failure",
            success=False,
            actor_email=str(payload.email),
            target_type="user",
            details="unknown_email",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user["is_active"]:
        await write_audit_log(
            db,
            action="auth.login.failure",
            success=False,
            actor_user_id=user["user_id"],
            actor_email=user["email"],
            target_type="user",
            target_id=user["user_id"],
            target_label=user["email"],
            details="inactive_account",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive",
        )

    if user["activated_at"] is None:
        await write_audit_log(
            db,
            action="auth.login.failure",
            success=False,
            actor_user_id=user["user_id"],
            actor_email=user["email"],
            target_type="user",
            target_id=user["user_id"],
            target_label=user["email"],
            details="not_activated",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account has not been activated yet. Check your email for an activation code.",
        )

    if not verify_password(
        payload.password,
        user["password_hash"],
    ):
        await write_audit_log(
            db,
            action="auth.login.failure",
            success=False,
            actor_user_id=user["user_id"],
            actor_email=user["email"],
            target_type="user",
            target_id=user["user_id"],
            target_label=user["email"],
            details="invalid_password",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    await db.execute(
        'UPDATE "user" SET last_login = NOW() WHERE user_id = $1',
        user["user_id"],
    )

    await write_audit_log(
        db,
        action="auth.login.success",
        success=True,
        actor_user_id=user["user_id"],
        actor_email=user["email"],
        target_type="user",
        target_id=user["user_id"],
        target_label=user["email"],
        details=user["role"],
    )

    access_token = create_token(
        str(user["user_id"]),
        user["role"],
    )

    legal_notice_accepted = has_accepted_current_legal_notice(
        user["legal_notice_accepted_at"],
        user["legal_notice_version"],
    )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user["role"],
        "user": {
            "user_id": user["user_id"],
            "email": user["email"],
            "first_name": user["first_name"],
            "last_name": user["last_name"],
            "role": user["role"],
            "is_god_admin": bool(
                user["role"] == "admin" and is_god_admin_email(user["email"])
            ),
            "legal_notice_accepted": legal_notice_accepted,
            "legal_notice_version": (
                user["legal_notice_version"] if legal_notice_accepted else None
            ),
        },
    }


@router.post(
    "/password-reset/request",
    response_model=PasswordResetRequestResponse,
)
async def request_password_reset(
    payload: PasswordResetRequest,
    db=Depends(get_db),
):
    """
    Start instructor password recovery. Always returns the same message so
    callers cannot enumerate valid accounts.
    """
    user = await db.fetchrow(
        """
        SELECT user_id, email
        FROM "user"
        WHERE email = $1
          AND role IN ('instructor', 'admin', 'ta')
          AND is_active = TRUE
          AND activated_at IS NOT NULL
        """,
        payload.email,
    )

    if user is not None:
        otp_code = generate_otp_code()
        token_hash = hash_otp_code(otp_code)
        expires_at = reset_token_expires_at()

        await db.execute(
            """
            DELETE FROM password_reset_token
            WHERE user_id = $1
              AND used_at IS NULL
            """,
            user["user_id"],
        )
        await db.execute(
            """
            INSERT INTO password_reset_token (user_id, token_hash, expires_at)
            VALUES ($1, $2, $3)
            """,
            user["user_id"],
            token_hash,
            expires_at,
        )

        email_sent = send_password_reset_email(
            payload.email,
            otp_code,
            reset_token_expiry_minutes(),
            build_password_reset_url(payload.email),
        )
        if not email_sent:
            logger.error(
                "Password reset email delivery failed for user_id=%s",
                user["user_id"],
            )

    await write_audit_log(
        db,
        action="auth.password_reset.request",
        success=True,
        # Unauthenticated endpoint: never attribute the request to the matched
        # account holder. The submitted email is only a claimed identifier.
        actor_user_id=None,
        actor_email=str(payload.email),
        target_type="user" if user else None,
        target_id=user["user_id"] if user else None,
        target_label=user["email"] if user else None,
        details="unauthenticated_request",
    )

    return {
        "message": _PASSWORD_RESET_REQUEST_MESSAGE,
    }


@router.post(
    "/password-reset/confirm",
    response_model=PasswordResetConfirmResponse,
)
async def confirm_password_reset(
    payload: PasswordResetConfirmRequest,
    db=Depends(get_db),
):
    """
    Set a new password using a valid, unexpired verification code.

    CSRF model: this endpoint carries no ambient authority for a forged
    cross-site request to ride on — auth here is the OTP in the JSON body,
    not a cookie/session the browser would attach automatically. A plain
    HTML <form> also cannot send application/json, so a classic CSRF-style
    form POST is rejected before it reaches OTP validation (see
    test_password_reset_confirm_rejects_non_json_form_encoded_request).
    """
    # expires_at columns are naive TIMESTAMP (no tz), so `now` must stay
    # naive too -- datetime.now(UTC) with tzinfo stripped, not utcnow()
    # (deprecated) or an aware datetime (unorderable against a naive one).
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=_INVALID_RESET_CODE_MESSAGE,
    )

    row, otp_matches = await verify_and_lock_otp(
        db,
        table="password_reset_token",
        email=payload.email,
        otp_code=payload.otp_code,
        now=now,
        extra_valid=lambda row: (
            row["role"] in ("instructor", "admin", "ta") and row["is_active"]
        ),
    )

    if not otp_matches:
        await write_audit_log(
            db,
            action="auth.password_reset.confirm",
            success=False,
            actor_email=str(payload.email),
            target_type="user",
            details="invalid_or_expired_otp",
        )
        raise invalid

    try:
        stored_hash = row["password_hash"]
    except (KeyError, TypeError, IndexError):
        stored_hash = None
    if stored_hash and verify_password(payload.new_password, stored_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=PASSWORD_REUSE_MESSAGE,
        )

    password_hash = hash_password(payload.new_password)

    async with db.transaction():
        await db.execute(
            'UPDATE "user" SET password_hash = $1 WHERE user_id = $2',
            password_hash,
            row["user_id"],
        )
        await db.execute(
            """
            UPDATE password_reset_token
            SET used_at = $1
            WHERE token_id = $2
            """,
            now,
            row["token_id"],
        )
        await db.execute(
            """
            DELETE FROM password_reset_token
            WHERE user_id = $1
              AND token_id <> $2
              AND used_at IS NULL
            """,
            row["user_id"],
            row["token_id"],
        )

    await write_audit_log(
        db,
        action="auth.password_reset.confirm",
        success=True,
        actor_user_id=row["user_id"],
        actor_email=payload.email,
        target_type="user",
        target_id=row["user_id"],
        target_label=payload.email,
    )

    return {"message": "Password updated successfully"}


@router.post(
    "/account-activation/confirm",
    response_model=AccountActivationConfirmResponse,
)
async def confirm_account_activation(
    payload: AccountActivationConfirmRequest,
    db=Depends(get_db),
):
    """
    Complete activation of an invited account (instructor or admin): verify the
    emailed code and let the user set their own password.
    """
    # expires_at columns are naive TIMESTAMP (no tz), so `now` must stay
    # naive too -- datetime.now(UTC) with tzinfo stripped, not utcnow()
    # (deprecated) or an aware datetime (unorderable against a naive one).
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=_INVALID_ACTIVATION_CODE_MESSAGE,
    )

    row, otp_matches = await verify_and_lock_otp(
        db,
        table="account_activation_token",
        email=payload.email,
        otp_code=payload.otp_code,
        now=now,
        extra_valid=lambda row: (
            row["role"] in ("instructor", "admin", "ta")
            and row["is_active"]
            and row["activated_at"] is None
        ),
    )

    if not otp_matches:
        await write_audit_log(
            db,
            action="auth.account_activation.confirm",
            success=False,
            actor_email=str(payload.email),
            target_type="user",
            details="invalid_or_expired_otp",
        )
        raise invalid

    # Invited accounts get a random placeholder hash at create time. Reject
    # reusing that (or any previously set) password so TAs / instructors must
    # choose a new credential on activation.
    try:
        stored_hash = row["password_hash"]
    except (KeyError, TypeError, IndexError):
        stored_hash = None
    if stored_hash and verify_password(payload.new_password, stored_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=PASSWORD_REUSE_MESSAGE,
        )

    password_hash = hash_password(payload.new_password)

    async with db.transaction():
        # activated_at is TIMESTAMP (no tz); legal_notice_accepted_at is
        # TIMESTAMPTZ. Postgres rejects one bind param used for both types, so
        # pass the same instant twice -- and the TIMESTAMPTZ one must be aware:
        # asyncpg encodes a naive datetime for timestamptz via astimezone(),
        # which reads it as *process local time*, so a container running on
        # anything but UTC would record the consent time off by its offset.
        await db.execute(
            """
            UPDATE "user"
            SET password_hash = $1,
                activated_at = $2,
                legal_notice_accepted_at = $3,
                legal_notice_version = $4
            WHERE user_id = $5
            """,
            password_hash,
            now,
            now.replace(tzinfo=timezone.utc),
            LEGAL_NOTICE_VERSION,
            row["user_id"],
        )
        await db.execute(
            """
            UPDATE account_activation_token
            SET used_at = $1
            WHERE token_id = $2
            """,
            now,
            row["token_id"],
        )
        await db.execute(
            """
            DELETE FROM account_activation_token
            WHERE user_id = $1
              AND token_id <> $2
              AND used_at IS NULL
            """,
            row["user_id"],
            row["token_id"],
        )

    await write_audit_log(
        db,
        action="auth.account_activation.confirm",
        success=True,
        actor_user_id=row["user_id"],
        actor_email=payload.email,
        target_type="user",
        target_id=row["user_id"],
        target_label=payload.email,
        details=f"legal_notice_version={LEGAL_NOTICE_VERSION}",
    )

    return {"message": "Account activated successfully"}


@router.post(
    "/legal-notice/accept",
    response_model=LegalNoticeAcceptResponse,
)
async def accept_legal_notice(
    payload: LegalNoticeAcceptRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Record one-time acceptance of the current Legal & Privacy Notice for an
    already-activated account (first login after the notice ships).
    """
    if payload.version != LEGAL_NOTICE_VERSION:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported legal notice version",
        )

    try:
        user_id = int(current_user["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token: missing user id",
        ) from exc

    user = await db.fetchrow(
        """
        SELECT user_id, email, is_active, activated_at,
               legal_notice_accepted_at, legal_notice_version
        FROM "user"
        WHERE user_id = $1
        """,
        user_id,
    )

    if user is None or not user["is_active"] or user["activated_at"] is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account cannot accept the legal notice",
        )

    if has_accepted_current_legal_notice(
        user["legal_notice_accepted_at"],
        user["legal_notice_version"],
    ):
        return {
            "message": "Legal & Privacy Notice already accepted",
            "legal_notice_accepted": True,
            "legal_notice_version": LEGAL_NOTICE_VERSION,
        }

    # Aware, not utcnow(): legal_notice_accepted_at is TIMESTAMPTZ, and asyncpg
    # reads a naive datetime as process local time when encoding for it.
    now = datetime.now(timezone.utc)
    await db.execute(
        """
        UPDATE "user"
        SET legal_notice_accepted_at = $1,
            legal_notice_version = $2
        WHERE user_id = $3
        """,
        now,
        LEGAL_NOTICE_VERSION,
        user_id,
    )

    await write_audit_log(
        db,
        action="auth.legal_notice.accept",
        success=True,
        actor_user_id=user_id,
        actor_email=user["email"],
        target_type="user",
        target_id=user_id,
        target_label=user["email"],
        details=f"legal_notice_version={LEGAL_NOTICE_VERSION}",
    )

    return {
        "message": "Legal & Privacy Notice accepted",
        "legal_notice_accepted": True,
        "legal_notice_version": LEGAL_NOTICE_VERSION,
    }

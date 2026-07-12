"""
Authentication endpoints
"""

import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_db
from app.schemas.account_activation import (
    AccountActivationConfirmRequest,
    AccountActivationConfirmResponse,
)
from app.schemas.auth import LoginRequest, LoginResponse
from app.schemas.password_reset import (
    PasswordResetConfirmRequest,
    PasswordResetConfirmResponse,
    PasswordResetRequest,
    PasswordResetRequestResponse,
)
from app.security.passwords import hash_password, verify_password
from app.jwt_utils import create_token
from app.services.audit_log import write_audit_log
from app.services.email_service import send_password_reset_email
from app.services.otp import MAX_OTP_ATTEMPTS, generate_otp_code, hash_otp_code
from app.services.password_reset import (
    is_development_environment,
    reset_token_expires_at,
    reset_token_expiry_minutes,
)


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])

_PASSWORD_RESET_REQUEST_MESSAGE = (
    "If an active instructor account exists for that email, "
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
               is_active, activated_at
        FROM "user"
        WHERE email = $1
        """,
        payload.email,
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
        SELECT user_id
        FROM "user"
        WHERE email = $1
          AND role = 'instructor'
          AND is_active = TRUE
        """,
        payload.email,
    )

    dev_otp = None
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
        )
        if not email_sent:
            logger.error(
                "Password reset email delivery failed for user_id=%s",
                user["user_id"],
            )

        if is_development_environment():
            dev_otp = otp_code

    return {
        "message": _PASSWORD_RESET_REQUEST_MESSAGE,
        "dev_otp": dev_otp,
    }


@router.post(
    "/password-reset/confirm",
    response_model=PasswordResetConfirmResponse,
)
async def confirm_password_reset(
    payload: PasswordResetConfirmRequest,
    db=Depends(get_db),
):
    """Set a new password using a valid, unexpired verification code."""
    now = datetime.utcnow()

    row = await db.fetchrow(
        """
        SELECT prt.token_id, prt.token_hash, prt.expires_at, prt.used_at,
               prt.attempt_count, u.user_id, u.role, u.is_active
        FROM password_reset_token prt
        JOIN "user" u ON u.user_id = prt.user_id
        WHERE u.email = $1
        ORDER BY prt.created_at DESC
        LIMIT 1
        """,
        payload.email,
    )

    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=_INVALID_RESET_CODE_MESSAGE,
    )

    if row is None or row["used_at"] is not None or row["expires_at"] <= now:
        raise invalid

    if row["role"] != "instructor" or not row["is_active"]:
        raise invalid

    if row["attempt_count"] >= MAX_OTP_ATTEMPTS:
        raise invalid

    if hash_otp_code(payload.otp_code) != row["token_hash"]:
        await db.execute(
            """
            UPDATE password_reset_token
            SET attempt_count = attempt_count + 1
            WHERE token_id = $1
            """,
            row["token_id"],
        )
        raise invalid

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
    Complete activation of an admin-created instructor account: verify the
    emailed code and set the instructor's own password.
    """
    now = datetime.utcnow()

    row = await db.fetchrow(
        """
        SELECT aat.token_id, aat.token_hash, aat.expires_at, aat.used_at,
               aat.attempt_count, u.user_id, u.role, u.is_active, u.activated_at
        FROM account_activation_token aat
        JOIN "user" u ON u.user_id = aat.user_id
        WHERE u.email = $1
        ORDER BY aat.created_at DESC
        LIMIT 1
        """,
        payload.email,
    )

    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=_INVALID_ACTIVATION_CODE_MESSAGE,
    )

    if row is None or row["used_at"] is not None or row["expires_at"] <= now:
        raise invalid

    if row["role"] != "instructor" or not row["is_active"] or row["activated_at"] is not None:
        raise invalid

    if row["attempt_count"] >= MAX_OTP_ATTEMPTS:
        raise invalid

    if hash_otp_code(payload.otp_code) != row["token_hash"]:
        await db.execute(
            """
            UPDATE account_activation_token
            SET attempt_count = attempt_count + 1
            WHERE token_id = $1
            """,
            row["token_id"],
        )
        raise invalid

    password_hash = hash_password(payload.new_password)

    async with db.transaction():
        await db.execute(
            'UPDATE "user" SET password_hash = $1, activated_at = $2 WHERE user_id = $3',
            password_hash,
            now,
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

    return {"message": "Account activated successfully"}

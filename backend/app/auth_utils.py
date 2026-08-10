from typing import Any

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.jwt_utils import secret_key

load_dotenv()

security = HTTPBearer()


def decode_token(token: str, secret_key: str) -> dict[str, Any]:
    decoded_token = jwt.decode(token=token, key=secret_key, algorithms=["HS256"])
    return decoded_token


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> dict[str, Any]:
    try:
        token = credentials.credentials
        payload = decode_token(token, secret_key)

        # Required claims are checked here so protected routes get a safe user object.
        if not payload.get("sub"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token: missing user id",
            )

        if not payload.get("role"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token: missing role",
            )

        return payload

    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="session is expired or invalid token",
        ) from exc


from app.database import get_db
from app.services.legal_notice import (
    LEGAL_NOTICE_REQUIRED_DETAIL,
    has_accepted_current_legal_notice,
)


def _get_current_user_id(current_user: dict[str, Any]) -> int:
    # Ownership helpers depend on a valid user id claim.
    user_id = current_user.get("sub")

    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token: missing user id",
        )

    try:
        return int(user_id)
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token: invalid user id",
        ) from exc


async def require_legal_notice_accepted(
    current_user: dict[str, Any] = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict[str, Any]:
    """
    DB-authoritative gate for the current Legal & Privacy Notice version.

    Prefer the main-app middleware for broad enforcement; use this dependency
    when a route must opt into the same check explicitly.
    """
    user_id = _get_current_user_id(current_user)
    row = await db.fetchrow(
        """
        SELECT legal_notice_accepted_at, legal_notice_version
        FROM "user"
        WHERE user_id = $1
        """,
        user_id,
    )
    if row is None or not has_accepted_current_legal_notice(
        row["legal_notice_accepted_at"],
        row["legal_notice_version"],
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=LEGAL_NOTICE_REQUIRED_DETAIL,
        )
    return current_user


def require_admin(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid role",
        )

    return current_user


async def require_god_admin(
    current_user: dict[str, Any] = Depends(require_admin),
    db: Any = Depends(get_db),
) -> dict[str, Any]:
    """
    Platform owner only. Identity is GOD_ADMIN_EMAIL (see god_admin service),
    not a separate DB role, so ownership can be reassigned via env.
    """
    from app.services.god_admin import is_god_admin_email

    user_id = _get_current_user_id(current_user)
    email = await db.fetchval(
        'SELECT email FROM "user" WHERE user_id = $1 AND role = $2',
        user_id,
        "admin",
    )
    if not is_god_admin_email(email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="God admin privileges required",
        )
    return current_user


def require_instructor(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    if current_user.get("role") != "instructor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid role",
        )

    return current_user


def require_course_staff(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Allow instructors and teaching assistants on course-scoped read/work routes."""
    if current_user.get("role") not in {"instructor", "ta"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Course staff role required",
        )
    return current_user


def require_owner_or_admin(owner_user_id: int, current_user: dict[str, Any]) -> None:
    """
    Allows admins to access any resource.
    Allows instructors/users only if they own the resource.
    """
    if current_user.get("role") == "admin":
        return

    current_user_id = _get_current_user_id(current_user)

    # Return 404 so non-owners do not learn whether the resource exists.
    if current_user_id != int(owner_user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource not found",
        )


def require_owner(owner_user_id: int, current_user: dict[str, Any]) -> None:
    """
    Allows only the user/instructor who owns the resource.
    Admin override is not allowed here.
    """
    current_user_id = _get_current_user_id(current_user)

    # Return 404 so non-owners do not learn whether the resource exists.
    if current_user_id != int(owner_user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource not found",
        )

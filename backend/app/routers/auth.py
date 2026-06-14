"""
Authentication endpoints
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_db
from app.schemas.auth import LoginRequest, LoginResponse
from app.security.passwords import verify_password
from app.jwt_utils import create_token


router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
async def login(
    payload: LoginRequest,
    db=Depends(get_db),
):
    user = await db.fetchrow(
        """
        SELECT user_id, first_name, last_name, email, password_hash, role, is_active
        FROM "user"
        WHERE email = $1
        """,
        payload.email,
    )

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive",
        )

    if not verify_password(
        payload.password,
        user["password_hash"],
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    await db.execute(
        'UPDATE "user" SET last_login = NOW() WHERE user_id = $1',
        user["user_id"],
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
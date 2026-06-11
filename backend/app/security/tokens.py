"""
JWT token creation helper - will be replaced once Kohei's is merged.
"""

import os
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv
from jose import jwt

load_dotenv()

SECRET_KEY = os.getenv("JWT_SECRET_KEY")
ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")

if not SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY environment variable is not set")


def create_access_token(user_id: int, role: str) -> str:
    """
    Creates a short-lived JWT access token for an authenticated user.
    """
    expiry = datetime.now(timezone.utc) + timedelta(hours=1)

    payload = {
        "sub": str(user_id),
        "role": role,
        "exp": expiry,
    }

    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)
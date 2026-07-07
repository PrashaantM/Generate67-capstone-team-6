"""
Password reset token helpers.
"""

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone


RESET_TOKEN_BYTES = 32
DEFAULT_EXPIRY_MINUTES = 60


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_reset_token() -> str:
    return secrets.token_urlsafe(RESET_TOKEN_BYTES)


def reset_token_expiry_minutes() -> int:
    raw = os.getenv("PASSWORD_RESET_TOKEN_EXPIRY_MINUTES", str(DEFAULT_EXPIRY_MINUTES))
    try:
        return max(5, int(raw))
    except ValueError:
        return DEFAULT_EXPIRY_MINUTES


def reset_token_expires_at(now: datetime | None = None) -> datetime:
    current = now or datetime.utcnow()
    return current + timedelta(minutes=reset_token_expiry_minutes())


def is_development_environment() -> bool:
    return os.getenv("ENVIRONMENT", "development").lower() == "development"


def build_reset_url(token: str) -> str:
    frontend_base = os.getenv("PASSWORD_RESET_FRONTEND_URL", "http://localhost:5173").rstrip("/")
    return f"{frontend_base}/reset-password?token={token}"

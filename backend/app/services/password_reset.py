"""
Password reset OTP helpers.
"""

import os
from datetime import datetime, timedelta


DEFAULT_EXPIRY_MINUTES = 15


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

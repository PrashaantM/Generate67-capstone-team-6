"""
Password reset OTP helpers.
"""

import os
from datetime import datetime, timedelta, timezone
from urllib.parse import quote


DEFAULT_EXPIRY_MINUTES = 15


def reset_token_expiry_minutes() -> int:
    raw = os.getenv("PASSWORD_RESET_TOKEN_EXPIRY_MINUTES", str(DEFAULT_EXPIRY_MINUTES))
    try:
        return max(5, int(raw))
    except ValueError:
        return DEFAULT_EXPIRY_MINUTES


def reset_token_expires_at(now: datetime | None = None) -> datetime:
    # password_reset_token.expires_at is a naive TIMESTAMP column, so this
    # must stay naive too -- datetime.now(UTC) with tzinfo stripped, not
    # the deprecated utcnow().
    current = now or datetime.now(timezone.utc).replace(tzinfo=None)
    return current + timedelta(minutes=reset_token_expiry_minutes())


def is_development_environment() -> bool:
    """
    True for local and CI test runs.

    CI sets ENVIRONMENT=testing. Strict god-admin / SMTP requirements apply
    only outside these non-production values.
    """
    env = os.getenv("ENVIRONMENT", "development").strip().lower()
    return env in {"development", "testing", "test"}


def build_password_reset_url(email: str) -> str:
    """
    Convenience link to the forgot-password confirm step.

    Carries email + a non-secret step flag only. The OTP code is never placed
    in the URL (it stays in the email body and is stored hashed server-side).
    """
    frontend_base = os.getenv("APP_FRONTEND_URL", "http://localhost:5173").rstrip("/")
    return f"{frontend_base}/forgot-password?email={quote(email)}&step=reset"

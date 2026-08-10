"""
Account activation OTP helpers. Structurally identical to password_reset.py —
activation just uses a longer default expiry since a pending account isn't as
time-sensitive as a live password reset in progress.
"""

import os
from datetime import datetime, timedelta, timezone
from urllib.parse import quote


DEFAULT_EXPIRY_MINUTES = 1440  # 24 hours


def activation_code_expiry_minutes() -> int:
    raw = os.getenv("ACCOUNT_ACTIVATION_CODE_EXPIRY_MINUTES", str(DEFAULT_EXPIRY_MINUTES))
    try:
        return max(5, int(raw))
    except ValueError:
        return DEFAULT_EXPIRY_MINUTES


def activation_code_expires_at(now: datetime | None = None) -> datetime:
    # account_activation_token.expires_at is a naive TIMESTAMP column, so
    # this must stay naive too -- datetime.now(UTC) with tzinfo stripped,
    # not the deprecated utcnow().
    current = now or datetime.now(timezone.utc).replace(tzinfo=None)
    return current + timedelta(minutes=activation_code_expiry_minutes())


def build_activation_url(email: str) -> str:
    """
    Convenience link that prefills the email field on the activation page.
    Carries no secret (the OTP code is emailed separately), so it's safe to
    include directly in the email body.
    """
    frontend_base = os.getenv("APP_FRONTEND_URL", "http://localhost:5173").rstrip("/")
    return f"{frontend_base}/activate-account?email={quote(email)}"

"""
Shared one-time-code primitives used by both password reset and account
activation, so the two email/verification flows stay structurally identical.
"""

import hashlib
import inspect
import secrets
from datetime import datetime
from typing import Awaitable, Callable


OTP_LENGTH = 6
MAX_OTP_ATTEMPTS = 5

# Tables that store OTP rows in the shape verify_and_lock_otp expects
# (token_id, token_hash, expires_at, used_at, attempt_count, user_id, ...).
_OTP_TABLES = frozenset({"password_reset_token", "account_activation_token"})


def generate_otp_code() -> str:
    return f"{secrets.randbelow(10 ** OTP_LENGTH):0{OTP_LENGTH}d}"


def hash_otp_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


async def verify_and_lock_otp(
    db,
    *,
    table: str,
    email: str,
    otp_code: str,
    now: datetime,
    extra_valid: Callable[[dict], bool | Awaitable[bool]] = lambda row: True,
) -> tuple[dict | None, bool]:
    """
    Find the most recent OTP row for `email` in `table`, row-lock it for the
    duration of the check, and atomically increment attempt_count on a
    failed guess.

    The row lock (FOR UPDATE) is what makes the check-then-increment atomic:
    concurrent requests against the same token serialize instead of all
    reading the same pre-increment attempt_count and bypassing the lockout.

    Returns (row, otp_matches). `row` is None if no token exists for the
    email; otherwise it always carries token_id/user_id even when invalid,
    so the caller can decide what HTTP error to raise.
    """
    if table not in _OTP_TABLES:
        raise ValueError(f"unsupported OTP table: {table!r}")

    async with db.transaction():
        row = await db.fetchrow(
            f"""
            SELECT t.token_id, t.token_hash, t.expires_at, t.used_at,
                   t.attempt_count, u.user_id, u.role, u.is_active,
                   u.activated_at, u.password_hash
            FROM {table} t
            JOIN "user" u ON u.user_id = t.user_id
            WHERE LOWER(u.email) = LOWER($1)
            ORDER BY t.created_at DESC
            LIMIT 1
            FOR UPDATE OF t
            """,
            str(email).strip(),
        )

        valid = (
            row is not None
            and row["used_at"] is None
            and row["expires_at"] > now
            and row["attempt_count"] < MAX_OTP_ATTEMPTS
        )
        if valid:
            extra_result = extra_valid(row)
            if inspect.isawaitable(extra_result):
                extra_result = await extra_result
            valid = bool(extra_result)

        cleaned_otp = str(otp_code or "").strip()
        otp_matches = bool(
            valid
            and row is not None
            and hash_otp_code(cleaned_otp) == row["token_hash"]
        )

        if valid and not otp_matches:
            await db.execute(
                f"UPDATE {table} SET attempt_count = attempt_count + 1 WHERE token_id = $1",
                row["token_id"],
            )

    return row, otp_matches

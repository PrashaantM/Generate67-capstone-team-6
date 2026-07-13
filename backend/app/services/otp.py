"""
Shared one-time-code primitives used by both password reset and account
activation, so the two email/verification flows stay structurally identical.
"""

import hashlib
import secrets


OTP_LENGTH = 6
MAX_OTP_ATTEMPTS = 5


def generate_otp_code() -> str:
    return f"{secrets.randbelow(10 ** OTP_LENGTH):0{OTP_LENGTH}d}"


def hash_otp_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()

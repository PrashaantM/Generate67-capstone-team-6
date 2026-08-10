"""
Shared password strength rules for activation and password reset.
"""

import re

MIN_PASSWORD_LENGTH = 8
_PASSWORD_LETTER = re.compile(r"[A-Za-z]")
_PASSWORD_DIGIT = re.compile(r"\d")

PASSWORD_RULES_MESSAGE = (
    "Password must be at least 8 characters and include a letter and a number"
)

# Demo / seeded credentials must not be reused when an invited TA or
# instructor finishes activation (or resets a password).
PASSWORD_REUSE_MESSAGE = (
    "Choose a different password than the temporary or previous one"
)
PASSWORD_COMMON_MESSAGE = (
    "Choose a stronger password that is not a common demo password"
)

_DISALLOWED_PASSWORDS = frozenset(
    {
        "password1",
        "password12",
        "password123",
        "password1234",
        "admin123",
        "admin1234",
        "welcome1",
        "welcome123",
        "changeme1",
        "letmein1",
        "qwerty123",
    }
)


def validate_new_password(value: str) -> str:
    """
    Require at least 8 characters, including a letter and a number.
    Applied on set/reset only — existing seeded passwords are unchanged.
    """
    if (
        len(value) < MIN_PASSWORD_LENGTH
        or not _PASSWORD_LETTER.search(value)
        or not _PASSWORD_DIGIT.search(value)
    ):
        raise ValueError(PASSWORD_RULES_MESSAGE)
    if value.lower() in _DISALLOWED_PASSWORDS:
        raise ValueError(PASSWORD_COMMON_MESSAGE)
    return value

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
    return value

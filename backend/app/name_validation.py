"""Validation shared by user-facing course, exam, and bank names."""

import re

MAX_DISPLAY_NAME_LENGTH = 100
DISPLAY_NAME_PATTERN = re.compile(r"^[\w\d][\w\d &'().,_:/#%\-]*$", re.UNICODE)


def validate_display_name(value: str, label: str = "Name") -> str:
    value = value.strip()
    if not value:
        raise ValueError(f"{label} is required")
    if len(value) > MAX_DISPLAY_NAME_LENGTH:
        raise ValueError(
            f"{label} must be {MAX_DISPLAY_NAME_LENGTH} characters or fewer"
        )
    if not DISPLAY_NAME_PATTERN.fullmatch(value):
        raise ValueError(
            f"{label} may contain letters, numbers, spaces, and common punctuation"
        )
    return value

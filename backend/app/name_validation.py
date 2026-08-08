"""Validation shared by user-facing course, exam, and bank names."""

import re

MAX_DISPLAY_NAME_LENGTH = 100
# First character excludes underscore (`[^\W_]` = word character minus `_`,
# i.e. a Unicode letter or digit) to match frontend/src/utils/nameValidation.js's
# `\p{L}\p{N}` start-of-name class — `\w`'s inclusion of `_` here was
# unintentional and let the backend accept names the frontend's client-side
# check rejected first. `_` is still allowed anywhere after the first
# character on both sides.
DISPLAY_NAME_PATTERN = re.compile(r"^[^\W_][\w\d &'().,_:/#%\-]*$", re.UNICODE)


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

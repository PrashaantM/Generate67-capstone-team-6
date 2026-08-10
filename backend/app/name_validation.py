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
# The body class above on its own (`\w` already covers `_` and digits), so a
# rejected name can be reported as the characters that have to be removed.
# Mirrors nameValidation.js's ALLOWED_CHARACTER.
ALLOWED_CHARACTER_PATTERN = re.compile(r"[\w &'().,:/#%\-]", re.UNICODE)


def find_disallowed_characters(value: str) -> list[str]:
    """Deduplicated, in first-appearance order."""
    disallowed: list[str] = []

    for character in value:
        if not ALLOWED_CHARACTER_PATTERN.fullmatch(character):
            if character not in disallowed:
                disallowed.append(character)

    return disallowed


def validate_display_name(value: str, label: str = "Name") -> str:
    value = value.strip()
    if not value:
        raise ValueError(f"{label} is required")
    if len(value) > MAX_DISPLAY_NAME_LENGTH:
        raise ValueError(
            f"{label} must be {MAX_DISPLAY_NAME_LENGTH} characters or fewer"
        )

    disallowed = find_disallowed_characters(value)
    if disallowed:
        raise ValueError(
            f"Remove these characters from {label.lower()}: {' '.join(disallowed)}"
        )

    # Every character is legal somewhere in a name by this point, so the only
    # rule DISPLAY_NAME_PATTERN can still fail on is the letter-or-number start.
    if not DISPLAY_NAME_PATTERN.fullmatch(value):
        raise ValueError(f"{label} must start with a letter or number")

    return value

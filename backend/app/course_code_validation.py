"""Shared course-code normalization for create/update APIs.

Subject codes are 3 or 4 letters, followed by exactly 3 digits.
Stored form is compact uppercase with no spaces (e.g. COSC101, MATH200).
"""

from __future__ import annotations

import re

COURSE_CODE_MIN_LETTERS = 3
COURSE_CODE_MAX_LETTERS = 4
COURSE_CODE_DIGIT_COUNT = 3
COURSE_CODE_EXAMPLE = "COSC 101"


_ASCII_LETTER_RE = re.compile(r"^[A-Za-z]+$")
_ASCII_DIGIT_RE = re.compile(r"^[0-9]+$")


def _split_course_code_parts(trimmed: str) -> tuple[str, str]:
    parts = trimmed.split()
    if len(parts) == 1:
        token = parts[0]
        digit_index = next(
            (i for i, char in enumerate(token) if "0" <= char <= "9"),
            -1,
        )
        if digit_index == -1:
            return token, ""
        return token[:digit_index], token[digit_index:]
    return parts[0], "".join(parts[1:])


def normalize_course_code(value: str) -> str:
    """Validate and normalize a course code for persistence.

    Accepts spaced or compact input (``cosc 101``, ``MATH200``). Rejects
    subject lengths outside 3–4 ASCII letters and non-3-digit ASCII numbers.
    """
    trimmed = str(value or "").strip()
    if not trimmed:
        raise ValueError("Course code is required.")

    subject, number = _split_course_code_parts(trimmed)

    if (
        not _ASCII_LETTER_RE.fullmatch(subject)
        or not (COURSE_CODE_MIN_LETTERS <= len(subject) <= COURSE_CODE_MAX_LETTERS)
    ):
        raise ValueError(
            "Course code must contain 3 or 4 letters followed by a 3-digit "
            f"course number (e.g., {COURSE_CODE_EXAMPLE} or MATH 200)."
        )
    if number == "":
        raise ValueError(
            "Enter a course number after the 3- or 4-letter subject code "
            f"(e.g., {COURSE_CODE_EXAMPLE})."
        )
    if not _ASCII_DIGIT_RE.fullmatch(number):
        raise ValueError(f"Enter a valid course number (e.g., {COURSE_CODE_EXAMPLE}).")
    if len(number) != COURSE_CODE_DIGIT_COUNT:
        raise ValueError(f"Enter a complete course code (e.g., {COURSE_CODE_EXAMPLE}).")

    return f"{subject.upper()}{number}"

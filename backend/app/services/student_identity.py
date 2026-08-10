"""Canonical student pseudonymous identity helpers."""

from __future__ import annotations

import re
import secrets

ANONYMOUS_ID_PREFIX = "STU-"
ANONYMOUS_ID_RANDOM_BYTES = 12
ANONYMOUS_ID_HEX_LENGTH = ANONYMOUS_ID_RANDOM_BYTES * 2
ANONYMOUS_ID_LENGTH = len(ANONYMOUS_ID_PREFIX) + ANONYMOUS_ID_HEX_LENGTH

_CANONICAL_RE = re.compile(
    rf"^{re.escape(ANONYMOUS_ID_PREFIX)}[0-9A-F]{{{ANONYMOUS_ID_HEX_LENGTH}}}$"
)
_LEGACY_RE = re.compile(r"^S\d{6}$")


def generate_anonymous_id() -> str:
    """Return one filename-safe opaque 96-bit student pseudonym."""
    return f"{ANONYMOUS_ID_PREFIX}{secrets.token_hex(ANONYMOUS_ID_RANDOM_BYTES).upper()}"


def generate_anonymous_ids(count: int) -> list[str]:
    """Return ``count`` unique canonical IDs for one batch insert."""
    if count < 0:
        raise ValueError("count must be non-negative")
    values: set[str] = set()
    while len(values) < count:
        values.add(generate_anonymous_id())
    return list(values)


def is_canonical_anonymous_id(value: str | None) -> bool:
    return bool(value and _CANONICAL_RE.fullmatch(value))


def is_legacy_anonymous_id(value: str | None) -> bool:
    return bool(value and _LEGACY_RE.fullmatch(value))


def anonymize_student_record(record: dict) -> dict:
    """Return a roster/report-safe projection with direct student PII removed.

    The canonical persisted ``anonymous_id`` is the only student-facing
    identifier retained. Missing/non-canonical IDs fail closed rather than
    deriving a pseudonym from ``student_id`` or ``student_number``.
    """

    anonymous_id = record.get("anonymous_id")
    if not is_canonical_anonymous_id(anonymous_id):
        raise ValueError("Student is missing a canonical anonymous_id")

    return {
        **record,
        "student_number": None,
        "first_name": None,
        "last_name": None,
        "email": None,
        "anonymous_id": anonymous_id,
    }

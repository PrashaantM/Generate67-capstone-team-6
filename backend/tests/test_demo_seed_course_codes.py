"""Demo seed course codes must match the 3–4 letter + 3-digit rule.

The Courses dashboard and course APIs reject codes outside 3–4 subject letters
plus three digits (e.g. DEMO101, BIO110). Seed/init SQL that injects DEMO 101,
INST2-101, or COLLAB101 breaks demos and smoke scripts after a fresh Docker init.
"""

from __future__ import annotations

import re
from pathlib import Path

INIT_DIR = Path(__file__).resolve().parents[2] / "infrastructure" / "database" / "init"
SEED_FILES = (
    "07_demo_results_seed.sql",
    "21_question_bank_share_demo_seed.sql",
    "28_demo_ta_access.sql",
)

EXPECTED_DEMO_CODES = {"DEMO101", "INST101", "COLL101"}
VALID_CODE_RE = re.compile(r"^[A-Z]{3,4}\d{3}$")
LEGACY_BAD_CODES = ("DEMO 101", "INST2-101", "COLLAB101")
LEGACY_TO_NORMALIZED = {
    "DEMO 101": "DEMO101",
    "INST2-101": "INST101",
    "COLLAB101": "COLL101",
}

_EQ_CODE_RE = re.compile(r"course_code\s*=\s*'([^']+)'", re.IGNORECASE)
_IN_LIST_RE = re.compile(r"course_code\s+IN\s*\(([^)]+)\)", re.IGNORECASE)
_SET_CODE_RE = re.compile(r"SET\s+course_code\s*=\s*'([^']+)'", re.IGNORECASE)
# course_code column value in multi-line INSERT ... VALUES tuples used by seeds.
_INSERT_CODE_RE = re.compile(
    r"INSERT INTO course\s*\([^;]*?course_code[^;]*?\)\s*VALUES\s*\([^;]*?'([A-Z]{3,4}\d{3})'[^;]*?\)",
    re.IGNORECASE | re.DOTALL,
)


def _split_sql_strings(values: str) -> list[str]:
    return re.findall(r"'([^']*)'", values)


def test_expected_demo_codes_match_ui_rule():
    for code in EXPECTED_DEMO_CODES:
        assert VALID_CODE_RE.fullmatch(code), code


def test_demo_seed_inserts_only_ui_compatible_course_codes():
    inserted: set[str] = set()
    for name in SEED_FILES:
        text = (INIT_DIR / name).read_text()
        for match in _INSERT_CODE_RE.finditer(text):
            code = match.group(1).upper()
            assert VALID_CODE_RE.fullmatch(code), f"{name} inserts invalid course_code {code!r}"
            assert code not in LEGACY_BAD_CODES
            inserted.add(code)

        for match in _SET_CODE_RE.finditer(text):
            code = match.group(1).upper()
            assert VALID_CODE_RE.fullmatch(code), f"{name} sets invalid course_code {code!r}"

    assert EXPECTED_DEMO_CODES.issubset(inserted), inserted


def test_demo_seed_lookups_prefer_normalized_codes():
    texts = {name: (INIT_DIR / name).read_text() for name in SEED_FILES}
    joined = "\n".join(texts.values())
    for code in EXPECTED_DEMO_CODES:
        assert code in joined, f"missing demo course code {code}"

    for name, text in texts.items():
        for match in _EQ_CODE_RE.finditer(text):
            code = match.group(1)
            assert code not in LEGACY_BAD_CODES, (
                f"{name} equality lookup still uses legacy code {code!r}"
            )
            if code in EXPECTED_DEMO_CODES or VALID_CODE_RE.fullmatch(code):
                assert VALID_CODE_RE.fullmatch(code), f"{name} targets invalid code {code!r}"

        for match in _IN_LIST_RE.finditer(text):
            codes = _split_sql_strings(match.group(1))
            for bad in LEGACY_BAD_CODES:
                if bad in codes:
                    assert LEGACY_TO_NORMALIZED[bad] in codes, (
                        f"{name} lists legacy {bad!r} without normalized sibling"
                    )

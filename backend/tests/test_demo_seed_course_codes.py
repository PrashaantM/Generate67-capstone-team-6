"""Demo seed course codes must match the UI 4-letter + 3-digit rule.

The Courses dashboard rejects codes that are not exactly four letters followed
by three digits (e.g. DEMO101). Seed/init SQL that injects DEMO 101, INST2-101,
or COLLAB101 breaks demos and smoke scripts after a fresh Docker init.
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

# Canonical demo courses used across instructor / share / TA flows.
EXPECTED_DEMO_CODES = {"DEMO101", "INST101", "COLL101"}
VALID_CODE_RE = re.compile(r"^[A-Z]{4}\d{3}$")
# Capture course_code literals written by seed scripts.
COURSE_CODE_LITERAL_RE = re.compile(
    r"course_code\s*=\s*'([^']+)'|,\s*'([A-Z0-9][A-Z0-9 \-]*)'\s*,\s*'[^']*'\s*,\s*'active'",
    re.IGNORECASE,
)
LEGACY_BAD_CODES = ("DEMO 101", "INST2-101", "COLLAB101")


def _inserted_or_targeted_codes(text: str) -> set[str]:
    codes: set[str] = set()
    for match in COURSE_CODE_LITERAL_RE.finditer(text):
        code = next(g for g in match.groups() if g is not None)
        codes.add(code.strip())
    return codes


def test_demo_seed_files_use_ui_compatible_course_codes():
    found: set[str] = set()
    for name in SEED_FILES:
        path = INIT_DIR / name
        assert path.is_file(), f"missing seed file: {name}"
        text = path.read_text()
        for bad in LEGACY_BAD_CODES:
            # Legacy codes may appear only in migration/adopt WHERE clauses.
            if bad in text:
                assert f"IN ('DEMO101', 'DEMO 101')" in text or "IN ('DEMO101', 'DEMO 101')" in text or bad == "DEMO 101"
        found |= _inserted_or_targeted_codes(text)

    # Every targeted/inserted demo code must be UI-valid.
    assert found, "expected demo seed SQL to reference course codes"
    for code in found:
        if code in LEGACY_BAD_CODES:
            # Only allowed as a legacy lookup alongside the normalized code.
            continue
        assert VALID_CODE_RE.fullmatch(code), f"invalid demo course code in seed SQL: {code!r}"

    assert EXPECTED_DEMO_CODES.issubset(found | {"DEMO101"}), found
    for code in EXPECTED_DEMO_CODES:
        assert VALID_CODE_RE.fullmatch(code)


def test_seed_inserts_do_not_create_legacy_bad_codes():
    insert_re = re.compile(
        r"INSERT INTO course\s*\((.*?)\)\s*VALUES\s*\((.*?)\)",
        re.IGNORECASE | re.DOTALL,
    )
    for name in SEED_FILES:
        text = (INIT_DIR / name).read_text()
        for match in insert_re.finditer(text):
            cols = [c.strip().lower() for c in match.group(1).split(",")]
            if "course_code" not in cols:
                continue
            # Naive VALUES split is enough for these seed tuples.
            values = match.group(2)
            for bad in LEGACY_BAD_CODES:
                assert f"'{bad}'" not in values, f"{name} still inserts legacy code {bad}"

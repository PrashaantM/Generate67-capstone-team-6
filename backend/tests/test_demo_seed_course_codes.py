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
# Capture candidate course_code string literals from INSERT ... VALUES first,
# then validate separately (so invalid codes like COLLAB101 are not missed).
_INSERT_COURSE_RE = re.compile(
    r"INSERT INTO course\s*\(([^)]*)\)\s*VALUES\s*\((.*?)\)",
    re.IGNORECASE | re.DOTALL,
)


def _split_sql_strings(values: str) -> list[str]:
    return re.findall(r"'([^']*)'", values)


def _inserted_course_codes(text: str) -> list[str]:
    codes: list[str] = []
    for match in _INSERT_COURSE_RE.finditer(text):
        cols = [c.strip().lower() for c in match.group(1).split(",")]
        if "course_code" not in cols:
            continue
        idx = cols.index("course_code")
        # VALUES may include non-string args (e.g. instructor_id); map by
        # counting only quoted string literals in column order for the
        # string-typed fields that follow created_by_user_id.
        # Prefer: locate the course_code column and take the matching string
        # among quoted values by relative string-column index.
        string_cols = [
            i
            for i, col in enumerate(cols)
            if col
            in {
                "course_name",
                "course_code",
                "course_description",
                "status",
            }
        ]
        quoted = _split_sql_strings(match.group(2))
        if idx not in string_cols:
            # Fallback: any quoted token that looks like a course code candidate.
            codes.extend(quoted)
            continue
        string_pos = string_cols.index(idx)
        if string_pos < len(quoted):
            codes.append(quoted[string_pos])
    return codes


def test_expected_demo_codes_match_ui_rule():
    for code in EXPECTED_DEMO_CODES:
        assert VALID_CODE_RE.fullmatch(code), code


def test_demo_seed_inserts_only_ui_compatible_course_codes():
    inserted: set[str] = set()
    for name in SEED_FILES:
        text = (INIT_DIR / name).read_text()
        for code in _inserted_course_codes(text):
            assert VALID_CODE_RE.fullmatch(code.upper()), (
                f"{name} inserts invalid course_code {code!r}"
            )
            assert code not in LEGACY_BAD_CODES
            inserted.add(code.upper())

        for match in _SET_CODE_RE.finditer(text):
            code = match.group(1)
            # Allow parked legacy duplicates: SET course_code = 'OLD' || LPAD(...)
            if code.upper() == "OLD":
                continue
            assert VALID_CODE_RE.fullmatch(code.upper()), (
                f"{name} sets invalid course_code {code!r}"
            )
            assert code not in LEGACY_BAD_CODES

    assert EXPECTED_DEMO_CODES.issubset(inserted), inserted


def test_insert_extractor_catches_invalid_literal_codes():
    sample = """
    INSERT INTO course (
        created_by_user_id, course_name, course_code, course_description, status
    )
    VALUES (
        instructor1_id,
        'Collab Demo Course',
        'COLLAB101',
        'bad',
        'active'
    );
    """
    codes = _inserted_course_codes(sample)
    assert "COLLAB101" in codes
    assert not VALID_CODE_RE.fullmatch("COLLAB101")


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

        for match in _IN_LIST_RE.finditer(text):
            codes = _split_sql_strings(match.group(1))
            for bad in LEGACY_BAD_CODES:
                if bad in codes:
                    assert LEGACY_TO_NORMALIZED[bad] in codes, (
                        f"{name} lists legacy {bad!r} without normalized sibling"
                    )


def test_share_demo_seed_does_not_blindly_delete_offerings():
    """Guard against the cascade-delete regression called out in review."""
    text = (INIT_DIR / "21_question_bank_share_demo_seed.sql").read_text()
    assert "exam_count > 0" in text
    assert "Preserved INST duplicate" in text or "parked as non-demo code" in text
    # Destructive deletes must be gated behind the empty-exam branch.
    assert "IF exam_count > 0 THEN" in text
    assert "DELETE FROM course_offering WHERE course_id = loser_id" in text

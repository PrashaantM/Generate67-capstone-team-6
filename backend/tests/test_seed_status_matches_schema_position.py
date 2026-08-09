"""Guards a specific fresh-init ordering bug from repeating.

Docker (and backend/tests/conftest.py's db_connection fixture) runs
infrastructure/database/init/*.sql in filename order.
07_demo_results_seed.sql inserts a demo exam before
26_exam_ready_status.sql rewrites 'finalized'/'completed' to 'ready', so its
status literal must be one that the exam_status_check constraint in effect
at position 07 allows -- not the final 'ready' vocabulary a later migration
produces. Using 'ready' directly there fails immediately with a
CheckViolation, which cascades into every DB-backed test erroring out
during schema init. This exact regression has landed twice; see git history
and the comment above the INSERT in 07_demo_results_seed.sql.
"""

import re
from pathlib import Path

INIT_DIR = Path(__file__).resolve().parents[2] / "infrastructure" / "database" / "init"
SEED_FILE = "07_demo_results_seed.sql"

_NAMED_CONSTRAINT_RE = re.compile(
    r"ADD\s+CONSTRAINT\s+exam_status_check\s+CHECK\s*\(\s*status\s+IN\s*\(([^)]+)\)\)",
    re.IGNORECASE,
)
# 03_exams_results.sql's CREATE TABLE exam declares the check inline on the
# status column with no explicit name; Postgres auto-names it
# "exam_status_check" (<table>_<column>_check), which is the name every
# later "ALTER TABLE exam DROP CONSTRAINT exam_status_check" relies on.
# Scoped to the `exam` table block specifically -- course/course_offering
# also have inline `status ... CHECK (status IN (...))` columns, and a
# table-agnostic regex would happily match one of theirs instead.
_EXAM_TABLE_BLOCK_RE = re.compile(
    r"CREATE TABLE IF NOT EXISTS exam \(.*?\n\);",
    re.IGNORECASE | re.DOTALL,
)
_INLINE_CONSTRAINT_RE = re.compile(
    r"status\s+VARCHAR\(\d+\)[^,]*?CHECK\s*\(\s*status\s+IN\s*\(([^)]+)\)\)",
    re.IGNORECASE,
)
_INSERT_RE = re.compile(
    r"INSERT INTO exam \(([^)]+)\)\s*VALUES\s*\(([^;]+?)\)\s*RETURNING",
)


def _init_files() -> list[Path]:
    return sorted(INIT_DIR.glob("*.sql"))


def _strip_comments(text: str) -> str:
    return "\n".join(line.split("--", 1)[0] for line in text.splitlines())


def _split_top_level(values: str) -> list[str]:
    """Split a SQL VALUES tuple body on top-level commas (outside quotes)."""
    parts: list[str] = []
    current = ""
    in_string = False
    for char in values:
        if char == "'":
            in_string = not in_string
        if char == "," and not in_string:
            parts.append(current)
            current = ""
        else:
            current += char
    if current.strip():
        parts.append(current)
    return [part.strip() for part in parts]


def _exam_status_check_values_before(seed_file: str) -> list[str]:
    """The exam_status_check allowed values as of just before seed_file runs."""
    values: list[str] | None = None
    for path in _init_files():
        if path.name >= seed_file:
            break
        code = _strip_comments(path.read_text())
        table_block = _EXAM_TABLE_BLOCK_RE.search(code)
        match = _NAMED_CONSTRAINT_RE.search(code) or (
            _INLINE_CONSTRAINT_RE.search(table_block.group(0)) if table_block else None
        )
        if match:
            values = [v.strip().strip("'") for v in match.group(1).split(",")]
    assert values is not None, (
        "No exam_status_check constraint found in any init file before "
        f"{seed_file}"
    )
    return values


def _seed_exam_status_literal() -> str:
    text = _strip_comments((INIT_DIR / SEED_FILE).read_text())
    match = _INSERT_RE.search(text)
    assert match, f"Could not find the demo exam INSERT in {SEED_FILE}"

    columns = [c.strip() for c in match.group(1).split(",")]
    values = _split_top_level(match.group(2))
    assert len(columns) == len(values), (
        f"Column/value count mismatch parsing the demo exam INSERT in "
        f"{SEED_FILE}: columns={columns} values={values}"
    )
    status_value = dict(zip(columns, values))["status"]
    return status_value.strip().strip("'")


def test_demo_seed_exam_status_is_valid_at_its_position_in_init_order():
    allowed = _exam_status_check_values_before(SEED_FILE)
    actual = _seed_exam_status_literal()
    assert actual in allowed, (
        f"{SEED_FILE} inserts exam.status = '{actual}', but the "
        f"exam_status_check constraint in effect at that point in the init "
        f"sequence only allows {allowed}. Fresh Docker init (and the "
        f"db_connection test fixture) will fail with a CheckViolation. If "
        f"you want to insert 'ready' directly, move this seed file to run "
        f"after 26_exam_ready_status.sql -- but first confirm "
        f"20_question_labels.sql's one-time topic-to-label backfill "
        f"doesn't need to see these demo questions first (it currently "
        f"does, which is why this file stays numbered 07)."
    )

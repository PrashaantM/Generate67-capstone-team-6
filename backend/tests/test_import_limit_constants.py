"""
Guards against the frontend/backend import-limit constants drifting apart.

MAX_IMPORT_FILE_SIZE_BYTES / MAX_IMPORT_QUESTION_BLOCKS exist in two
languages -- app.parsers.question_import_dispatch (the single backend
source of truth; question_banks.py and questions.py both import from
there) and frontend/src/utils/aikenParser.js (JS can't import a Python
constant directly). Nothing enforced they stayed equal, which is exactly
how they could silently diverge into a "the UI accepted this file but the
server rejected it" bug. Parse the JS literals with a regex and assert
they match the real Python constants, so a change on one side without the
other fails this test instead of shipping unnoticed.
"""

import re
from pathlib import Path

from app.parsers.question_import_dispatch import (
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_QUESTION_BLOCKS,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
AIKEN_PARSER_JS = REPO_ROOT / "frontend" / "src" / "utils" / "aikenParser.js"


def _extract_js_constant(source: str, name: str) -> int:
    match = re.search(
        rf"export const {name}\s*=\s*([0-9*\s]+)", source
    )
    assert match, f"Could not find `export const {name}` in {AIKEN_PARSER_JS}"
    return eval(match.group(1).strip())  # noqa: S307 - trusted, repo-local file


def test_frontend_backend_import_limit_constants_match():
    source = AIKEN_PARSER_JS.read_text(encoding="utf-8")

    js_file_size_bytes = _extract_js_constant(source, "MAX_IMPORT_FILE_SIZE_BYTES")
    js_question_blocks = _extract_js_constant(source, "MAX_IMPORT_QUESTION_BLOCKS")

    assert js_file_size_bytes == MAX_IMPORT_FILE_SIZE_BYTES, (
        "aikenParser.js's MAX_IMPORT_FILE_SIZE_BYTES no longer matches "
        "question_import_dispatch.py — update both together."
    )
    assert js_question_blocks == MAX_IMPORT_QUESTION_BLOCKS, (
        "aikenParser.js's MAX_IMPORT_QUESTION_BLOCKS no longer matches "
        "question_import_dispatch.py — update both together."
    )

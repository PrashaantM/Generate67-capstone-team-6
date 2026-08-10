"""
Guards against the frontend/backend import-limit constants drifting apart.

MAX_IMPORT_FILE_SIZE_BYTES / MAX_IMPORT_QUESTION_BLOCKS exist in two
languages -- app.parsers.question_import_dispatch (the single backend
source of truth; question_banks.py and questions.py both import from
there) and frontend/src/utils/aikenParser.js (JS can't import a Python
constant directly).

When the full repository is available, this test reads the frontend
constant definitions and verifies they match the backend values. The
backend Docker container only mounts the backend source tree, so the
frontend file is intentionally unavailable there and the cross-language
check is skipped.
"""

import re
from pathlib import Path

import pytest

from app.parsers.question_import_dispatch import (
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_QUESTION_BLOCKS,
)


BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
AIKEN_PARSER_JS = REPO_ROOT / "frontend" / "src" / "utils" / "aikenParser.js"


def _extract_js_constant(source: str, name: str) -> int:
    match = re.search(
        rf"export const {name}\s*=\s*([0-9*\s]+)",
        source,
    )

    assert match, (
        f"Could not find `export const {name}` "
        f"in {AIKEN_PARSER_JS}"
    )

    return eval(
        match.group(1).strip()
    )  # noqa: S307 - trusted, repo-local file


def test_frontend_backend_import_limit_constants_match():
    if not AIKEN_PARSER_JS.exists():
        pytest.skip(
            "Frontend source is not mounted in the backend test environment"
        )

    source = AIKEN_PARSER_JS.read_text(
        encoding="utf-8"
    )

    js_file_size_bytes = _extract_js_constant(
        source,
        "MAX_IMPORT_FILE_SIZE_BYTES",
    )

    js_question_blocks = _extract_js_constant(
        source,
        "MAX_IMPORT_QUESTION_BLOCKS",
    )

    assert js_file_size_bytes == MAX_IMPORT_FILE_SIZE_BYTES, (
        "aikenParser.js's MAX_IMPORT_FILE_SIZE_BYTES no longer matches "
        "question_import_dispatch.py — update both together."
    )

    assert js_question_blocks == MAX_IMPORT_QUESTION_BLOCKS, (
        "aikenParser.js's MAX_IMPORT_QUESTION_BLOCKS no longer matches "
        "question_import_dispatch.py — update both together."
    )
    
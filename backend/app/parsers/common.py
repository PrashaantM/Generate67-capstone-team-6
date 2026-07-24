"""
Shapes and format detection shared across question bank import parsers.
"""
import re
from typing import NamedTuple, Optional

from app.schemas.questions import QuestionCreate


class ParsedQuestionBlock(NamedTuple):
    """One located question, from any import format.

    Invalid when issues is non-empty, in which case payload/source_meta are
    None and the block should be skipped rather than persisted.

    warnings is different: it never affects validity. A block with a
    non-empty payload and non-empty warnings is still imported -- warnings
    only flag something the caller should show the user, such as Respondus's
    own "no answer selected" notice.
    """

    row: int
    payload: Optional[QuestionCreate]
    source_meta: Optional[dict[str, object]]
    issues: list[str]
    warnings: list[str] = []


_BLACKBOARD_LINE_RE = re.compile(r"^[A-Z][A-Z_]*\t")
_RESPONDUS_LINE_RE = re.compile(r"^\d+[\.\)]\s")


def detect_import_format(content: bytes) -> str:
    """Returns "blackboard", "respondus", or "aiken" based on the file's
    first non-blank line.

    A Blackboard line starts with an all-caps type code immediately followed
    by a tab (e.g. "MC\\t..."). A Respondus line starts with a number
    followed by "." or ")" and a space (e.g. "1. ..."). Anything else —
    including an undecodable file, handled downstream by the chosen parser —
    is treated as AIKEN, matching this importer's long-standing default.
    """
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return "aiken"

    for line in text.splitlines():
        if not line.strip():
            continue
        if _BLACKBOARD_LINE_RE.match(line):
            return "blackboard"
        if _RESPONDUS_LINE_RE.match(line):
            return "respondus"
        return "aiken"

    return "aiken"

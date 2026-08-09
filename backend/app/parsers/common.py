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
    # Shared mutable default (NamedTuple has no default_factory) -- safe only
    # because every caller across the parser modules treats a block's
    # warnings as read-only or copies it (`list(block.warnings)`); none ever
    # append/extend in place. Do not mutate `.warnings` on a ParsedQuestionBlock
    # instance -- that would leak across every other instance using the default.
    warnings: list[str] = []  # noqa: RUF012


# Every type code Blackboard's tab-delimited export format uses, whether or
# not question_blackboard.py can actually import it yet -- a file made
# entirely of a not-yet-supported type (e.g. ESS) must still be *detected*
# as Blackboard, so the parser can report "Unsupported question type"
# per-row instead of the file being misdetected as something else entirely.
_BLACKBOARD_TYPE_CODES = (
    "MC", "MA", "TF", "ESS", "SR", "FIB_PLUS", "FIB", "MAT", "ORD", "NUM", "OP",
)
_BLACKBOARD_LINE_RE = re.compile(
    r"^(?:" + "|".join(_BLACKBOARD_TYPE_CODES) + r")\t"
)

# Kept in sync with question_aiken._ANSWER_RE. Deliberately excludes
# Respondus's plural "Answers:" section header -- the trailing "s" before
# the colon means that header can never match this.
_AIKEN_ANSWER_LINE_RE = re.compile(r"^ANSWER:\s*[A-Z]\s*$", re.IGNORECASE)

_RESPONDUS_TYPE_RE = re.compile(r"^Type:", re.IGNORECASE)
_RESPONDUS_TITLE_RE = re.compile(r"^Title:", re.IGNORECASE)
_RESPONDUS_POINTS_RE = re.compile(r"^Points:", re.IGNORECASE)
_RESPONDUS_ANSWERS_HEADER_RE = re.compile(r"^Answers:\s*$", re.IGNORECASE)
_RESPONDUS_STARRED_OPTION_RE = re.compile(r"^\*[A-Za-z][\.\)]\s")
_RESPONDUS_NUMBERED_QUESTION_RE = re.compile(r"^\d+[\.\)]\s")


def _is_respondus_signal_line(line: str) -> bool:
    return bool(
        _RESPONDUS_TYPE_RE.match(line)
        or _RESPONDUS_TITLE_RE.match(line)
        or _RESPONDUS_POINTS_RE.match(line)
        or _RESPONDUS_ANSWERS_HEADER_RE.match(line)
        or _RESPONDUS_STARRED_OPTION_RE.match(line)
        or _RESPONDUS_NUMBERED_QUESTION_RE.match(line)
    )


UNKNOWN_FORMAT_MESSAGE = (
    "Could not automatically determine this file's format (AIKEN, "
    "Blackboard, or Respondus). Please check the file and try again."
)


def decode_import_text(content: bytes) -> str:
    """Decodes uploaded question import bytes as UTF-8 (BOM-aware), falling
    back to Windows-1252 -- the common encoding for text/CSV files saved
    from Excel or Notepad on Windows -- so a well-formed non-UTF-8 file
    isn't rejected outright. Mirrors the fallback
    respondus_binary.extract_rtf_text already applies to .rtf uploads.

    Never raises: Windows-1252 assigns a character to every byte value, and
    the handful of bytes it leaves unassigned are replaced rather than
    erroring, same as the existing RTF fallback.
    """
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return content.decode("cp1252", errors="replace")


def detect_import_format(content: bytes) -> str:
    """Returns "blackboard", "aiken", "respondus", or "unknown".

    Scans every line of the file (not just the first non-blank one), since
    a Respondus file commonly opens with "Title:"/"Points:" lines that carry
    no signal of their own, and a signal may otherwise sit anywhere in the
    file. Checked in this order, first match wins:

    1. Blackboard: any line starts with a known type code (e.g. "MC")
       immediately followed by a tab. A tab anywhere else in the file is
       not a signal on its own -- Blackboard's format guarantees a tab
       right after the type code, so nothing weaker is needed or safe to
       accept.
    2. AIKEN: any line is exactly "ANSWER:" followed by a single letter,
       e.g. "ANSWER: B".
    3. Respondus: any line starts with "Type:", "Title:", "Points:", is a
       standalone "Answers:" section header, is a starred option (e.g.
       "*B. ..."), or is a numbered question line (e.g. "1. ..." / "1) ...").

    If nothing matches, "unknown" is returned -- the file could not be
    matched to any format, and the caller must ask the user rather than
    silently guessing (previously this always defaulted to AIKEN, which
    produced a garbled preview whenever it guessed wrong).
    """
    text = decode_import_text(content)

    lines = [line.strip() for line in text.splitlines() if line.strip()]

    if any(_BLACKBOARD_LINE_RE.match(line) for line in lines):
        return "blackboard"
    if any(_AIKEN_ANSWER_LINE_RE.match(line) for line in lines):
        return "aiken"
    if any(_is_respondus_signal_line(line) for line in lines):
        return "respondus"

    return "unknown"

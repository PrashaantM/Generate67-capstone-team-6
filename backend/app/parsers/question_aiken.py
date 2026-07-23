"""
AIKEN parser for question bank import.

Expected format, one question per block:

    What is the capital of France?
    A. Paris
    B. London
    ANSWER: A

Blocks are delimited by BLANK LINES ONLY:
- A question block starts after a blank line and ends at the next blank line
  (or the end of the file).
- The first line of a block is always the question text. It is never joined
  with any other line, and never crosses a blank line.
- An ANSWER line never ends a block — everything up to the next blank line
  still belongs to the same question, whether that's a legitimate second
  ANSWER line or stray text, and is reported as an issue on that question
  rather than starting a new one.

Parsing is lenient: every question block that can be located is returned,
whether or not it's valid, so the caller can render a full preview and skip
only the invalid ones. The only case where nothing is returned for the whole
file is when no question block could be located at all.
"""
import re
from typing import Literal, NamedTuple, Optional

from pydantic import ValidationError
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)

_OPTION_RE = re.compile(r"^([A-Z])[\.\)]\s+(.+)$")
_ANSWER_RE = re.compile(r"^ANSWER:\s*([A-Z])\s*$", re.IGNORECASE)
_MALFORMED_ANSWER_RE = re.compile(r"^ANSWER\b", re.IGNORECASE)
_UNRECOGNIZED_OPTION_RE = re.compile(r"^(?:[0-9]+|[a-z])[\.\)]\s+(.+)$")


class AikenBlock(NamedTuple):
    """One located question block. Invalid when issues is non-empty, in
    which case payload/source_meta are None and the block should be
    skipped rather than persisted."""

    row: int
    payload: Optional[QuestionCreate]
    source_meta: Optional[dict[str, object]]
    issues: list[str]


def _finalize_block(
    block_lines: list[tuple[int, str]],
    difficulty: Literal["easy", "medium", "hard"],
) -> AikenBlock:
    first_row, question_text = block_lines[0]
    issues: list[str] = []
    options: list[tuple[str, str]] = []
    answer_label: Optional[str] = None
    seen_answer = False
    malformed_answer_seen = False

    for row, line in block_lines[1:]:
        option_match = _OPTION_RE.match(line)
        answer_match = _ANSWER_RE.match(line)

        if not seen_answer:
            if option_match:
                options.append((option_match.group(1).upper(), option_match.group(2).strip()))
                continue
            if answer_match:
                answer_label = answer_match.group(1).upper()
                seen_answer = True
                continue
            if _MALFORMED_ANSWER_RE.match(line):
                issues.append("Malformed ANSWER line")
                malformed_answer_seen = True
                seen_answer = True
                continue
            if _UNRECOGNIZED_OPTION_RE.match(line):
                issues.append(f"Unrecognized option format (line {row})")
                continue
            issues.append(f"Unexpected content in question block (line {row})")
            continue

        # An ANSWER line was already found (well-formed or malformed) —
        # everything from here on is content after that answer, never the
        # start of a new question.
        if answer_match:
            issues.append("Multiple ANSWER lines")
        else:
            issues.append(f"Unexpected text after ANSWER line (line {row})")

    if len(options) < 2:
        issues.append("At least two answer options are required")

    labels = [label for label, _ in options]
    if len(set(labels)) != len(labels):
        issues.append("Duplicate answer option label")

    if options:
        expected_labels = [chr(ord("A") + index) for index in range(len(options))]
        if labels != expected_labels:
            issues.append("AIKEN options must use sequential labels starting at A")

    if answer_label is None:
        if not malformed_answer_seen:
            issues.append("Missing ANSWER line")
    elif answer_label not in labels:
        issues.append(f"Correct answer {answer_label} does not match any option")

    if issues:
        return AikenBlock(row=first_row, payload=None, source_meta=None, issues=issues)

    payload_data = {
        "question_text": question_text.strip(),
        "difficulty": difficulty,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "answer_options": [AnswerOptionCreate(option_text=text) for _, text in options],
        "correct_option_indices": [labels.index(answer_label)],
    }

    try:
        payload = QuestionCreate.model_validate(payload_data)
    except ValidationError as exc:
        return AikenBlock(
            row=first_row, payload=None, source_meta=None, issues=[exc.errors()[0]["msg"]]
        )

    source_meta = {
        "source_label": "AIKEN",
        "source_exam_name": None,
        "source_year": None,
        "notes": f"Imported from AIKEN file. Question starts on line {first_row}.",
    }

    return AikenBlock(row=first_row, payload=payload, source_meta=source_meta, issues=[])


def parse_question_aiken(
    content: bytes,
    difficulties: dict[int, Literal["easy", "medium", "hard"]],
) -> tuple[list[AikenBlock], list[QuestionImportRowError]]:
    """Returns (blocks, file_errors).

    AIKEN has no per-question difficulty field, so the caller (the import
    preview UI) resolves one per block ahead of time -- normally a single
    bulk value applied to every row, individually overridden for some -- and
    passes it here as `difficulties`, keyed by each block's 1-based position
    among ALL located blocks (valid or not), matching the same numbering
    the caller already uses for "skipped question" reporting. A block with
    no entry in the map falls back to "medium" defensively; the UI is
    expected to always send one per row.

    file_errors is only non-empty for whole-file problems (not valid UTF-8,
    empty, or no question block could be located at all) — in every other
    case every located block, valid or not, is returned in blocks.
    """
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return [], [QuestionImportRowError(row=1, message="AIKEN file is not valid UTF-8")]

    if not text.strip():
        return [], [QuestionImportRowError(row=1, message="AIKEN file is empty")]

    lines = text.splitlines()
    raw_blocks: list[list[tuple[int, str]]] = []
    current: list[tuple[int, str]] = []

    for index, raw_line in enumerate(lines, start=1):
        line = raw_line.strip()
        if not line:
            if current:
                raw_blocks.append(current)
                current = []
            continue
        current.append((index, line))

    if current:
        raw_blocks.append(current)

    if not raw_blocks:
        return [], [QuestionImportRowError(row=1, message="AIKEN file has no question rows")]

    blocks = [
        _finalize_block(block_lines, difficulties.get(position, "medium"))
        for position, block_lines in enumerate(raw_blocks, start=1)
    ]
    return blocks, []

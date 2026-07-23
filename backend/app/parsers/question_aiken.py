"""
AIKEN parser for question bank import.

Expected format, one question per block:

    What is the capital of France?
    A. Paris
    B. London
    ANSWER: A

- The first non-blank line of a block is the question text.
- Following lines are answer options: an uppercase letter followed by "." or ")".
- The block ends with an "ANSWER: X" line naming the correct option's letter.

Parsing is lenient: every question block that can be located is returned,
whether or not it's valid, so the caller can render a full preview and skip
only the invalid ones. The only case where nothing is returned for the whole
file is when no question block could be located at all.
"""
import re
from typing import NamedTuple, Optional

from pydantic import ValidationError
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)

_OPTION_RE = re.compile(r"^([A-Z])[\.\)]\s+(.+)$")
_ANSWER_RE = re.compile(r"^ANSWER:\s*([A-Z])\s*$", re.IGNORECASE)


class AikenBlock(NamedTuple):
    """One located question block. Invalid when issues is non-empty, in
    which case payload/source_meta are None and the block should be
    skipped rather than persisted."""

    row: int
    payload: Optional[QuestionCreate]
    source_meta: Optional[dict[str, object]]
    issues: list[str]


def _finalize_block(
    question_text_parts: list[str],
    options: list[tuple[str, str]],
    answer_label: Optional[str],
    no_answer_message: Optional[str],
    row_number: int,
) -> AikenBlock:
    issues: list[str] = []
    question_text = " ".join(question_text_parts).strip()

    if not question_text:
        issues.append("Missing question text")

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
        issues.append(no_answer_message or "Missing ANSWER line")
    elif answer_label not in labels:
        issues.append(f"Correct answer {answer_label} does not match any option")

    if issues:
        return AikenBlock(row=row_number, payload=None, source_meta=None, issues=issues)

    payload_data = {
        "question_text": question_text,
        "difficulty": None,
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
            row=row_number, payload=None, source_meta=None, issues=[exc.errors()[0]["msg"]]
        )

    source_meta = {
        "source_label": "AIKEN",
        "source_exam_name": None,
        "source_year": None,
        "notes": f"Imported from AIKEN file. Question starts on line {row_number}.",
    }

    return AikenBlock(row=row_number, payload=payload, source_meta=source_meta, issues=[])


def parse_question_aiken(
    content: bytes,
) -> tuple[list[AikenBlock], list[QuestionImportRowError]]:
    """Returns (blocks, file_errors).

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
    blocks: list[AikenBlock] = []

    question_text_parts: list[str] = []
    options: list[tuple[str, str]] = []
    start_row = 1

    for index, raw_line in enumerate(lines + [""], start=1):
        line = raw_line.strip()
        if not line:
            continue

        option_match = _OPTION_RE.match(line)
        answer_match = _ANSWER_RE.match(line)

        if answer_match:
            answer_label = answer_match.group(1).upper()
            blocks.append(
                _finalize_block(question_text_parts, options, answer_label, None, start_row)
            )
            question_text_parts, options = [], []
            start_row = index + 1
            continue

        if option_match:
            options.append((option_match.group(1).upper(), option_match.group(2).strip()))
            continue

        if options:
            # Stray text after options were already captured — a boundary
            # problem. Close out this block with that issue, then treat the
            # stray line as the start of the next block instead of losing it.
            blocks.append(
                _finalize_block(
                    question_text_parts,
                    options,
                    None,
                    "Unexpected text after answer options. Missing ANSWER line?",
                    start_row,
                )
            )
            question_text_parts, options = [line], []
            start_row = index
            continue

        if not question_text_parts:
            start_row = index
        question_text_parts.append(line)

    if question_text_parts or options:
        blocks.append(
            _finalize_block(
                question_text_parts,
                options,
                None,
                "Incomplete AIKEN question. Missing ANSWER line?",
                start_row,
            )
        )

    if not blocks:
        return [], [QuestionImportRowError(row=1, message="AIKEN file has no question rows")]

    return blocks, []

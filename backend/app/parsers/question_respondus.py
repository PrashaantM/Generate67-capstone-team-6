"""
Respondus standard text-format parser for question bank import.

Expected format, one question per numbered entry:

    1. What is 2+2?
    A. 3
    *B. 4

A question begins with a number followed by "." or ")", a space, then the
question wording -- that numbered line is what delimits one question from
the next. An answer choice begins with a letter (A-Z) followed by "." or
")", a space, then the choice wording. A correct choice is marked with "*"
directly before its letter, with no space.

A "Type: X" declaration, when present, appears on its own line immediately
above the question number line -- it belongs to the question that follows
it, never to the one before it, and it starts a new question block on its
own (the question number line right after it is part of that same block,
not a fresh one). MC and TF need no declaration -- TF is recognized by its
choices being True/T followed by False/F, in that order; if False is listed
first it is an MC question instead, matching Respondus behavior. MR
(multiple response) is declared with "Type: MR" or "Type: MA" -- both are
treated the same way -- and is the only type where more than one choice may
be starred; multiple stars on an undeclared question are an MC question
with more than one correct answer, and are reported as an error.

Correct choices may instead be given in a trailing "Answers:" list, keyed by
question number, one entry per line, with no blank lines inside the list;
any text after the list is ignored. A TF answer in that list may be written
as True/T/A or False/F/B. An MR answer in that list may be written as
"B D", "B, D", or "B,D". If a question has no correct answer indicated by
either method, choice A is treated as correct, matching Respondus behavior.

Title:/Points: lines, feedback lines (starting with ~ or @), [img: ...] tags
and [HTML]...[/HTML] blocks are recognized and discarded without being
treated as question text or reported as an issue.

Parsing is lenient: every question that can be located is returned, whether
or not it's valid, so the caller can render a full preview and skip only
the invalid ones. The only case where nothing is returned for the whole
file is when no question could be located at all.
"""
import re
from typing import Literal, Optional

from pydantic import ValidationError
from app.parsers.common import ParsedQuestionBlock
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)

# Types that may be validly declared with a "Type: X" line. MC and TF are
# never declared -- they are always inferred -- so they are deliberately not
# included here.
_SUPPORTED_DECLARED_TYPES: frozenset[str] = frozenset({"MR"})

_QUESTION_START_RE = re.compile(r"^(\d+)[\.\)]\s+(.*)$")
_OPTION_RE = re.compile(r"^(\*)?([A-Za-z])[\.\)]\s+(.*)$")
_TYPE_DECL_RE = re.compile(r"^Type:\s*(\S+)\s*$", re.IGNORECASE)
_TITLE_RE = re.compile(r"^Title:", re.IGNORECASE)
_POINTS_RE = re.compile(r"^Points:", re.IGNORECASE)
_ANSWERS_HEADER_RE = re.compile(r"^Answers:\s*$", re.IGNORECASE)
_ANSWERS_ENTRY_RE = re.compile(r"^(\d+)[\.\)]\s+(.*)$")
_IMG_TAG_RE = re.compile(r"\[img:[^\]]*\]", re.IGNORECASE)
_HTML_BLOCK_RE = re.compile(r"\[HTML\].*?\[/HTML\]", re.IGNORECASE | re.DOTALL)

_TF_TRUE_VALUES = ("true", "t")
_TF_FALSE_VALUES = ("false", "f")
_ANSWER_LIST_TRUE_VALUES = ("true", "t", "a")
_ANSWER_LIST_FALSE_VALUES = ("false", "f", "b")


class _RawBlock:
    __slots__ = ("declared_type_raw", "first_row", "question_number", "wording", "rest_lines")

    def __init__(self, declared_type_raw, first_row, question_number, wording):
        self.declared_type_raw = declared_type_raw
        self.first_row = first_row
        self.question_number = question_number
        self.wording = wording
        self.rest_lines: list[tuple[int, str]] = []


def _strip_html_blocks(text: str) -> str:
    # Replaced with only the newlines the block contained, so stripping it
    # never shifts the line numbers of anything that follows.
    return _HTML_BLOCK_RE.sub(lambda match: "\n" * match.group(0).count("\n"), text)


def _is_tf_choice_set(options: list[tuple[str, str, bool]]) -> bool:
    if len(options) != 2:
        return False
    first_text = options[0][1].strip().lower()
    second_text = options[1][1].strip().lower()
    return first_text in _TF_TRUE_VALUES and second_text in _TF_FALSE_VALUES


def _resolve_correct_indices(
    q_type: str,
    labels: list[str],
    star_indices: list[int],
    answer_entry: Optional[str],
    question_number: int,
) -> tuple[Optional[list[int]], Optional[str]]:
    if star_indices:
        return star_indices, None

    if answer_entry is not None:
        if q_type == "TF":
            value = answer_entry.strip().lower()
            if value in _ANSWER_LIST_TRUE_VALUES:
                return [0], None
            if value in _ANSWER_LIST_FALSE_VALUES:
                return [1], None
            return None, (
                f"Answer for question {question_number} must be True/T/A or "
                "False/F/B"
            )

        if q_type == "MR":
            parts = [part for part in re.split(r"[,\s]+", answer_entry.strip()) if part]
            indices: list[int] = []
            for part in parts:
                letter = part.upper()
                if letter not in labels:
                    return None, (
                        f"Answer {letter} for question {question_number} does "
                        "not match any option"
                    )
                indices.append(labels.index(letter))
            if not indices:
                return [0], None
            return sorted(set(indices)), None

        letter = answer_entry.strip().upper()
        if letter not in labels:
            return None, (
                f"Answer {letter} for question {question_number} does not "
                "match any option"
            )
        return [labels.index(letter)], None

    # Neither method indicated a correct answer -- Respondus defaults to
    # treating choice A as correct.
    return [0], None


def _finalize_block(block: _RawBlock, difficulty: Literal["easy", "medium", "hard"], answer_entry: Optional[str]) -> ParsedQuestionBlock:
    issues: list[str] = []

    declared_type: Optional[str] = None
    if block.declared_type_raw is not None:
        raw_code = block.declared_type_raw
        normalized = "MR" if raw_code in ("MR", "MA") else raw_code
        if normalized not in _SUPPORTED_DECLARED_TYPES:
            return ParsedQuestionBlock(
                row=block.first_row,
                payload=None,
                source_meta=None,
                issues=[f"Unsupported question type ({raw_code})"],
            )
        declared_type = normalized

    question_text_parts: list[str] = [block.wording.strip()]

    options: list[tuple[str, str, bool]] = []
    seen_option = False

    for row, raw_line in block.rest_lines:
        line = raw_line.strip()
        if not line:
            continue
        if _TITLE_RE.match(line) or _POINTS_RE.match(line):
            continue
        if line.startswith("~") or line.startswith("@"):
            continue

        option_match = _OPTION_RE.match(line)
        if option_match:
            seen_option = True
            starred = option_match.group(1) == "*"
            label = option_match.group(2).upper()
            text = option_match.group(3).strip()
            options.append((label, text, starred))
            continue

        if not seen_option:
            question_text_parts.append(line)
            continue

        issues.append(f"Unexpected content in question block (line {row})")

    question_text = " ".join(part for part in question_text_parts if part).strip()
    if not question_text:
        issues.append("Missing question text")

    if len(options) < 2:
        issues.append("At least two answer options are required")

    labels = [label for label, _, _ in options]
    if len(set(labels)) != len(labels):
        issues.append("Duplicate answer option label")

    for label, text, _ in options:
        if not text:
            issues.append(f"Empty option text for option {label}")

    star_indices = [index for index, (_, _, starred) in enumerate(options) if starred]
    if len(star_indices) > 1 and declared_type != "MR":
        issues.append(
            "Multiple correct answers marked with * for a question not "
            "declared Type: MR"
        )

    if declared_type == "MR":
        q_type = "MR"
    elif _is_tf_choice_set(options):
        q_type = "TF"
    else:
        q_type = "MC"

    if issues:
        return ParsedQuestionBlock(row=block.first_row, payload=None, source_meta=None, issues=issues)

    correct_indices, resolve_issue = _resolve_correct_indices(
        q_type, labels, star_indices, answer_entry, block.question_number
    )
    if resolve_issue:
        return ParsedQuestionBlock(
            row=block.first_row, payload=None, source_meta=None, issues=[resolve_issue]
        )

    payload_data = {
        "question_text": question_text,
        "difficulty": difficulty,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "answer_options": [AnswerOptionCreate(option_text=text) for _, text, _ in options],
        "correct_option_indices": correct_indices,
    }

    try:
        payload = QuestionCreate.model_validate(payload_data)
    except ValidationError as exc:
        return ParsedQuestionBlock(
            row=block.first_row, payload=None, source_meta=None, issues=[exc.errors()[0]["msg"]]
        )

    source_meta = {
        "source_label": "Respondus",
        "source_exam_name": None,
        "source_year": None,
        "notes": f"Imported from Respondus file. Question starts on line {block.first_row}.",
    }

    return ParsedQuestionBlock(row=block.first_row, payload=payload, source_meta=source_meta, issues=[])


def _parse_answers_section(answer_lines: list[str]) -> dict[int, str]:
    answers_map: dict[int, str] = {}
    for raw_line in answer_lines:
        if not raw_line.strip():
            break
        match = _ANSWERS_ENTRY_RE.match(raw_line.strip())
        if not match:
            break
        answers_map[int(match.group(1))] = match.group(2).strip()
    return answers_map


def _build_raw_blocks(body_lines: list[str]) -> list[_RawBlock]:
    raw_blocks: list[_RawBlock] = []
    current: Optional[_RawBlock] = None
    pending_type_raw: Optional[str] = None
    pending_type_row: Optional[int] = None

    for offset, raw_line in enumerate(body_lines, start=1):
        stripped = raw_line.strip()

        type_match = _TYPE_DECL_RE.match(stripped) if stripped else None
        if type_match:
            # A "Type:" line always starts a new question block -- it is
            # never trailing content of whatever came before it.
            if current is not None:
                raw_blocks.append(current)
                current = None
            pending_type_raw = type_match.group(1).upper()
            pending_type_row = offset
            continue

        num_match = _QUESTION_START_RE.match(stripped) if stripped else None
        if num_match:
            if current is not None:
                raw_blocks.append(current)
            current = _RawBlock(
                declared_type_raw=pending_type_raw,
                first_row=pending_type_row if pending_type_raw is not None else offset,
                question_number=int(num_match.group(1)),
                wording=num_match.group(2),
            )
            pending_type_raw = None
            pending_type_row = None
            continue

        if current is not None:
            current.rest_lines.append((offset, raw_line))
        # Stray content before any block has started (or between a "Type:"
        # line and its question number line) is ignored, same as content
        # before the first question in a file with no declarations at all.

    if current is not None:
        raw_blocks.append(current)

    return raw_blocks


def parse_question_respondus(
    content: bytes,
    difficulties: dict[int, Literal["easy", "medium", "hard"]],
) -> tuple[list[ParsedQuestionBlock], list[QuestionImportRowError]]:
    """Returns (blocks, file_errors).

    Like AIKEN and Blackboard, Respondus has no per-question difficulty
    field, so the caller resolves one per question ahead of time and passes
    it here as `difficulties`, keyed by each question's 1-based position
    among ALL located questions (valid or not). A question with no entry in
    the map falls back to "medium" defensively.

    file_errors is only non-empty for whole-file problems (not valid UTF-8,
    empty, or no question could be located at all) -- in every other case
    every located question, valid or not, is returned in blocks.
    """
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return [], [QuestionImportRowError(row=1, message="Respondus file is not valid UTF-8")]

    text = _strip_html_blocks(text)
    text = _IMG_TAG_RE.sub("", text)

    if not text.strip():
        return [], [QuestionImportRowError(row=1, message="Respondus file is empty")]

    lines = text.splitlines()

    answers_header_index = None
    for index, raw_line in enumerate(lines):
        if _ANSWERS_HEADER_RE.match(raw_line.strip()):
            answers_header_index = index
            break

    if answers_header_index is not None:
        body_lines = lines[:answers_header_index]
        answers_map = _parse_answers_section(lines[answers_header_index + 1 :])
    else:
        body_lines = lines
        answers_map = {}

    raw_blocks = _build_raw_blocks(body_lines)

    if not raw_blocks:
        return [], [QuestionImportRowError(row=1, message="Respondus file has no question rows")]

    blocks = [
        _finalize_block(
            block,
            difficulties.get(position, "medium"),
            answers_map.get(block.question_number),
        )
        for position, block in enumerate(raw_blocks, start=1)
    ]
    return blocks, []

"""
Shared dispatch layer for non-CSV question-import formats (AIKEN,
Blackboard, and Respondus text/.rtf/.docx), used by both the question-bank
creation import (app.routers.question_banks) and the append-to-existing-bank
import (app.routers.questions).

`.csv` is deliberately out of scope here: the two endpoints each attach a
different meaning to a `.csv` upload (Respondus CSV for bank creation vs. the
labels-column CSV for appending to an existing bank), so each router keeps
its own `.csv` branch local rather than routing it through this module.

This module sits above app.parsers.common and the individual format parsers
(question_aiken, question_blackboard, question_respondus, respondus_binary),
all of which import from app.parsers.common but never from each other or
from this module -- keeping the import graph acyclic.
"""
import json
from typing import Literal, Optional

from fastapi import HTTPException

from app.parsers.common import ParsedQuestionBlock, UNKNOWN_FORMAT_MESSAGE, detect_import_format
from app.parsers.question_aiken import parse_question_aiken
from app.parsers.question_blackboard import parse_question_blackboard
from app.parsers.question_respondus import parse_question_respondus
from app.parsers.respondus_binary import (
    DOC_UNSUPPORTED_MESSAGE,
    extract_docx_text,
    extract_rtf_text,
    renumber_blocks_by_position,
)
from app.schemas.questions import QuestionImportRowError

# Mirrors MAX_IMPORT_FILE_SIZE_BYTES / MAX_IMPORT_QUESTION_BLOCKS in
# frontend/src/utils/aikenParser.js -- keep both in sync.
MAX_IMPORT_FILE_SIZE_BYTES = 2 * 1024 * 1024
MAX_IMPORT_QUESTION_BLOCKS = 500

_DIFFICULTY_VALUES = ("easy", "medium", "hard")
MANUAL_FORMAT_VALUES = ("aiken", "blackboard", "respondus")


def extension_of(filename: Optional[str]) -> str:
    if not filename or "." not in filename:
        return ""
    return filename.rsplit(".", 1)[-1].lower()


def parse_difficulties_field(raw: str) -> dict[int, Literal["easy", "medium", "hard"]]:
    """Parses the `difficulties` form field: a JSON object mapping each
    question block's 1-based position (as a string key) to its difficulty,
    e.g. {"1": "easy", "2": "medium"}."""
    try:
        parsed = json.loads(raw)
    except (json.JSONDecodeError, TypeError) as exc:
        raise HTTPException(
            status_code=400, detail="difficulties must be a JSON object"
        ) from exc

    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="difficulties must be a JSON object")

    result: dict[int, Literal["easy", "medium", "hard"]] = {}
    for key, value in parsed.items():
        try:
            position = int(key)
        except (TypeError, ValueError) as exc:
            raise HTTPException(
                status_code=400, detail="difficulties keys must be integers"
            ) from exc
        if value not in _DIFFICULTY_VALUES:
            raise HTTPException(
                status_code=400, detail="difficulties values must be easy, medium, or hard"
            )
        result[position] = value

    return result


def parse_skip_positions_field(raw: Optional[str]) -> set[int]:
    """Parses the `skip_positions` form field: a JSON array of 1-based question
    positions the caller has chosen not to import, e.g. [2, 5].

    Positions are the same ones `difficulties` is keyed by and that
    QuestionImportSkipped.question_number reports back, so a client can point
    at a row it saw in its preview. Positions that do not exist in the file
    are ignored rather than rejected -- the caller asked for that row not to
    be imported, and it will not be.
    """
    if raw is None:
        return set()

    try:
        parsed = json.loads(raw)
    except (json.JSONDecodeError, TypeError) as exc:
        raise HTTPException(
            status_code=400, detail="skip_positions must be a JSON array"
        ) from exc

    if not isinstance(parsed, list):
        raise HTTPException(status_code=400, detail="skip_positions must be a JSON array")

    positions: set[int] = set()
    for value in parsed:
        # Guard bool first: it is an int subclass, so True would slip through
        # as position 1 and silently drop a question the caller never named.
        if isinstance(value, bool) or not isinstance(value, int):
            raise HTTPException(
                status_code=400, detail="skip_positions entries must be integers"
            )
        positions.add(value)

    return positions


def dispatch_non_csv_import(
    content: bytes,
    extension: str,
    manual_format: Optional[str],
    difficulties: dict[int, Literal["easy", "medium", "hard"]],
) -> tuple[list[ParsedQuestionBlock], list[QuestionImportRowError], list[QuestionImportRowError]]:
    """Dispatches a non-.csv question-import upload to the correct parser
    based on `extension` first (.doc/.rtf/.docx), falling back to a manual
    `format` override or content-based detection (see detect_import_format)
    for any other extension, including .txt.

    Precondition: `extension` must not be "csv" -- each endpoint's .csv
    format differs and stays caller-local, not shared here.

    Returns (blocks, file_errors, file_warnings). `.doc` uploads, unreadable
    RTF/DOCX files, and undetectable content all come back as a single
    row=1 QuestionImportRowError in file_errors instead of raising or
    short-circuiting, so callers can apply one uniform "if file_errors:
    reject" check regardless of which format matched.
    """
    if extension == "doc":
        return [], [QuestionImportRowError(row=1, message=DOC_UNSUPPORTED_MESSAGE)], []

    if extension in ("rtf", "docx"):
        try:
            extracted_text = (
                extract_rtf_text(content) if extension == "rtf" else extract_docx_text(content)
            )
        except Exception as exc:
            return (
                [],
                [
                    QuestionImportRowError(
                        row=1, message=f"Could not read {extension.upper()} file: {exc}"
                    )
                ],
                [],
            )
        blocks, file_errors, file_warnings = parse_question_respondus(
            extracted_text.encode("utf-8"), difficulties
        )
        if not file_errors:
            blocks = renumber_blocks_by_position(blocks)
        return blocks, file_errors, file_warnings

    if manual_format is not None:
        normalized_manual_format = manual_format.strip().lower()
        if normalized_manual_format not in MANUAL_FORMAT_VALUES:
            raise HTTPException(
                status_code=400,
                detail="format must be aiken, blackboard, or respondus",
            )
        detected_format = normalized_manual_format
    else:
        detected_format = detect_import_format(content)

    if detected_format == "blackboard":
        blocks, file_errors = parse_question_blackboard(content, difficulties)
        return blocks, file_errors, []
    if detected_format == "respondus":
        return parse_question_respondus(content, difficulties)
    if detected_format == "unknown":
        # An empty file has no signal for any format -- there's nothing to
        # disambiguate, so say so directly rather than asking the user to
        # pick a format that can't change the outcome.
        message = "File is empty" if not content.strip() else UNKNOWN_FORMAT_MESSAGE
        return [], [QuestionImportRowError(row=1, message=message)], []

    blocks, file_errors = parse_question_aiken(content, difficulties)
    return blocks, file_errors, []

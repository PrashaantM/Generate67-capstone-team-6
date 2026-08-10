"""
Respondus CSV parser for question bank import.

Columns, in this fixed order (no header row): Type, Title/ID, Points,
Question Wording, Correct Answer, Choice 1 through Choice 10, Feedback 1
through Feedback 10, Topic, Difficulty Level, and Meta 1 through Meta 4.
Title/ID and Topic/Difficulty Level/Meta 1-4 are still discarded without
validation; Points and Feedback N (paired positionally with Choice N) are
read the same way build_respondus_csv writes them. This format has no
column for general (~/@) feedback -- only per-choice feedback survives,
matching the real Respondus CSV layout.

Type codes differ from the text format: MC, TF, MR, FB, ES. MC, TF, MR,
and FB (fill in the blank → short_answer) are supported here. ES (essay),
and any other/unrecognized code, are skipped and reported as unsupported.

Correct Answer format depends on the type:
    MC   a single number 1-10 or letter A-J (case-insensitive)
    TF   1/A for true, 2/B for false; the words true/false are also accepted
    MR   a list of numbers or letters, comma- or space-separated, with an
         acceptable trailing separator
    FB   free-text accepted answer(s); Choice columns are ignored. Multiple
         synonyms may be separated by commas or semicolons.

Blank lines between records are ignored entirely -- they produce no row at
all, unlike Blackboard's line-per-record format.

Line numbers are not meaningful for a CSV file, so `row` on each returned
block holds the question's 1-based position among all located records
(blank lines excluded), not a file line number.

Parsing is lenient: every record that can be located is returned, whether
or not it's valid, so the caller can render a full preview and skip only
the invalid ones. The only case where nothing is returned for the whole
file is when no record could be located at all.
"""
import csv
import io
import math
import re
from typing import Literal, Optional

from pydantic import ValidationError
from app.parsers.common import ParsedQuestionBlock, decode_import_text
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)

_SUPPORTED_TYPES = ("MC", "TF", "MR", "FB")
_CHOICE_COUNT = 10
_FEEDBACK_COUNT = 10


def _parse_points_field(raw: str) -> tuple[Optional[float], Optional[str]]:
    """Returns (points, warning). A blank field is fine (no points set); a
    non-blank field that isn't a valid non-negative number is ignored with
    a warning rather than invalidating the whole row, matching how a
    malformed "Points:" line is handled in the text format.

    float() accepts "inf"/"Infinity"/"nan" (any case) without raising, so
    those need an explicit finite check -- otherwise "Infinity" both skips
    the value < 0 guard below (inf is not negative) and passes Pydantic's
    ge=0 on QuestionCreate.points (inf >= 0 is also true), reaching the
    database as a value the points NUMERIC(6,2) column cannot represent
    and raising an unhandled asyncpg.NumericValueOutOfRangeError instead of
    the graceful per-row warning this function promises."""
    stripped = raw.strip()
    if not stripped:
        return None, None
    try:
        value = float(stripped)
    except ValueError:
        return None, f"Points {raw!r} is not a valid number and was ignored"
    if not math.isfinite(value):
        return None, f"Points {raw!r} is not a valid number and was ignored"
    if value < 0:
        return None, f"Points {raw!r} must be zero or greater and was ignored"
    return value, None


def _letter_or_number_to_index(token: str, option_count: int) -> Optional[int]:
    token = token.strip()
    if not token:
        return None
    if token.isdigit():
        number = int(token)
        if 1 <= number <= option_count:
            return number - 1
        return None
    if len(token) == 1 and token.isalpha():
        index = ord(token.upper()) - ord("A")
        if 0 <= index < option_count:
            return index
        return None
    return None


def _extract_choices(raw_choices: list[str]) -> tuple[list[str], Optional[str]]:
    options: list[str] = []
    encountered_gap = False

    for raw_value in raw_choices:
        value = raw_value.strip()
        if not value:
            encountered_gap = True
            continue
        if encountered_gap:
            return [], "Answer option columns must be contiguous without blank columns"
        options.append(value)

    if not options:
        return [], "Missing required field: Choice 1"

    return options, None


def _resolve_mc_answer(correct_raw: str, option_count: int) -> tuple[Optional[list[int]], Optional[str]]:
    index = _letter_or_number_to_index(correct_raw, option_count)
    if index is None:
        return None, f"Correct answer {correct_raw!r} does not match any option"
    return [index], None


def _resolve_tf_answer(correct_raw: str) -> tuple[Optional[list[int]], Optional[str]]:
    value = correct_raw.strip().lower()
    if value in ("1", "a", "true"):
        return [0], None
    if value in ("2", "b", "false"):
        return [1], None
    return None, "TF answer must be 1/A/true or 2/B/false"


def _resolve_mr_answer(correct_raw: str, option_count: int) -> tuple[Optional[list[int]], Optional[str]]:
    tokens = [token for token in re.split(r"[,\s]+", correct_raw.strip()) if token]
    if not tokens:
        return None, "Missing required field: Correct Answer"

    indices: list[int] = []
    for token in tokens:
        index = _letter_or_number_to_index(token, option_count)
        if index is None:
            return None, f"Correct answer {token!r} does not match any option"
        indices.append(index)

    return sorted(set(indices)), None


def _finalize_record(
    position: int,
    fields: list[str],
    difficulty: Literal["easy", "medium", "hard"],
) -> ParsedQuestionBlock:
    type_code = fields[0].strip().upper() if len(fields) > 0 else ""
    points_raw = fields[2] if len(fields) > 2 else ""
    question_text = fields[3].strip() if len(fields) > 3 else ""
    correct_raw = fields[4].strip() if len(fields) > 4 else ""
    raw_choices = [
        fields[5 + i].strip() if len(fields) > 5 + i else "" for i in range(_CHOICE_COUNT)
    ]
    raw_feedbacks = [
        fields[5 + _CHOICE_COUNT + i].strip() if len(fields) > 5 + _CHOICE_COUNT + i else ""
        for i in range(_FEEDBACK_COUNT)
    ]

    points, points_warning = _parse_points_field(points_raw)
    warnings = [points_warning] if points_warning else []

    if type_code not in _SUPPORTED_TYPES:
        return ParsedQuestionBlock(
            row=position,
            payload=None,
            source_meta=None,
            issues=[f"Unsupported question type ({type_code})"],
        )

    issues: list[str] = []
    if not question_text:
        issues.append("Missing required field: Question Wording")

    if type_code == "FB":
        if issues:
            return ParsedQuestionBlock(
                row=position, payload=None, source_meta=None, issues=issues
            )
        accepted_texts = [
            part.strip()
            for part in re.split(r"[,;]+", correct_raw)
            if part.strip()
        ]
        if not accepted_texts:
            return ParsedQuestionBlock(
                row=position,
                payload=None,
                source_meta=None,
                issues=["FB requires at least one accepted answer in Correct Answer"],
            )
        from app.schemas.questions import AcceptedAnswerCreate

        payload_data = {
            "question_text": question_text,
            "difficulty": difficulty,
            "topic": None,
            "learning_outcome": None,
            "status": "active",
            "question_type": "short_answer",
            "answer_options": [],
            "correct_option_indices": [],
            "accepted_answers": [
                AcceptedAnswerCreate(answer_text=text).model_dump()
                for text in accepted_texts
            ],
            "points": points,
        }
        try:
            payload = QuestionCreate.model_validate(payload_data)
        except ValidationError as exc:
            return ParsedQuestionBlock(
                row=position,
                payload=None,
                source_meta=None,
                issues=[exc.errors()[0]["msg"]],
            )
        source_meta = {
            "source_label": "Respondus",
            "source_exam_name": None,
            "source_year": None,
            "notes": (
                f"Imported from Respondus CSV file (FB). "
                f"This is question {position}."
            ),
        }
        return ParsedQuestionBlock(
            row=position,
            payload=payload,
            source_meta=source_meta,
            issues=[],
            warnings=warnings,
        )

    if type_code == "TF":
        options = ["True", "False"]
    else:
        options, choice_error = _extract_choices(raw_choices)
        if choice_error:
            issues.append(choice_error)
        elif len(options) < 2:
            issues.append("At least two answer options are required")

    if issues:
        return ParsedQuestionBlock(row=position, payload=None, source_meta=None, issues=issues)

    if type_code == "MC":
        correct_indices, answer_error = _resolve_mc_answer(correct_raw, len(options))
        stored_type = "mc"
    elif type_code == "TF":
        correct_indices, answer_error = _resolve_tf_answer(correct_raw)
        stored_type = "tf"
    else:
        correct_indices, answer_error = _resolve_mr_answer(correct_raw, len(options))
        stored_type = "ma"

    if answer_error:
        return ParsedQuestionBlock(row=position, payload=None, source_meta=None, issues=[answer_error])

    if stored_type == "ma" and len(correct_indices) < 2:
        return ParsedQuestionBlock(
            row=position,
            payload=None,
            source_meta=None,
            issues=["MR requires at least two correct answers"],
        )

    option_feedbacks = raw_feedbacks[: len(options)]
    payload_data = {
        "question_text": question_text,
        "difficulty": difficulty,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "question_type": stored_type,
        "answer_options": [
            AnswerOptionCreate(option_text=text, feedback=feedback or None)
            for text, feedback in zip(options, option_feedbacks)
        ],
        "correct_option_indices": correct_indices,
        "points": points,
    }

    try:
        payload = QuestionCreate.model_validate(payload_data)
    except ValidationError as exc:
        return ParsedQuestionBlock(
            row=position, payload=None, source_meta=None, issues=[exc.errors()[0]["msg"]]
        )

    source_meta = {
        "source_label": "Respondus",
        "source_exam_name": None,
        "source_year": None,
        "notes": f"Imported from Respondus CSV file. This is question {position}.",
    }

    return ParsedQuestionBlock(
        row=position,
        payload=payload,
        source_meta=source_meta,
        issues=[],
        warnings=warnings,
    )


def parse_question_respondus_csv(
    content: bytes,
    difficulties: dict[int, Literal["easy", "medium", "hard"]],
) -> tuple[list[ParsedQuestionBlock], list[QuestionImportRowError]]:
    """Returns (blocks, file_errors).

    Like the other formats, Respondus CSV has no per-question difficulty
    field, so the caller resolves one per record ahead of time and passes it
    here as `difficulties`, keyed by each record's 1-based position among
    ALL located records (blank lines excluded, valid or not). A record with
    no entry in the map falls back to "medium" defensively.

    file_errors is only non-empty for whole-file problems (empty, invalid
    CSV structure, or no record could be located at all) -- in every other
    case every located record, valid or not, is returned in blocks.
    """
    text = decode_import_text(content)

    if not text.strip():
        return [], [QuestionImportRowError(row=1, message="Respondus CSV file is empty")]

    try:
        rows = list(csv.reader(io.StringIO(text)))
    except csv.Error as exc:
        return [], [
            QuestionImportRowError(row=1, message=f"Invalid CSV structure: {exc}")
        ]

    records = [row for row in rows if any(cell.strip() for cell in row)]

    if not records:
        return [], [QuestionImportRowError(row=1, message="Respondus CSV file has no question rows")]

    blocks = [
        _finalize_record(position, fields, difficulties.get(position, "medium"))
        for position, fields in enumerate(records, start=1)
    ]
    return blocks, []

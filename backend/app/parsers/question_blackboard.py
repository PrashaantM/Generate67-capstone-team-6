"""
Blackboard tab-delimited parser for question bank import.

One question per line. Fields are separated by TAB characters. The first
field is the question type code.

    MC   Multiple Choice, exactly one correct option
         MC <TAB> question text <TAB> option <TAB> correct/incorrect ...
    MA   Multiple Answer, one or more correct options
         same structure as MC
    TF   True/False
         TF <TAB> question text <TAB> true/false

Any other type code (ESS, MAT, ORD, NUM, OP, or an
unrecognized code) is skipped and reported as unsupported.
FIB / FIB_PLUS / SR are supported as cloze / short_answer (FR3.5).

Unlike AIKEN, Blackboard has no blank-line block separator — one line is
always one question. A blank line between records is not valid Blackboard
and is not silently skipped: it is parsed like any other line (yielding an
empty type code) and reported as an unsupported-type row, same as any other
malformed line.

Parsing is lenient: every line that could be located is returned, whether or
not it's valid, so the caller can render a full preview and skip only the
invalid ones. The only case where nothing is returned for the whole file is
when no question line could be located at all.
"""
from typing import Literal

from pydantic import ValidationError
from app.parsers.common import ParsedQuestionBlock, decode_import_text
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)

_SUPPORTED_TYPES = ("MC", "MA", "TF", "FIB", "FIB_PLUS", "SR")

_MALFORMED_LINE = "Malformed line: fewer fields than the type requires"


def _finalize_mc_ma(
    type_code: str,
    fields: list[str],
    row: int,
    difficulty: Literal["easy", "medium", "hard"],
) -> ParsedQuestionBlock:
    issues: list[str] = []

    question_text = fields[1].strip() if len(fields) > 1 else ""
    if len(fields) < 2:
        issues.append(_MALFORMED_LINE)
    elif not question_text:
        issues.append("Missing question text")

    trailing = fields[2:]
    if len(trailing) < 4 or len(trailing) % 2 != 0:
        issues.append(_MALFORMED_LINE)

    options: list[tuple[str, bool]] = []
    for index in range(len(trailing) // 2):
        option_text = trailing[2 * index].strip()
        flag_raw = trailing[2 * index + 1].strip()
        flag = flag_raw.lower()

        if not option_text:
            issues.append(f"Empty option text (option {index + 1})")
            continue
        if flag not in ("correct", "incorrect"):
            issues.append(
                f"Expected 'correct' or 'incorrect' for option {index + 1}, "
                f"got '{flag_raw}'"
            )
            continue
        options.append((option_text, flag == "correct"))

    if len(options) < 2:
        issues.append("At least two answer options are required")

    correct_count = sum(1 for _, is_correct in options if is_correct)
    if type_code == "MC" and correct_count != 1:
        issues.append("MC must have exactly one option marked correct")
    if type_code == "MA" and correct_count < 2:
        issues.append("MA must have at least two options marked correct")

    if issues:
        return ParsedQuestionBlock(row=row, payload=None, source_meta=None, issues=issues)

    payload_data = {
        "question_text": question_text,
        "difficulty": difficulty,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "question_type": "ma" if type_code == "MA" else "mc",
        "answer_options": [AnswerOptionCreate(option_text=text) for text, _ in options],
        "correct_option_indices": [
            index for index, (_, is_correct) in enumerate(options) if is_correct
        ],
    }

    return _build_block(payload_data, row)


def _finalize_tf(
    fields: list[str],
    row: int,
    difficulty: Literal["easy", "medium", "hard"],
) -> ParsedQuestionBlock:
    issues: list[str] = []

    question_text = fields[1].strip() if len(fields) > 1 else ""
    if len(fields) < 3:
        issues.append(_MALFORMED_LINE)
    elif not question_text:
        issues.append("Missing question text")

    answer_raw = fields[2].strip().lower() if len(fields) > 2 else ""
    if len(fields) > 2 and answer_raw not in ("true", "false"):
        issues.append("TF answer must be true or false")

    if issues:
        return ParsedQuestionBlock(row=row, payload=None, source_meta=None, issues=issues)

    payload_data = {
        "question_text": question_text,
        "difficulty": difficulty,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "question_type": "tf",
        "answer_options": [
            AnswerOptionCreate(option_text="True"),
            AnswerOptionCreate(option_text="False"),
        ],
        "correct_option_indices": [0 if answer_raw == "true" else 1],
    }

    return _build_block(payload_data, row)


def _build_block(payload_data: dict[str, object], row: int) -> ParsedQuestionBlock:
    try:
        payload = QuestionCreate.model_validate(payload_data)
    except ValidationError as exc:
        return ParsedQuestionBlock(
            row=row, payload=None, source_meta=None, issues=[exc.errors()[0]["msg"]]
        )

    source_meta = {
        "source_label": "Blackboard",
        "source_exam_name": None,
        "source_year": None,
        "notes": f"Imported from Blackboard file. Question is on line {row}.",
    }

    return ParsedQuestionBlock(row=row, payload=payload, source_meta=source_meta, issues=[])


def _finalize_fill_in(
    type_code: str,
    fields: list[str],
    row: int,
    difficulty: Literal["easy", "medium", "hard"],
) -> ParsedQuestionBlock:
    """Blackboard FIB / FIB_PLUS / SR → short_answer or cloze (FR3.5)."""
    from app.schemas.questions import AcceptedAnswerCreate

    issues: list[str] = []
    question_text = fields[1].strip() if len(fields) > 1 else ""
    if not question_text:
        issues.append("Missing question text")

    accepted: list[AcceptedAnswerCreate] = []

    if type_code == "FIB_PLUS":
        i = 2
        current_key: str | None = None
        while i < len(fields):
            cell = fields[i].strip()
            if cell == "":
                current_key = None
                i += 1
                continue
            if current_key is None:
                current_key = cell
                i += 1
                continue
            accepted.append(
                AcceptedAnswerCreate(answer_text=cell, blank_key=current_key)
            )
            i += 1
        if not accepted:
            issues.append("FIB_PLUS requires at least one accepted answer")
        qtype = "cloze"
    else:
        answers = [f.strip() for f in fields[2:] if f.strip()]
        if not answers:
            issues.append(f"{type_code} requires at least one accepted answer")
        for text in answers:
            accepted.append(AcceptedAnswerCreate(answer_text=text, blank_key=None))
        qtype = "cloze" if type_code == "FIB" else "short_answer"

    if issues:
        return ParsedQuestionBlock(row=row, payload=None, source_meta=None, issues=issues)

    payload_data = {
        "question_text": question_text,
        "difficulty": difficulty,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "question_type": qtype,
        "answer_options": [],
        "correct_option_indices": [],
        "accepted_answers": [a.model_dump() for a in accepted],
    }
    return _build_block(payload_data, row)


def _finalize_line(
    line: str,
    row: int,
    difficulty: Literal["easy", "medium", "hard"],
) -> ParsedQuestionBlock:
    fields = line.split("\t")
    type_code = fields[0].strip().upper()

    if type_code not in _SUPPORTED_TYPES:
        return ParsedQuestionBlock(
            row=row,
            payload=None,
            source_meta=None,
            issues=[f"Unsupported question type ({type_code})"],
        )

    if type_code == "TF":
        return _finalize_tf(fields, row, difficulty)

    if type_code in ("FIB", "FIB_PLUS", "SR"):
        return _finalize_fill_in(type_code, fields, row, difficulty)

    return _finalize_mc_ma(type_code, fields, row, difficulty)


def parse_question_blackboard(
    content: bytes,
    difficulties: dict[int, Literal["easy", "medium", "hard"]],
) -> tuple[list[ParsedQuestionBlock], list[QuestionImportRowError]]:
    """Returns (blocks, file_errors).

    Like AIKEN, Blackboard's format has no per-question difficulty field, so
    the caller resolves one per line ahead of time and passes it here as
    `difficulties`, keyed by each line's 1-based file line number — every
    file line becomes exactly one row here, including blank lines (see the
    module docstring). A line with no entry in the map falls back to
    "medium" defensively.

    file_errors is only non-empty for whole-file problems (empty, or no
    question line could be located at all) — in every other case every
    line, valid or not, is returned in blocks.
    """
    text = decode_import_text(content)

    if not text.strip():
        return [], [QuestionImportRowError(row=1, message="Blackboard file is empty")]

    lines = text.splitlines()
    blocks = [
        _finalize_line(line, row, difficulties.get(row, "medium"))
        for row, line in enumerate(lines, start=1)
    ]

    if not blocks:
        return [], [QuestionImportRowError(row=1, message="Blackboard file has no question rows")]

    return blocks, []

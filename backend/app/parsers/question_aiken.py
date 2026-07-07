"""
AIKEN parser for question import.

Expected format:

Question text
A. First option
B. Second option
C. Third option
D. Fourth option
ANSWER: B

Metadata support:
- AIKEN does not officially include topic/difficulty/outcome metadata.
- Correct answers and option labels are preserved.
"""

import re

from pydantic import ValidationError

from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)


_OPTION_RE = re.compile(r"^([A-Z])[\.\)]\s+(.+)$")
_ANSWER_RE = re.compile(r"^ANSWER:\s*([A-Z])\s*$", re.IGNORECASE)


def _build_question(
    question_text: str,
    options: list[tuple[str, str]],
    answer_label: str,
    row_number: int,
):
    if not question_text.strip():
        return None, None, "Missing question text"

    if len(options) < 2:
        return None, None, "At least two answer options are required"

    labels = [label for label, _ in options]

    if answer_label not in labels:
        return None, None, f"Correct answer {answer_label} does not match any option"

    if len(set(labels)) != len(labels):
        return None, None, "Duplicate answer option label"

    expected_labels = [chr(ord("A") + index) for index in range(len(options))]
    if labels != expected_labels:
        return None, None, "AIKEN options must use sequential labels starting at A"

    payload_data = {
        "question_text": question_text.strip(),
        "difficulty": None,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "answer_options": [
            AnswerOptionCreate(option_text=option_text)
            for _, option_text in options
        ],
        "correct_option_indices": [labels.index(answer_label)],
    }

    try:
        payload = QuestionCreate.model_validate(payload_data)
    except ValidationError as exc:
        return None, None, exc.errors()[0]["msg"]

    source_meta = {
        "source_label": "AIKEN",
        "source_exam_name": None,
        "source_year": None,
        "notes": f"Imported from AIKEN file. Question starts on line {row_number}.",
    }

    return payload, source_meta, None


def parse_question_aiken(
    content: bytes,
):
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return [], [QuestionImportRowError(row=1, message="AIKEN file is not valid UTF-8")]

    if not text.strip():
        return [], [QuestionImportRowError(row=1, message="AIKEN file is empty")]

    lines = text.splitlines()
    parsed_rows = []
    errors = []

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

            if not options:
                errors.append(
                    QuestionImportRowError(
                        row=index,
                        message="ANSWER line found without any answer options",
                    )
                )
                question_text_parts = []
                options = []
                start_row = index + 1
                continue

            payload, source_meta, error = _build_question(
                " ".join(question_text_parts),
                options,
                answer_label,
                start_row,
            )

            if error:
                errors.append(QuestionImportRowError(row=index, message=error))
            else:
                parsed_rows.append((start_row, payload, source_meta))

            question_text_parts = []
            options = []
            start_row = index + 1
            continue

        if option_match:
            options.append(
                (
                    option_match.group(1).upper(),
                    option_match.group(2).strip(),
                )
            )
            continue

        if options:
            errors.append(
                QuestionImportRowError(
                    row=index,
                    message="Unexpected text after answer options. Missing ANSWER line?",
                )
            )
            question_text_parts = []
            options = []
            start_row = index + 1
            continue

        if not question_text_parts:
            start_row = index

        question_text_parts.append(line)

    if question_text_parts or options:
        errors.append(
            QuestionImportRowError(
                row=start_row,
                message="Incomplete AIKEN question. Missing ANSWER line?",
            )
        )

    if not parsed_rows and not errors:
        errors.append(
            QuestionImportRowError(row=1, message="AIKEN file has no question rows")
        )

    return parsed_rows, errors

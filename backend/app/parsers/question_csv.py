"""
CSV parser for Feature 9: Question Import.

Expected columns (case-insensitive headers):
    prompt, option_a, option_b, correct, difficulty
Optional:
    option_c .. option_z, topic, labels, learning_outcome, status,
    source_label, source_exam_name, source_year, notes

`topic` is the legacy free-text topic, written straight to question.topic.

`labels` is a semicolon-separated list of reusable label names (e.g.
"Algebra; Word Problems"). Names are trimmed and matched case-insensitively
against existing course labels; unmatched names are created. Resolving the
names to label rows requires a DB connection, so this parser only extracts
the trimmed name list -- the caller (see app.routers.questions.import_questions)
is responsible for reuse-or-create + assignment via app.services.question_labels.
`topic` and `labels` are independent columns, both optional and both honored,
until the frontend cuts over to labels-only.
"""
import csv
import io

from pydantic import ValidationError
from app.parsers.common import decode_import_text
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)

_MAX_LABEL_NAME_LENGTH = 100  # matches question_label.name VARCHAR(100) / QuestionLabelCreate

_REQUIRED_COLUMNS = ("prompt", "option_a", "option_b", "correct", "difficulty")
_OPTION_COLUMNS = tuple(f"option_{chr(ord('a') + i)}" for i in range(26))
_OPTIONAL_COLUMNS = (
    "topic",
    "labels",
    "learning_outcome",
    "status",
    "source_label",
    "source_exam_name",
    "source_year",
    "notes",
)
_ALL_KNOWN_COLUMNS = _REQUIRED_COLUMNS + _OPTION_COLUMNS[2:] + _OPTIONAL_COLUMNS


def _parse_correct(correct: str, option_count: int) -> list[int]:
    labels = [part.strip().upper() for part in correct.split(",") if part.strip()]
    if not labels:
        raise ValueError("Missing correct answer")

    indices: list[int] = []
    for label in labels:
        if len(label) != 1 or not label.isalpha():
            raise ValueError(f"Invalid correct answer: {label}")

        index = ord(label) - ord("A")
        if index < 0 or index >= option_count:
            raise ValueError(f"Correct answer {label} does not match any option")
        indices.append(index)

    if len(set(indices)) != len(indices):
        raise ValueError("correct must not contain duplicate answers")

    return sorted(indices)


def _extract_options(row: dict[str, str]) -> tuple[list[str], str | None]:
    options: list[str] = []
    encountered_gap = False

    for column in _OPTION_COLUMNS:
        if column not in row:
            if column in ("option_a", "option_b"):
                return [], f"Missing required field: {column}"
            encountered_gap = True
            continue

        value = row[column].strip()

        if column in ("option_a", "option_b") and not value:
            return [], f"Missing required field: {column}"

        if not value:
            encountered_gap = True
            continue

        if encountered_gap:
            return [], (
                "Answer option columns must be contiguous without blank "
                "or missing columns"
            )

        options.append(value)

    if len(options) < 2:
        return [], "At least two answer options are required"

    return options, None


def _parse_labels(raw_value: str) -> list[str]:
    """Split a semicolon-separated labels cell into trimmed, deduplicated names."""
    seen_casefold: set[str] = set()
    names: list[str] = []

    for part in raw_value.split(";"):
        name = part.strip()
        if not name:
            continue
        key = name.casefold()
        if key in seen_casefold:
            continue
        seen_casefold.add(key)
        names.append(name)

    return names


def _parse_source_year(raw_value: str) -> tuple[int | None, str | None]:
    if not raw_value:
        return None, None

    try:
        return int(raw_value), None
    except ValueError:
        return None, "source_year must be a valid integer"


def _row_to_question_create(
    row: dict[str, str],
) -> tuple[QuestionCreate | None, dict[str, object], list[str], str | None]:
    prompt = row.get("prompt", "").strip()
    if not prompt:
        return None, {}, [], "Missing required field: prompt"

    options, option_error = _extract_options(row)
    if option_error:
        return None, {}, [], option_error

    correct_raw = row.get("correct", "").strip()
    try:
        correct_indices = _parse_correct(correct_raw, len(options))
    except ValueError as exc:
        return None, {}, [], str(exc)

    difficulty = row.get("difficulty", "").strip().lower()
    if not difficulty:
        return None, {}, [], "Missing required field: difficulty"
    if difficulty not in ("easy", "medium", "hard"):
        return None, {}, [], "difficulty must be easy, medium, or hard"

    status = row.get("status", "").strip().lower() or "active"
    # Imported rows may be archived when migrating legacy banks; list endpoints
    # already exclude archived questions from the active bank view.
    if status not in ("draft", "active", "archived"):
        return None, {}, [], "status must be draft, active, or archived"

    source_year, source_year_error = _parse_source_year(row.get("source_year", "").strip())
    if source_year_error:
        return None, {}, [], source_year_error

    source_meta = {
        "source_label": row.get("source_label", "").strip() or None,
        "source_exam_name": row.get("source_exam_name", "").strip() or None,
        "source_year": source_year,
        "notes": row.get("notes", "").strip() or None,
    }

    label_names = _parse_labels(row.get("labels", ""))
    for name in label_names:
        if len(name) > _MAX_LABEL_NAME_LENGTH:
            return (
                None,
                {},
                [],
                f"labels: '{name}' exceeds {_MAX_LABEL_NAME_LENGTH} characters",
            )

    payload_data = {
        "question_text": prompt,
        "difficulty": difficulty,
        "topic": row.get("topic", "").strip() or None,
        "learning_outcome": row.get("learning_outcome", "").strip() or None,
        "status": status,
        # Generic CSV has no type column: multi-correct rows are multi-select.
        "question_type": "ma" if len(correct_indices) > 1 else "mc",
        "answer_options": [AnswerOptionCreate(option_text=text) for text in options],
        "correct_option_indices": correct_indices,
    }

    try:
        payload = QuestionCreate.model_validate(payload_data)
    except ValidationError as exc:
        return None, {}, [], exc.errors()[0]["msg"]

    return payload, source_meta, label_names, None


def parse_question_csv(
    content: bytes,
) -> tuple[
    list[tuple[int, QuestionCreate, dict[str, object], list[str]]],
    list[QuestionImportRowError],
]:
    text = decode_import_text(content).strip()

    if not text:
        return [], [QuestionImportRowError(row=1, message="CSV file is empty")]

    try:
        reader = csv.DictReader(io.StringIO(text), strict=True)
        if reader.fieldnames is None:
            return [], [QuestionImportRowError(row=1, message="CSV file is empty")]

        normalized_header_names = [
            name.strip().lower()
            for name in reader.fieldnames
            if name is not None
        ]
    except csv.Error as exc:
        return [], [
            QuestionImportRowError(
                row=1,
                message=f"Invalid CSV structure: {exc}",
            )
        ]

    duplicate_headers = sorted(
        {
            name
            for name in normalized_header_names
            if normalized_header_names.count(name) > 1
        }
    )
    if duplicate_headers:
        return [], [
            QuestionImportRowError(
                row=1,
                message=(
                    "Duplicate column header(s): "
                    + ", ".join(duplicate_headers)
                ),
            )
        ]

    normalized_headers = {
        name.strip().lower(): name
        for name in reader.fieldnames
        if name is not None
    }
    missing_columns = [
        column for column in _REQUIRED_COLUMNS if column not in normalized_headers
    ]
    if missing_columns:
        return [], [
            QuestionImportRowError(
                row=1,
                message=f"Missing required column(s): {', '.join(missing_columns)}",
            )
        ]

    parsed_rows: list[tuple[int, QuestionCreate, dict[str, object], list[str]]] = []
    errors: list[QuestionImportRowError] = []

    try:
        csv_rows = list(reader)
    except csv.Error as exc:
        return [], [
            QuestionImportRowError(
                row=max(reader.line_num, 1),
                message=f"Invalid CSV structure: {exc}",
            )
        ]

    for row_number, raw_row in enumerate(csv_rows, start=2):
        if None in raw_row:
            errors.append(
                QuestionImportRowError(
                    row=row_number,
                    message="Row contains more values than the CSV header",
                )
            )
            continue

        row = {
            column: (raw_row.get(normalized_headers[column]) or "").strip()
            for column in _ALL_KNOWN_COLUMNS
            if column in normalized_headers
        }

        if not any(row.values()):
            continue

        payload, source_meta, label_names, row_error = _row_to_question_create(row)
        if row_error:
            errors.append(QuestionImportRowError(row=row_number, message=row_error))
            continue

        parsed_rows.append((row_number, payload, source_meta, label_names))

    if not parsed_rows and not errors:
        errors.append(
            QuestionImportRowError(row=1, message="CSV file has no question rows")
        )

    return parsed_rows, errors

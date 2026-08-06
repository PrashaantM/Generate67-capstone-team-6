"""
Builders that turn a question bank's questions into AIKEN, Blackboard, and
Respondus (txt/rtf/docx/csv) export files.

This is the reverse direction of app/parsers/question_aiken.py,
app/parsers/question_blackboard.py, app/parsers/question_respondus.py, and
app/parsers/question_respondus_csv.py. Generation only ever emits
well-formed output, so none of those parsers' leniency/error-recovery rules
need to be reproduced here -- only the shape of a valid block/line/record.

Each question is expected as a dict shaped like QuestionResponse:
    {
        "question_text": str,
        "difficulty": str | None,
        "topic": str | None,
        "learning_outcome": str | None,
        "points": float | None,
        "general_feedback_correct": str | None,
        "general_feedback_incorrect": str | None,
        "answer_options": [
            {"option_text": str, "is_correct": bool, "feedback": str | None}, ...
        ],
    }
answer_options must already be in default_label order (A, B, C, ...). Only
the Respondus builders (txt/rtf/docx/csv) read points/feedback -- AIKEN and
Blackboard have no such concept and ignore them.
"""
import csv
import io
from typing import Literal

from docx import Document

QuestionType = Literal["TF", "MC", "MA"]

# FR3.5 fill-in types are not representable as lettered MC exports yet.
_UNSUPPORTED_EXPORT_QUESTION_TYPES = frozenset({"short_answer", "cloze"})


def _stored_question_type(question: dict) -> str:
    return question.get("question_type") or "mc"


def is_export_supported(question: dict) -> bool:
    """False for short_answer/cloze until typed export formats exist."""
    return _stored_question_type(question) not in _UNSUPPORTED_EXPORT_QUESTION_TYPES


def _displayed_options(question: dict) -> list:
    """Only lettered/displayed choices — never hidden accepted-answer rows."""
    options = question.get("answer_options") or []
    return [
        option
        for option in options
        if option.get("is_displayed", True)
    ]


def classify_question(question: dict) -> QuestionType:
    """Classifies a question the way Blackboard/Respondus type codes do.

    TF: exactly two options whose text is "true"/"false" (case-insensitive)
    in that order. MA: more than one correct option. Otherwise MC.
    """
    options = _displayed_options(question)

    if len(options) == 2:
        first_text = options[0]["option_text"].strip().lower()
        second_text = options[1]["option_text"].strip().lower()
        if first_text == "true" and second_text == "false":
            return "TF"

    correct_count = sum(1 for option in options if option["is_correct"])
    if correct_count > 1:
        return "MA"

    return "MC"


def _option_label(index: int) -> str:
    return chr(ord("A") + index)


def build_aiken(questions: list[dict]) -> tuple[str, int]:
    """Returns (aiken_text, skipped_count).

    AIKEN's ANSWER: line can only hold one letter, so questions with more
    than one correct option can't be represented and are skipped.
    Short-answer / cloze questions are also skipped (lossy as MC).
    """
    blocks: list[str] = []
    skipped_count = 0

    for question in questions:
        if not is_export_supported(question):
            skipped_count += 1
            continue

        options = _displayed_options(question)
        correct_indices = [
            index for index, option in enumerate(options) if option["is_correct"]
        ]

        if len(correct_indices) != 1:
            skipped_count += 1
            continue

        lines = [question["question_text"]]
        for index, option in enumerate(options):
            lines.append(f"{_option_label(index)}. {option['option_text']}")
        lines.append(f"ANSWER: {_option_label(correct_indices[0])}")

        blocks.append("\n".join(lines))

    return "\n\n".join(blocks), skipped_count


def build_blackboard(questions: list[dict]) -> tuple[str, int]:
    """One tab-delimited line per question, per question_blackboard.py.

    MC/MA: type <TAB> text <TAB> option <TAB> correct/incorrect ...
    TF: type <TAB> text <TAB> true/false

    Returns (blackboard_text, skipped_count). Short-answer / cloze are skipped.
    """
    lines: list[str] = []
    skipped_count = 0

    for question in questions:
        if not is_export_supported(question):
            skipped_count += 1
            continue

        options = _displayed_options(question)
        question_type = classify_question({**question, "answer_options": options})

        if question_type == "TF":
            correct_is_true = options[0]["is_correct"]
            fields = [
                "TF",
                question["question_text"],
                "true" if correct_is_true else "false",
            ]
        else:
            fields = [question_type, question["question_text"]]
            for option in options:
                fields.append(option["option_text"])
                fields.append("correct" if option["is_correct"] else "incorrect")

        lines.append("\t".join(fields))

    return "\n".join(lines), skipped_count


def _format_points(points) -> str:
    """Formats a points value the way a human would type it after "Points:
    " -- "2" rather than "2.0", but "2.5" kept as-is."""
    return f"{float(points):g}"


def build_respondus_txt(questions: list[dict]) -> tuple[str, int]:
    """Numbered blocks per question_respondus.py.

    MC/TF: "1. text" / "A. opt" / "*B. opt" for the correct option(s). MA
    questions get a "Type: MR" line immediately above the question number,
    and every correct option is starred. A "Points: N" line precedes any
    question that has a points value (emitted per-question rather than only
    on change, so reordering/filtering questions can never leave a later
    question under the wrong carried-forward value). General feedback (~ for
    correct, @ for incorrect) follows the question line when set, and each
    option's own feedback follows that option as an "@" line.

    Returns (respondus_text, skipped_count). Short-answer / cloze are skipped.
    """
    blocks: list[str] = []
    skipped_count = 0
    number = 0

    for question in questions:
        if not is_export_supported(question):
            skipped_count += 1
            continue

        options = _displayed_options(question)
        number += 1
        lines: list[str] = []
        if classify_question({**question, "answer_options": options}) == "MA":
            lines.append("Type: MR")

        points = question.get("points")
        if points is not None:
            lines.append(f"Points: {_format_points(points)}")

        lines.append(f"{number}. {question['question_text']}")

        general_correct = question.get("general_feedback_correct")
        if general_correct:
            lines.append(f"~ {general_correct}")
        general_incorrect = question.get("general_feedback_incorrect")
        if general_incorrect:
            lines.append(f"@ {general_incorrect}")

        for index, option in enumerate(options):
            star = "*" if option["is_correct"] else ""
            lines.append(f"{star}{_option_label(index)}. {option['option_text']}")
            option_feedback = option.get("feedback")
            if option_feedback:
                lines.append(f"@ {option_feedback}")

        blocks.append("\n".join(lines))

    return "\n\n".join(blocks), skipped_count


def _rtf_utf16_units(code_point: int):
    """UTF-16 code unit(s) for a Unicode code point, as RTF \\uN expects.

    Code points above the BMP (>0xFFFF) have no single UTF-16 unit, so RTF
    readers expect them written as a surrogate pair, one \\uN per unit.
    """
    if code_point <= 0xFFFF:
        yield code_point
        return
    shifted = code_point - 0x10000
    yield 0xD800 + (shifted >> 10)
    yield 0xDC00 + (shifted & 0x3FF)


def _rtf_escape(text: str) -> str:
    """Escapes RTF-special characters and non-ASCII text for RTF markup.

    RTF's \\uN control word takes a *signed* 16-bit decimal UTF-16 code
    unit (so units >= 0x8000 wrap to negative), followed by a fallback
    character for readers without Unicode support — Python's
    str.encode("ascii", errors="backslashreplace") instead emits Python's
    own "\\u2019"-style escapes, which RTF readers treat as literal text
    rather than the character U+2019, corrupting smart quotes, accents,
    and any other non-ASCII question/answer text.
    """
    out: list[str] = []
    for char in text:
        code_point = ord(char)
        if char == "\\":
            out.append("\\\\")
        elif char == "{":
            out.append("\\{")
        elif char == "}":
            out.append("\\}")
        elif char == "\n":
            out.append("\\par\n")
        elif code_point < 0x80:
            out.append(char)
        else:
            for unit in _rtf_utf16_units(code_point):
                signed = unit - 0x10000 if unit >= 0x8000 else unit
                out.append(f"\\u{signed}?")
    return "".join(out)


def build_respondus_rtf(questions: list[dict]) -> tuple[bytes, int]:
    """Wraps build_respondus_txt's output in minimal valid RTF markup.

    No RTF-writing library is available (striprtf only reads), so this
    hand-escapes the RTF-special characters, encodes non-ASCII text as
    RTF \\uN Unicode escapes, and converts newlines to \\par.
    """
    text, skipped_count = build_respondus_txt(questions)
    body = _rtf_escape(text)
    rtf = f"{{\\rtf1\\ansi\\deff0\n{body}\n}}"
    return rtf.encode("ascii"), skipped_count


def build_respondus_docx(questions: list[dict]) -> tuple[bytes, int]:
    """Same content as build_respondus_txt, one paragraph per line."""
    text, skipped_count = build_respondus_txt(questions)
    document = Document()
    for line in text.split("\n"):
        document.add_paragraph(line)

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue(), skipped_count


_CHOICE_COUNT = 10
_FEEDBACK_COUNT = 10

_FORMULA_TRIGGER_CHARS = ("=", "+", "-", "@", "\t", "\r")


def _neutralize_csv_formula(value: str) -> str:
    """Prefix values spreadsheet apps would parse as a formula with a
    leading apostrophe, so they're imported as literal text instead."""
    if value.startswith(_FORMULA_TRIGGER_CHARS):
        return f"'{value}"
    return value


def build_respondus_csv(questions: list[dict]) -> tuple[bytes, int]:
    """Fixed-column CSV per question_respondus_csv.py's documented layout.

    Type, Title/ID, Points, Question Wording, Correct Answer,
    Choice 1..10, Feedback 1..10, Topic, Difficulty Level, Meta 1..4.

    Short-answer / cloze questions are skipped (lossy as MC).
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    skipped_count = 0

    for question in questions:
        if not is_export_supported(question):
            skipped_count += 1
            continue

        options = _displayed_options(question)
        question_type = classify_question({**question, "answer_options": options})
        # Respondus CSV's multi-answer type code is "MR", not "MA".
        if question_type == "MA":
            question_type = "MR"
        correct_labels = [
            _option_label(index)
            for index, option in enumerate(options)
            if option["is_correct"]
        ]

        points = question.get("points")
        row: list[str] = [
            question_type,
            "",
            _format_points(points) if points is not None else "",
            _neutralize_csv_formula(question["question_text"]),
            " ".join(correct_labels),
        ]
        choices = [_neutralize_csv_formula(option["option_text"]) for option in options]
        row.extend(choices + [""] * (_CHOICE_COUNT - len(choices)))
        # Feedback N pairs positionally with Choice N -- general (~/@)
        # feedback has no column in this fixed CSV layout, matching the
        # real Respondus CSV format, so only per-choice feedback survives.
        feedbacks = [
            _neutralize_csv_formula(option.get("feedback") or "") for option in options
        ]
        row.extend(feedbacks + [""] * (_FEEDBACK_COUNT - len(feedbacks)))
        row.append(_neutralize_csv_formula(question["topic"] or ""))
        row.append(_neutralize_csv_formula(question["difficulty"] or ""))
        row.extend([""] * 4)

        writer.writerow(row)

    return buffer.getvalue().encode("utf-8"), skipped_count


ExportFormat = Literal["aiken", "blackboard", "respondus"]
ExportExtension = Literal["txt", "rtf", "docx", "csv"]


def render_export(
    export_format: ExportFormat, extension: ExportExtension, questions: list[dict]
) -> tuple[bytes, int]:
    """Dispatches to the right builder.

    Returns (content_bytes, included_count) -- included_count is the number
    of questions actually present in the file. Multi-correct AIKEN rows and
    short-answer/cloze questions are skipped until typed export exists.
    """
    if export_format == "aiken":
        text, skipped_count = build_aiken(questions)
        return text.encode("utf-8"), len(questions) - skipped_count

    if export_format == "blackboard":
        text, skipped_count = build_blackboard(questions)
        return text.encode("utf-8"), len(questions) - skipped_count

    if extension == "txt":
        text, skipped_count = build_respondus_txt(questions)
        return text.encode("utf-8"), len(questions) - skipped_count
    if extension == "rtf":
        content, skipped_count = build_respondus_rtf(questions)
        return content, len(questions) - skipped_count
    if extension == "docx":
        content, skipped_count = build_respondus_docx(questions)
        return content, len(questions) - skipped_count
    content, skipped_count = build_respondus_csv(questions)
    return content, len(questions) - skipped_count

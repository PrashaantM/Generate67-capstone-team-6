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
        "answer_options": [{"option_text": str, "is_correct": bool}, ...],
    }
answer_options must already be in default_label order (A, B, C, ...).
"""
import csv
import io
from typing import Literal

from docx import Document

QuestionType = Literal["TF", "MC", "MA"]


def classify_question(question: dict) -> QuestionType:
    """Classifies a question the way Blackboard/Respondus type codes do.

    TF: exactly two options whose text is "true"/"false" (case-insensitive)
    in that order. MA: more than one correct option. Otherwise MC.
    """
    options = question["answer_options"]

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
    """
    blocks: list[str] = []
    skipped_count = 0

    for question in questions:
        options = question["answer_options"]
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


def build_blackboard(questions: list[dict]) -> str:
    """One tab-delimited line per question, per question_blackboard.py.

    MC/MA: type <TAB> text <TAB> option <TAB> correct/incorrect ...
    TF: type <TAB> text <TAB> true/false
    """
    lines: list[str] = []

    for question in questions:
        question_type = classify_question(question)

        if question_type == "TF":
            correct_is_true = question["answer_options"][0]["is_correct"]
            fields = [
                "TF",
                question["question_text"],
                "true" if correct_is_true else "false",
            ]
        else:
            fields = [question_type, question["question_text"]]
            for option in question["answer_options"]:
                fields.append(option["option_text"])
                fields.append("correct" if option["is_correct"] else "incorrect")

        lines.append("\t".join(fields))

    return "\n".join(lines)


def build_respondus_txt(questions: list[dict]) -> str:
    """Numbered blocks per question_respondus.py.

    MC/TF: "1. text" / "A. opt" / "*B. opt" for the correct option(s). MA
    questions get a "Type: MR" line immediately above the question number,
    and every correct option is starred.
    """
    blocks: list[str] = []

    for number, question in enumerate(questions, start=1):
        lines: list[str] = []
        if classify_question(question) == "MA":
            lines.append("Type: MR")

        lines.append(f"{number}. {question['question_text']}")
        for index, option in enumerate(question["answer_options"]):
            star = "*" if option["is_correct"] else ""
            lines.append(f"{star}{_option_label(index)}. {option['option_text']}")

        blocks.append("\n".join(lines))

    return "\n\n".join(blocks)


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


def build_respondus_rtf(questions: list[dict]) -> bytes:
    """Wraps build_respondus_txt's output in minimal valid RTF markup.

    No RTF-writing library is available (striprtf only reads), so this
    hand-escapes the RTF-special characters, encodes non-ASCII text as
    RTF \\uN Unicode escapes, and converts newlines to \\par.
    """
    text = build_respondus_txt(questions)
    body = _rtf_escape(text)
    rtf = f"{{\\rtf1\\ansi\\deff0\n{body}\n}}"
    return rtf.encode("ascii")


def build_respondus_docx(questions: list[dict]) -> bytes:
    """Same content as build_respondus_txt, one paragraph per line."""
    text = build_respondus_txt(questions)
    document = Document()
    for line in text.split("\n"):
        document.add_paragraph(line)

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


_CHOICE_COUNT = 10
_FEEDBACK_COUNT = 10

_FORMULA_TRIGGER_CHARS = ("=", "+", "-", "@", "\t", "\r")


def _neutralize_csv_formula(value: str) -> str:
    """Prefix values spreadsheet apps would parse as a formula with a
    leading apostrophe, so they're imported as literal text instead."""
    if value.startswith(_FORMULA_TRIGGER_CHARS):
        return f"'{value}"
    return value


def build_respondus_csv(questions: list[dict]) -> bytes:
    """Fixed-column CSV per question_respondus_csv.py's documented layout.

    Type, Title/ID, Points, Question Wording, Correct Answer,
    Choice 1..10, Feedback 1..10, Topic, Difficulty Level, Meta 1..4.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer)

    for question in questions:
        question_type = classify_question(question)
        # Respondus CSV's multi-answer type code is "MR", not "MA".
        if question_type == "MA":
            question_type = "MR"
        options = question["answer_options"]
        correct_labels = [
            _option_label(index)
            for index, option in enumerate(options)
            if option["is_correct"]
        ]

        row: list[str] = [
            question_type,
            "",
            "",
            _neutralize_csv_formula(question["question_text"]),
            " ".join(correct_labels),
        ]
        choices = [_neutralize_csv_formula(option["option_text"]) for option in options]
        row.extend(choices + [""] * (_CHOICE_COUNT - len(choices)))
        row.extend([""] * _FEEDBACK_COUNT)
        row.append(_neutralize_csv_formula(question["topic"] or ""))
        row.append(_neutralize_csv_formula(question["difficulty"] or ""))
        row.extend([""] * 4)

        writer.writerow(row)

    return buffer.getvalue().encode("utf-8")


ExportFormat = Literal["aiken", "blackboard", "respondus"]
ExportExtension = Literal["txt", "rtf", "docx", "csv"]


def render_export(
    export_format: ExportFormat, extension: ExportExtension, questions: list[dict]
) -> tuple[bytes, int]:
    """Dispatches to the right builder.

    Returns (content_bytes, included_count) -- included_count is the number
    of questions actually present in the file, which for AIKEN can be less
    than len(questions) since multi-correct-answer questions are skipped.
    """
    if export_format == "aiken":
        text, skipped_count = build_aiken(questions)
        return text.encode("utf-8"), len(questions) - skipped_count

    if export_format == "blackboard":
        return build_blackboard(questions).encode("utf-8"), len(questions)

    if extension == "txt":
        return build_respondus_txt(questions).encode("utf-8"), len(questions)
    if extension == "rtf":
        return build_respondus_rtf(questions), len(questions)
    if extension == "docx":
        return build_respondus_docx(questions), len(questions)
    return build_respondus_csv(questions), len(questions)

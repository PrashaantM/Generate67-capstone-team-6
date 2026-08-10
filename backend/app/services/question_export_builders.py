"""
Builders that turn a question bank's questions into AIKEN, Blackboard,
Respondus (txt/rtf/docx/csv), and Printable (pdf/docx) export files.

AIKEN/Blackboard/Respondus are the reverse direction of
app/parsers/question_aiken.py, app/parsers/question_blackboard.py,
app/parsers/question_respondus.py, and app/parsers/question_respondus_csv.py.
Generation only ever emits well-formed output, so none of those parsers'
leniency/error-recovery rules need to be reproduced here -- only the shape
of a valid block/line/record. Printable has no corresponding parser -- it's
a read-only instructor copy, never re-imported.

Each question is expected as a dict shaped like QuestionResponse:
    {
        "question_text": str,
        "question_type": str | None,  # "mc" | "ma" | "tf" | "short_answer" | "cloze"
        "difficulty": str | None,
        "topic": str | None,
        "learning_outcome": str | None,
        "points": float | None,
        "general_feedback_correct": str | None,
        "general_feedback_incorrect": str | None,
        "answer_options": [
            {
                "option_text": str,
                "is_correct": bool,
                "is_displayed": bool,      # False for short_answer/cloze accepted answers
                "blank_key": str | None,   # cloze only
                "feedback": str | None,
            }, ...
        ],
    }
answer_options must already be in default_label order (A, B, C, ...). Only
the Respondus builders (txt/rtf/docx/csv) and Printable read points/feedback
-- AIKEN and Blackboard have no such concept and ignore them.

short_answer/cloze questions carry their accepted answers on hidden
answer_option rows rather than lettered choices, and are written through each
format's own fill-in type code (Blackboard SR/FIB_PLUS, Respondus Type: F and
FB) so they re-import as the same type. AIKEN has no such code -- its ANSWER:
line holds one option letter -- so it still skips them (see
is_export_supported).
"""
import csv
import io
from typing import Literal
from xml.sax.saxutils import escape as _xml_escape

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

QuestionType = Literal["TF", "MC", "MA"]

#: Types with no lettered choices, exported through each format's own fill-in
#: type code rather than as a lossy multiple choice question.
_FILL_IN_QUESTION_TYPES = frozenset({"short_answer", "cloze"})

#: Formats with a fill-in type code of their own. AIKEN has none -- its
#: ANSWER: line holds a single option letter -- so a written answer still
#: cannot be represented there and is skipped.
_FILL_IN_CAPABLE_FORMATS = frozenset({"blackboard", "respondus_txt", "respondus_csv"})


def _stored_question_type(question: dict) -> str:
    return question.get("question_type") or "mc"


def is_fill_in_question(question: dict) -> bool:
    return _stored_question_type(question) in _FILL_IN_QUESTION_TYPES


def is_export_supported(question: dict, export_format: str | None = None) -> bool:
    """Whether one question can be written in the given format.

    Every format handles the lettered types. A written answer needs a fill-in
    type code, which all of them have except AIKEN. Called without a format,
    this answers the narrower question the frontend's export preview asks: is
    there any format that would drop this question.
    """
    if not is_fill_in_question(question):
        return True
    return export_format in _FILL_IN_CAPABLE_FORMATS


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


def _accepted_answer_texts(question: dict) -> list[str]:
    """Accepted answers in stored order, ignoring which blank they belong to."""
    return [
        option["option_text"]
        for option in (question.get("answer_options") or [])
        if not option.get("is_displayed", True) and option.get("option_text")
    ]


def _accepted_answers_by_blank(question: dict) -> dict:
    """Accepted answers grouped by blank_key, in first-seen blank order."""
    grouped: dict = {}
    for option in question.get("answer_options") or []:
        if option.get("is_displayed", True) or not option.get("option_text"):
            continue
        grouped.setdefault(option.get("blank_key"), []).append(option["option_text"])
    return grouped


def _blackboard_fill_in_fields(question: dict) -> list[str] | None:
    """Blackboard fields for a written answer, or None if it has no answers.

    A fill in the blank question whose answers are tagged with blank keys uses
    FIB_PLUS, whose layout is blank key followed by that blank's answers, with
    an empty field closing each group. Everything else -- short answer, and a
    fill in the blank question with a single untagged answer set -- uses SR,
    where every field after the text is an accepted answer.
    """
    grouped = _accepted_answers_by_blank(question)
    if not grouped:
        return None

    keyed = {key: answers for key, answers in grouped.items() if key is not None}
    if _stored_question_type(question) == "cloze" and keyed:
        fields = ["FIB_PLUS", question["question_text"]]
        for blank_key, answers in keyed.items():
            fields.append(blank_key)
            fields.extend(answers)
            fields.append("")
        return fields

    fields = ["SR", question["question_text"]]
    fields.extend(_accepted_answer_texts(question))
    return fields


def _respondus_fill_in_block(question: dict, number: int, accepted: list[str]) -> str:
    """A Respondus "Type: F" block, whose letter lines are accepted answers.

    Blank keys are not represented: the Respondus text format has no notion of
    which blank an answer belongs to, so a re-import comes back as a short
    answer question accepting the same set of strings.
    """
    lines = ["Type: F"]

    points = question.get("points")
    if points is not None:
        lines.append(f"Points: {_format_points(points)}")

    lines.append(f"{number}. {question['question_text']}")
    for index, answer_text in enumerate(accepted):
        lines.append(f"{_option_label(index)}. {answer_text}")

    return "\n".join(lines)


def _respondus_csv_fill_in_row(question: dict) -> list[str] | None:
    """A Respondus CSV "FB" row, or None when no accepted answer is stored."""
    accepted = _accepted_answer_texts(question)
    if not accepted:
        return None

    row: list[str] = [
        "FB",
        "",
        _format_points(question["points"]) if question.get("points") is not None else "",
        _neutralize_csv_formula(question["question_text"]),
        # Every accepted answer goes in Correct Answer; the Choice columns
        # describe lettered options, which this question type has none of.
        _neutralize_csv_formula(", ".join(accepted)),
    ]
    row.extend([""] * _CHOICE_COUNT)
    row.extend([""] * _FEEDBACK_COUNT)
    row.append(_neutralize_csv_formula(question["topic"] or ""))
    row.append(_neutralize_csv_formula(question["difficulty"] or ""))
    row.extend([""] * 4)
    return row


def build_aiken(questions: list[dict]) -> tuple[str, int]:
    """Returns (aiken_text, skipped_count).

    AIKEN's ANSWER: line can only hold one option letter, so neither a
    multi-answer question nor a written answer can be represented; both are
    skipped. AIKEN is the only format here with no fill-in type code.
    """
    blocks: list[str] = []
    skipped_count = 0

    for question in questions:
        if not is_export_supported(question, "aiken"):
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
    SR: SR <TAB> text <TAB> accepted answer ...
    FIB_PLUS: FIB_PLUS <TAB> text <TAB> blank <TAB> answer ... <TAB> <TAB> ...

    Returns (blackboard_text, skipped_count).
    """
    lines: list[str] = []
    skipped_count = 0

    for question in questions:
        if not is_export_supported(question, "blackboard"):
            skipped_count += 1
            continue

        if is_fill_in_question(question):
            fill_in_fields = _blackboard_fill_in_fields(question)
            if fill_in_fields is None:
                skipped_count += 1
                continue
            lines.append("\t".join(fill_in_fields))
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

    Type: F is the fill-in code: its letter lines are accepted answer
    strings rather than displayed choices, so a written answer round-trips
    through question_respondus.py rather than being flattened into choices.

    Returns (respondus_text, skipped_count).
    """
    blocks: list[str] = []
    skipped_count = 0
    number = 0

    for question in questions:
        if not is_export_supported(question, "respondus_txt"):
            skipped_count += 1
            continue

        if is_fill_in_question(question):
            accepted = _accepted_answer_texts(question)
            if not accepted:
                skipped_count += 1
                continue
            number += 1
            blocks.append(_respondus_fill_in_block(question, number, accepted))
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

    FB is the fill-in code: its accepted answers live in the Correct Answer
    column rather than the Choice columns.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    skipped_count = 0

    for question in questions:
        if not is_export_supported(question, "respondus_csv"):
            skipped_count += 1
            continue

        if is_fill_in_question(question):
            fill_in_row = _respondus_csv_fill_in_row(question)
            if fill_in_row is None:
                skipped_count += 1
                continue
            writer.writerow(fill_in_row)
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


# ---------------------------------------------------------------------------
# Printable (PDF / DOCX) -- a human-readable instructor copy, not a re-import
# format. Unlike AIKEN/Blackboard/Respondus, every question type is included
# (short_answer/cloze too), and the answer key is a separate section at the
# end rather than being interleaved with the questions -- same shape as the
# exam-variant export in app/routers/exports.py.
# ---------------------------------------------------------------------------

_DEFAULT_PRINTABLE_TITLE = "Question Bank Export"


def _pdf_text(value) -> str:
    """Escapes a plain-text value for safe use inside a ReportLab Paragraph.

    Paragraph parses its input as mini-XML markup rather than treating it as
    plain text, so raw <, >, or & in question-bank content (e.g. "x < 5 &&
    y > 2", or a question that quotes literal HTML) would otherwise be
    misinterpreted as tags/entities instead of rendered literally. Table
    cells are unaffected -- reportlab draws plain-string cell values as text
    without running them through the same parser.
    """
    return _xml_escape(str(value))


# Display labels for the manually graded kinds, matching the type names the
# question form already shows so a printed question reads the same way it did
# on screen. Like classify_question's MC/MA/TF values, these double as the
# control tokens the answer-key formatting below branches on.
SHORT_ANSWER_KIND = "Short answer"
FILL_IN_THE_BLANK_KIND = "Fill in the blank"


def _question_kind(question: dict) -> str:
    """MC/MA/TF via classify_question, or the FR3.5 fill-in kind.

    classify_question assumes lettered options exist, which short_answer/
    cloze questions never have (their only answer_option rows are hidden
    accepted answers), so those two types are read directly off
    question_type instead of being classified.
    """
    stored = _stored_question_type(question)
    if stored == "short_answer":
        return SHORT_ANSWER_KIND
    if stored == "cloze":
        return FILL_IN_THE_BLANK_KIND
    return classify_question(question)


def _accepted_answers(question: dict) -> list[dict]:
    """Hidden is_displayed=False rows -- short_answer/cloze accepted answers."""
    options = question.get("answer_options") or []
    return [option for option in options if not option.get("is_displayed", True)]


def _grouped_accepted_answers(question: dict) -> dict:
    """Accepted answers grouped by cloze blank_key (None key for short_answer)."""
    grouped: dict = {}
    for option in _accepted_answers(question):
        key = option.get("blank_key")
        grouped.setdefault(key, []).append(option["option_text"])
    return grouped


def _answer_key_text(question: dict, kind: str, options: list[dict]) -> str:
    """The Answer Key column value for one question, per its kind."""
    if kind in (SHORT_ANSWER_KIND, FILL_IN_THE_BLANK_KIND):
        grouped = _grouped_accepted_answers(question)
        if kind == FILL_IN_THE_BLANK_KIND and any(key is not None for key in grouped):
            return "; ".join(
                f"{key}: {', '.join(values)}" for key, values in grouped.items()
            )
        return ", ".join(
            value for values in grouped.values() for value in values
        ) or "—"

    if kind == "TF":
        correct = next((option for option in options if option["is_correct"]), None)
        return correct["option_text"] if correct else "—"

    labels = [
        _option_label(index) for index, option in enumerate(options) if option["is_correct"]
    ]
    return ", ".join(labels) or "—"


def _printable_meta_line(question: dict, kind: str) -> str:
    """Plain (unescaped) meta line for DOCX. See _printable_meta_line_pdf
    for the ReportLab-safe equivalent."""
    parts = [kind]
    if question.get("difficulty"):
        parts.append(f"Difficulty: {question['difficulty']}")
    if question.get("topic"):
        parts.append(f"Topic: {question['topic']}")
    if question.get("points") is not None:
        parts.append(f"Points: {_format_points(question['points'])}")
    return "  |  ".join(parts)


def _printable_meta_line_pdf(question: dict, kind: str) -> str:
    """Same content as _printable_meta_line, with the user-controlled
    difficulty/topic values escaped for ReportLab Paragraph markup."""
    parts = [_pdf_text(kind)]
    if question.get("difficulty"):
        parts.append(f"Difficulty: {_pdf_text(question['difficulty'])}")
    if question.get("topic"):
        parts.append(f"Topic: {_pdf_text(question['topic'])}")
    if question.get("points") is not None:
        parts.append(f"Points: {_format_points(question['points'])}")
    return "  |  ".join(parts)


def build_printable_pdf(questions: list[dict], title: str = _DEFAULT_PRINTABLE_TITLE) -> bytes:
    """A print-ready instructor PDF: every question (any type), then a
    separate Answer Key page -- same layout as the exam-variant PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=inch,
        rightMargin=inch,
        topMargin=inch,
        bottomMargin=inch,
        # Without this ReportLab writes its own "(anonymous)" placeholder, which
        # is what a PDF viewer shows in the tab/window title.
        title=title,
    )

    base = getSampleStyleSheet()
    title_style = ParagraphStyle("BankTitle", parent=base["Title"], fontSize=18, spaceAfter=14)
    meta_style = ParagraphStyle(
        "Meta", parent=base["Normal"], fontSize=9,
        textColor=colors.HexColor("#555555"), spaceAfter=4,
    )
    question_style = ParagraphStyle(
        "Question", parent=base["Normal"], fontSize=11, leading=15,
        spaceAfter=4, fontName="Helvetica-Bold",
    )
    option_style = ParagraphStyle(
        "Option", parent=base["Normal"], fontSize=10, leading=14,
        leftIndent=16, spaceAfter=2,
    )
    feedback_style = ParagraphStyle(
        "Feedback", parent=base["Normal"], fontSize=9,
        textColor=colors.HexColor("#555555"), leftIndent=16, spaceAfter=2,
        fontName="Helvetica-Oblique",
    )
    answer_key_header_style = ParagraphStyle(
        "AKHeader", parent=base["Heading2"], fontSize=13, spaceBefore=24, spaceAfter=8,
    )
    # Table cells only wrap when they hold a Paragraph -- a plain string is
    # drawn on one line and runs off the page. Short answer/cloze answers are
    # free text, so the answer column has to wrap.
    answer_cell_style = ParagraphStyle(
        "AKCell", parent=base["Normal"], fontSize=10, leading=12,
    )

    story = [Paragraph(_pdf_text(title), title_style)]
    answer_rows: list[list] = []

    for number, question in enumerate(questions, start=1):
        options = _displayed_options(question)
        kind = _question_kind(question)

        story.append(
            Paragraph(f"{number}. {_pdf_text(question['question_text'])}", question_style)
        )
        story.append(Paragraph(_printable_meta_line_pdf(question, kind), meta_style))

        for index, option in enumerate(options):
            story.append(
                Paragraph(
                    f"{_option_label(index)}.  {_pdf_text(option['option_text'])}", option_style
                )
            )
            option_feedback = option.get("feedback")
            if option_feedback:
                story.append(Paragraph(f"Feedback: {_pdf_text(option_feedback)}", feedback_style))

        general_correct = question.get("general_feedback_correct")
        if general_correct:
            story.append(
                Paragraph(f"Feedback (correct): {_pdf_text(general_correct)}", feedback_style)
            )
        general_incorrect = question.get("general_feedback_incorrect")
        if general_incorrect:
            story.append(
                Paragraph(f"Feedback (incorrect): {_pdf_text(general_incorrect)}", feedback_style)
            )

        story.append(Spacer(1, 8))
        answer_rows.append(
            [
                str(number),
                Paragraph(
                    _pdf_text(_answer_key_text(question, kind, options)), answer_cell_style
                ),
            ]
        )

    story.append(PageBreak())
    story.append(Paragraph("Answer Key", answer_key_header_style))
    ak_table = Table([["Q#", "Answer"]] + answer_rows, colWidths=[0.6 * inch, 5.4 * inch])
    ak_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a5f")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 10),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f0f4f8")]),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cccccc")),
                ("ALIGN", (0, 0), (0, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(ak_table)

    doc.build(story)
    return buf.getvalue()


def build_printable_docx(questions: list[dict], title: str = _DEFAULT_PRINTABLE_TITLE) -> bytes:
    """DOCX equivalent of build_printable_pdf -- same content and section order."""
    document = Document()
    document.core_properties.title = title

    for section in document.sections:
        section.top_margin = Pt(72)
        section.bottom_margin = Pt(72)
        section.left_margin = Pt(72)
        section.right_margin = Pt(72)

    title_para = document.add_heading(title, level=1)
    title_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    document.add_paragraph()

    answer_rows: list[tuple[str, str]] = []

    for number, question in enumerate(questions, start=1):
        options = _displayed_options(question)
        kind = _question_kind(question)

        q_para = document.add_paragraph()
        q_run = q_para.add_run(f"{number}. {question['question_text']}")
        q_run.bold = True
        q_run.font.size = Pt(11)

        meta_para = document.add_paragraph(_printable_meta_line(question, kind))
        meta_para.runs[0].font.size = Pt(9)
        meta_para.runs[0].italic = True

        for index, option in enumerate(options):
            opt_para = document.add_paragraph(style="List Bullet")
            opt_para.paragraph_format.left_indent = Pt(24)
            opt_run = opt_para.add_run(f"{_option_label(index)}.  {option['option_text']}")
            opt_run.font.size = Pt(10)

            option_feedback = option.get("feedback")
            if option_feedback:
                fb_para = document.add_paragraph()
                fb_para.paragraph_format.left_indent = Pt(24)
                fb_run = fb_para.add_run(f"Feedback: {option_feedback}")
                fb_run.italic = True
                fb_run.font.size = Pt(9)

        general_correct = question.get("general_feedback_correct")
        if general_correct:
            fb_para = document.add_paragraph()
            fb_run = fb_para.add_run(f"Feedback (correct): {general_correct}")
            fb_run.italic = True
            fb_run.font.size = Pt(9)
        general_incorrect = question.get("general_feedback_incorrect")
        if general_incorrect:
            fb_para = document.add_paragraph()
            fb_run = fb_para.add_run(f"Feedback (incorrect): {general_incorrect}")
            fb_run.italic = True
            fb_run.font.size = Pt(9)

        document.add_paragraph()
        answer_rows.append((str(number), _answer_key_text(question, kind, options)))

    document.add_page_break()
    document.add_heading("Answer Key", level=2)

    table = document.add_table(rows=1, cols=2)
    table.style = "Table Grid"
    hdr = table.rows[0].cells
    hdr[0].text = "Q#"
    hdr[1].text = "Answer"
    for cell in hdr:
        run = cell.paragraphs[0].runs[0]
        run.bold = True
        run.font.size = Pt(10)

    for q_number, answer_text in answer_rows:
        row = table.add_row().cells
        row[0].text = q_number
        row[1].text = answer_text
        for cell in row:
            cell.paragraphs[0].runs[0].font.size = Pt(10)

    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()


ExportFormat = Literal["aiken", "blackboard", "respondus", "printable"]
ExportExtension = Literal["txt", "rtf", "docx", "csv", "pdf"]


def render_export(
    export_format: ExportFormat,
    extension: ExportExtension,
    questions: list[dict],
    title: str | None = None,
) -> tuple[bytes, int]:
    """Dispatches to the right builder.

    Returns (content_bytes, included_count) -- included_count is the number
    of questions actually present in the file. AIKEN skips multi-correct rows
    and written answers, having no type code for either; the other formats
    write written answers through their own fill-in codes. Printable includes
    every question, so its included_count is always the full question count.

    Raises ValueError on a format/extension pair no builder handles. Callers
    are expected to reject those first (the export router does), so this is a
    guard against a bad pair silently rendering as some other format.
    """
    if export_format == "aiken":
        text, skipped_count = build_aiken(questions)
        return text.encode("utf-8"), len(questions) - skipped_count

    if export_format == "blackboard":
        text, skipped_count = build_blackboard(questions)
        return text.encode("utf-8"), len(questions) - skipped_count

    if export_format == "printable":
        printable_title = title or _DEFAULT_PRINTABLE_TITLE
        if extension == "pdf":
            return build_printable_pdf(questions, title=printable_title), len(questions)
        if extension == "docx":
            return build_printable_docx(questions, title=printable_title), len(questions)
        raise ValueError(f"unsupported printable extension: {extension}")

    if export_format == "respondus":
        if extension == "txt":
            text, skipped_count = build_respondus_txt(questions)
            return text.encode("utf-8"), len(questions) - skipped_count
        if extension == "rtf":
            content, skipped_count = build_respondus_rtf(questions)
            return content, len(questions) - skipped_count
        if extension == "docx":
            content, skipped_count = build_respondus_docx(questions)
            return content, len(questions) - skipped_count
        if extension == "csv":
            content, skipped_count = build_respondus_csv(questions)
            return content, len(questions) - skipped_count
        raise ValueError(f"unsupported respondus extension: {extension}")

    raise ValueError(f"unsupported export format: {export_format}")

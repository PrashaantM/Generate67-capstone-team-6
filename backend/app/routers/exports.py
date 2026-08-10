"""
Export endpoints — produce print-ready PDF or DOCX for a single exam variant,
or for the original (unshuffled) exam itself.

Endpoints
---------
GET /exports/{exam_id}/variants/{variant_id}/pdf
GET /exports/{exam_id}/variants/{variant_id}/docx
GET /exports/{exam_id}/original/pdf
GET /exports/{exam_id}/original/docx
"""

from __future__ import annotations

import io
from decimal import Decimal
from typing import Any
from xml.sax.saxutils import escape as _xml_escape

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor
from docx.enum.table import WD_ROW_HEIGHT_RULE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    ListFlowable,
    ListItem,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.lib import colors

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.questions import MANUALLY_GRADED_QUESTION_TYPES
from app.services.rich_text import (
    DEFAULT_INTEGRITY_STATEMENT_HTML,
    DEFAULT_STANDARD_RULES_HTML,
    Block,
    parse_rich_text,
)
from app.services.variant_labels import fetch_variant_version_map, format_variant_display_label

router = APIRouter(prefix="/exports", tags=["exports"])

# ---------------------------------------------------------------------------
# Rich-text rendering shared by the PDF and DOCX builders below
# ---------------------------------------------------------------------------

_REPORTLAB_FONT_MAP = {"serif": "Times-Roman", "sans": "Helvetica", "mono": "Courier"}
_DOCX_FONT_MAP = {"serif": "Times New Roman", "sans": "Arial", "mono": "Courier New"}


def _group_list_blocks(blocks: list[Block]) -> list[tuple[str, Any]]:
    """Groups consecutive bullet/number blocks of the same kind so they
    render as one continuous list instead of one list per item; a lone
    paragraph block passes through as ("paragraph", block)."""
    groups: list[tuple[str, Any]] = []
    current_kind: str | None = None
    current_group: list[Block] = []

    def flush():
        if current_group:
            groups.append((current_kind, list(current_group)))
            current_group.clear()

    for block in blocks:
        if block.kind in ("bullet", "number"):
            if block.kind != current_kind:
                flush()
                current_kind = block.kind
            current_group.append(block)
        else:
            flush()
            current_kind = None
            groups.append(("paragraph", block))
    flush()
    return groups


def _reportlab_markup(block: Block) -> str:
    """Renders one block's runs as reportlab Paragraph mini-XML (<b>/<i>/
    <font face="...">), with each run's raw text XML-escaped first."""
    parts = []
    for run in block.runs:
        text = _xml_escape(run.text)
        face = _REPORTLAB_FONT_MAP.get(run.font) if run.font else None
        if face:
            text = f'<font face="{face}">{text}</font>'
        if run.italic:
            text = f"<i>{text}</i>"
        if run.bold:
            text = f"<b>{text}</b>"
        parts.append(text)
    return "".join(parts) or "&nbsp;"


def _rich_text_to_pdf_flowables(
    html: str, paragraph_style: ParagraphStyle, list_item_style: ParagraphStyle
) -> list[Any]:
    flowables: list[Any] = []
    for kind, payload in _group_list_blocks(parse_rich_text(html)):
        if kind == "paragraph":
            flowables.append(Paragraph(_reportlab_markup(payload), paragraph_style))
        else:
            items = [ListItem(Paragraph(_reportlab_markup(block), list_item_style)) for block in payload]
            flowables.append(
                ListFlowable(items, bulletType="bullet" if kind == "bullet" else "1", start=None if kind == "bullet" else "1")
            )
    return flowables


def _apply_docx_run(run, run_data, font_size_pt: float, *, italic=None, color=None) -> None:
    run.bold = run_data.bold
    # `italic` forces the whole block italic (the integrity declaration is set
    # that way on the preview); otherwise the markup decides, run by run.
    run.italic = True if italic else run_data.italic
    run.font.size = Pt(font_size_pt)
    if color is not None:
        run.font.color.rgb = color
    face = _DOCX_FONT_MAP.get(run_data.font) if run_data.font else None
    if face:
        run.font.name = face


def _rich_text_to_docx_paragraphs(
    document: Document,
    html: str,
    font_size_pt: float,
    *,
    italic: bool = False,
    color=None,
) -> None:
    def add_runs(para, block):
        for run_data in block.runs:
            _apply_docx_run(
                para.add_run(run_data.text),
                run_data,
                font_size_pt,
                italic=italic,
                color=color,
            )

    for kind, payload in _group_list_blocks(parse_rich_text(html)):
        if kind == "paragraph":
            add_runs(document.add_paragraph(), payload)
        else:
            style = "List Bullet" if kind == "bullet" else "List Number"
            for block in payload:
                add_runs(document.add_paragraph(style=style), block)

# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------

_VARIANT_META_SQL = """
    SELECT
        ev.variant_id,
        ev.variant_label,
        ev.generation_id,
        e.exam_id,
        e.exam_title,
        e.instructions,
        e.standard_rules,
        e.integrity_statement,
        e.exam_date,
        e.total_marks,
        c.course_name,
        co.section AS offering_section,
        co.term AS offering_term,
        co.year AS offering_year
    FROM exam_variant ev
    JOIN exam e ON e.exam_id = ev.exam_id
    JOIN course_offering co ON co.offering_id = e.offering_id
    JOIN course c ON c.course_id = co.course_id
    WHERE ev.variant_id = $1
      AND e.exam_id     = $2
      AND user_can_access_course(co.course_id, $3)
"""

# Outer-joined down the option chain so manually graded questions (short answer
# / fill in the blank) still reach the exported paper. Their only answer_option
# rows are hidden accepted answers, which are never mapped into
# variant_answer_option, so an inner join silently dropped the whole question
# from the printed exam -- leaving nothing for the student to write on and
# nothing for the instructor to grade. blank_keys is read straight off the
# hidden rows because those never travel through variant_answer_option.
_VARIANT_QUESTIONS_SQL = """
    SELECT
        vq.question_number,
        q.question_text,
        COALESCE(q.question_type, 'mc') AS question_type,
        vao.option_label,
        ao.option_text,
        ao.is_correct,
        (
            SELECT ARRAY_AGG(DISTINCT hidden.blank_key ORDER BY hidden.blank_key)
            FROM answer_option hidden
            WHERE hidden.question_id = q.question_id
              AND COALESCE(hidden.is_displayed, TRUE) = FALSE
              AND hidden.blank_key IS NOT NULL
        ) AS blank_keys
    FROM variant_question vq
    JOIN exam_question eq   ON eq.exam_question_id = vq.exam_question_id
    JOIN question q          ON q.question_id       = eq.question_id
    LEFT JOIN variant_answer_option vao
        ON vao.variant_question_id = vq.variant_question_id
    LEFT JOIN answer_option ao
        ON ao.answer_option_id = vao.answer_option_id
       AND COALESCE(ao.is_displayed, TRUE) = TRUE
    WHERE vq.variant_id = $1
    ORDER BY vq.question_number, vao.option_label
"""

_ORIGINAL_EXAM_META_SQL = """
    SELECT
        e.exam_id,
        e.exam_title,
        e.instructions,
        e.standard_rules,
        e.integrity_statement,
        e.exam_date,
        e.total_marks,
        c.course_name,
        co.section AS offering_section,
        co.term AS offering_term,
        co.year AS offering_year
    FROM exam e
    JOIN course_offering co ON co.offering_id = e.offering_id
    JOIN course c ON c.course_id = co.course_id
    WHERE e.exam_id = $1
      AND user_can_access_course(co.course_id, $2)
"""

# Unlike a generated variant, the original exam was never shuffled, so
# questions/options are read straight off exam_question/answer_option in
# their stored order (question_number, then each option's bank-assigned
# default_label) instead of a variant_question/variant_answer_option join.
_ORIGINAL_EXAM_QUESTIONS_SQL = """
    SELECT
        eq.question_number,
        q.question_text,
        COALESCE(q.question_type, 'mc') AS question_type,
        ao.default_label AS option_label,
        ao.option_text,
        ao.is_correct,
        (
            SELECT ARRAY_AGG(DISTINCT hidden.blank_key ORDER BY hidden.blank_key)
            FROM answer_option hidden
            WHERE hidden.question_id = q.question_id
              AND COALESCE(hidden.is_displayed, TRUE) = FALSE
              AND hidden.blank_key IS NOT NULL
        ) AS blank_keys
    FROM exam_question eq
    JOIN question q       ON q.question_id = eq.question_id
    LEFT JOIN answer_option ao
        ON ao.question_id = q.question_id
       AND COALESCE(ao.is_displayed, TRUE) = TRUE
    WHERE eq.exam_id = $1
      AND eq.is_excluded = FALSE
    ORDER BY eq.question_number, ao.default_label
"""


# ---------------------------------------------------------------------------
# Shared data helpers
# ---------------------------------------------------------------------------

async def _load_variant_data(
    db, exam_id: int, variant_id: int, user_id: int
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    meta_row = await db.fetchrow(_VARIANT_META_SQL, variant_id, exam_id, user_id)
    if meta_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Variant not found or access denied",
        )

    # The raw variant_label (e.g. a strategy-generated code) doesn't match
    # the sequential V1/V2 labeling the UI shows for the same variant, so
    # the export re-derives the same display label the UI uses.
    version_by_id = await fetch_variant_version_map(db, exam_id)

    meta = dict(meta_row)
    meta["display_label"] = format_variant_display_label(
        version_by_id.get(meta["variant_id"]), meta["variant_label"]
    )

    rows = await db.fetch(_VARIANT_QUESTIONS_SQL, variant_id)
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Variant has no questions to export",
        )

    return meta, _group_question_rows(rows)


def _group_question_rows(rows) -> list[dict[str, Any]]:
    """Collapses one-row-per-option query results into one entry per
    question_number, shared by both the variant and original-exam loaders
    since both queries return the same (question_number, question_text,
    question_type, option_label, option_text, is_correct, blank_keys) row
    shape.

    Manually graded questions arrive as a single row with a NULL option_label
    (the outer join found no displayed option), which becomes an entry with no
    options -- the printed exam draws a blank answer area for those instead of
    lettered choices."""
    questions: list[dict[str, Any]] = []
    current_q: dict[str, Any] | None = None
    for row in rows:
        if current_q is None or current_q["question_number"] != row["question_number"]:
            current_q = {
                "question_number": row["question_number"],
                "question_text": row["question_text"],
                "question_type": row["question_type"],
                "blank_keys": list(row["blank_keys"] or []),
                "options": [],
                "correct_labels": [],
            }
            questions.append(current_q)
        if row["option_label"] is None:
            continue
        current_q["options"].append(
            {"label": row["option_label"], "text": row["option_text"]}
        )
        if row["is_correct"]:
            current_q["correct_labels"].append(row["option_label"])

    return questions


async def _load_original_exam_data(
    db, exam_id: int, user_id: int
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    meta_row = await db.fetchrow(_ORIGINAL_EXAM_META_SQL, exam_id, user_id)
    if meta_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam not found or access denied",
        )

    meta = dict(meta_row)
    meta["variant_id"] = None
    meta["generation_id"] = None
    meta["display_label"] = "Original Exam (V0)"

    rows = await db.fetch(_ORIGINAL_EXAM_QUESTIONS_SQL, exam_id)
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Exam has no questions to export",
        )

    return meta, _group_question_rows(rows)


# Manually graded questions carry no lettered choices, so the printed exam has
# to give the student somewhere to write instead. Fill in the blank puts every
# blank on one line, in the order they appear in the sentence above, so the
# markers and the slots read in the same order; short answer gets stacked
# full-width lines, since there is one answer to write.
#
# Kept in step with the frontend's QuestionWriteInArea, which draws the same
# thing on every on-screen paper preview.
_WRITE_IN_RULE = "_" * 66
_BLANK_RULE = "_" * 20
_SHORT_ANSWER_LINE_COUNT = 3

#: Answer-key placeholder for questions whose marks are entered by hand.
MANUAL_GRADING_ANSWER_KEY_TEXT = "Graded manually"


def _needs_write_in_area(question: dict[str, Any]) -> bool:
    """True when the exported question needs a write-in area, not choices.

    Keyed off the absence of displayed options rather than question_type alone,
    so a question that has lost its options for any other reason still exports
    with somewhere to write instead of nothing at all. What that question is
    worth on the answer key is a separate question -- see _is_manually_graded.
    """
    return not question["options"]


def _is_manually_graded(question: dict[str, Any]) -> bool:
    """True when the question's marks really are entered by a grader.

    The type, not the layout. A multiple choice question whose options never
    got mapped also exports with no choices to letter, and answering that with
    "Graded manually" presented a broken question as a deliberate one: nobody
    grades it by hand, and the answer key stopped saying anything was wrong.
    """
    return question.get("question_type") in MANUALLY_GRADED_QUESTION_TYPES


def _write_in_area(question: dict[str, Any]) -> tuple[str, list[str]] | None:
    """(heading, ruled lines) for a write-in question, None for lettered ones.

    A fill in the blank question returns a single line holding every blank, so
    the slots sit side by side the way the sentence reads. Long enough that the
    line wraps rather than running off the page, which a Paragraph handles.
    """
    if not _needs_write_in_area(question):
        return None

    blank_keys = question.get("blank_keys") or []
    if question.get("question_type") == "cloze" and blank_keys:
        slots = "     ".join(f"({key}) {_BLANK_RULE}" for key in blank_keys)
        return "Answer:", [slots]

    return "Answer:", [_WRITE_IN_RULE] * _SHORT_ANSWER_LINE_COUNT


def _answer_key_text(question: dict[str, Any]) -> str:
    if _is_manually_graded(question):
        return MANUAL_GRADING_ANSWER_KEY_TEXT
    return ", ".join(question["correct_labels"]) or "—"


# ---------------------------------------------------------------------------
# Front page
# ---------------------------------------------------------------------------
#
# What the cover page says, in one place, because three renderers draw it: the
# PDF and DOCX builders below, and the on-screen preview in the frontend's
# ExamFrontPage.jsx. The exported cover used to be its own older design -- it
# showed Variant ID and Generation ID, which are database identifiers of no use
# to a student, and left out the course, the term and section, the date, and
# every line a student writes their name and signature on. Keep these in step
# with ExamFrontPage.jsx: the preview is what an instructor approves before
# printing, so a paper that disagrees with it is a paper nobody approved.

_LETTERHEAD_LINES = ("The University of British Columbia", "Okanagan Campus")

_STUDENT_INFO_FIELDS = ("Family Name", "First Name", "Student Number")
_SIGNATURE_FIELD = "Signature"

_INSTRUCTIONS_HEADING = "Instructions to Students"
_STANDARD_RULES_HEADING = "Standard Rules"

# Type and spacing transcribed from ExamFrontPage.module.css rather than
# eyeballed, so a change there can be carried across by reading off the same
# numbers. The preview's page is 816px wide at 96px/in, which makes 1px = 0.75pt
# and 1rem = 16px = 12pt.
#
# Two things do not carry over. ReportLab's Paragraph has no letter-spacing, so
# the labels' 0.05-0.06em tracking is dropped -- at 8.6pt that is half a point,
# invisible in print. And Georgia is not one of the 14 built-in PDF fonts, so
# the PDF uses Times, which is the next family in the preview's own font stack.

_PX = 0.75  # px -> pt

_PAGE_SIDE_MARGIN = 76 * _PX
_PAGE_VERTICAL_MARGIN = 96 * _PX
#: US Letter (612pt) less both side margins -- what a full-width rule spans.
_CONTENT_WIDTH = 612 - 2 * _PAGE_SIDE_MARGIN

_SERIF = "Times-Roman"
_SERIF_BOLD = "Times-Bold"
_SERIF_ITALIC = "Times-Italic"
_DOCX_SERIF = "Georgia"

_INK = colors.HexColor("#1a1a1a")
_MUTED = colors.HexColor("#4a4a4a")
_INTEGRITY_INK = colors.HexColor("#333333")
_HAIRLINE = colors.HexColor("#d0d0d0")

_DOCX_INK = RGBColor(0x1A, 0x1A, 0x1A)
_DOCX_MUTED = RGBColor(0x4A, 0x4A, 0x4A)
_DOCX_INTEGRITY_INK = RGBColor(0x33, 0x33, 0x33)
_DOCX_INK_HEX = "1A1A1A"
_DOCX_HAIRLINE_HEX = "D0D0D0"

_BODY_SIZE = 15 * _PX          # .page font-size
_BODY_LEADING = _BODY_SIZE * 1.5
_UNIVERSITY_SIZE = 18.4 * _PX  # .university 1.15rem
_CAMPUS_SIZE = 15.2 * _PX      # .campus 0.95rem
_COURSE_SIZE = 16.8 * _PX      # .courseName 1.05rem
_TERM_SIZE = 14.4 * _PX        # .termLine 0.9rem
_TITLE_SIZE = 24 * _PX         # .examTitle 1.5rem
_FACT_LABEL_SIZE = 11.52 * _PX  # .factLabel 0.72rem
_FACT_VALUE_SIZE = 15.2 * _PX  # .factValue 0.95rem
_FIELD_LABEL_SIZE = 12.48 * _PX  # .studentInfoField 0.78rem
_SECTION_HEADING_SIZE = 16 * _PX  # .sectionHeading 1rem

_FACTS_RULE_WIDTH = 1.5 * _PX   # .factsRow border-top/bottom
_FILL_RULE_WIDTH = 1 * _PX      # .fillLine border-bottom
_FIELD_GAP = 24 * _PX           # .studentInfoRow gap 1.5rem
#: Clearance between a field's label and its rule -- .studentInfoField gap.
#: Room for handwriting, not just typographic separation: a student writes above
#: the rule, and label-on-top-of-line leaves nowhere to do it.
_FIELD_WRITING_SPACE = 28 * _PX
#: .factsRow padding: 0.9rem inside the rule above and the rule below.
_FACTS_ROW_PADDING = 14.4 * _PX
#: .integritySection .studentInfoField max-width
_SIGNATURE_WIDTH = 320 * _PX


def _front_page_course_lines(meta: dict[str, Any]) -> list[str]:
    """Course name, then term/section -- each omitted when it has no value."""
    lines = []
    if meta.get("course_name"):
        lines.append(str(meta["course_name"]))

    term_parts = []
    if meta.get("offering_term") and meta.get("offering_year"):
        term_parts.append(f"{meta['offering_term']} {meta['offering_year']}")
    if meta.get("offering_section"):
        term_parts.append(f"Section {meta['offering_section']}")
    if term_parts:
        lines.append(" · ".join(term_parts))

    return lines


def _front_page_title(meta: dict[str, Any]) -> str:
    """"Midterm — V1": the title carries which paper this is, as on screen."""
    title = meta.get("exam_title") or "Untitled Exam"
    label = meta.get("display_label")
    return f"{title} — {label}" if label else title


def _format_exam_date(value: Any) -> str | None:
    """"Thursday, January 15, 2030", matching the preview's date formatting."""
    if not value:
        return None
    if isinstance(value, str):
        return value
    # Not strftime("%-d"): the padding flag is platform-specific.
    return f"{value:%A, %B} {value.day}, {value.year}"


def _format_total_marks(value: Any) -> str | None:
    """Two decimal places at most, trailing zeros dropped -- 51.50 reads 51.5."""
    if value is None:
        return None
    try:
        number = Decimal(str(value)).quantize(Decimal("0.01"))
    except (ArithmeticError, ValueError):
        return None
    return f"{number.normalize():f}"


def _front_page_facts(meta: dict[str, Any]) -> list[tuple[str, str]]:
    """(label, value) for the Date / Time Allowed / Total Marks row.

    A fact with no stored value prints as an empty cell rather than a dash or a
    rule: an invigilator writes Time Allowed in on the day, and a placeholder
    only gets in the way of that.
    """
    return [
        ("Date", _format_exam_date(meta.get("exam_date")) or ""),
        ("Time Allowed", ""),
        ("Total Marks", _format_total_marks(meta.get("total_marks")) or ""),
    ]


def _front_page_sections(meta: dict[str, Any]) -> list[tuple[str, str]]:
    """(heading, html) for the headed rich-text sections, in printed order.

    Instructions is dropped entirely when an instructor wrote none: a heading
    over a line saying there is nothing to read is wasted space on paper a
    student has to work through. Standard Rules does render uncustomized,
    because its default is real content.
    """
    sections = []

    if meta.get("instructions"):
        sections.append((_INSTRUCTIONS_HEADING, meta["instructions"]))

    sections.append(
        (_STANDARD_RULES_HEADING, meta.get("standard_rules") or DEFAULT_STANDARD_RULES_HTML)
    )

    return sections


def _front_page_integrity_html(meta: dict[str, Any]) -> str:
    """The integrity statement, which carries no heading of its own.

    It sits below a hairline in its own block on the preview, set in italics --
    a declaration the student signs, not another section to read.
    """
    return meta.get("integrity_statement") or DEFAULT_INTEGRITY_STATEMENT_HTML


# ---------------------------------------------------------------------------
# PDF generation
# ---------------------------------------------------------------------------

def _pdf_gapped_columns(
    cells: list[Any],
    *,
    gap: float,
    total_width: float,
    trailing_slack: float = 0.0,
) -> tuple[list[list[Any]], list[float], list[tuple], list[int]]:
    """Lay cells across `total_width` with real gaps between them.

    Returns (rows, colWidths, style commands, indices of the content columns) for
    a table whose gaps are their own empty columns. A rule drawn under a content
    column therefore stops at the gap instead of running through it, which is
    what the preview's separately underlined name fields look like.
    """
    count = len(cells)
    usable = total_width - trailing_slack - gap * (count - 1)
    column_width = usable / count

    row: list[Any] = []
    widths: list[float] = []
    content_columns: list[int] = []
    for index, cell in enumerate(cells):
        if index:
            row.append("")
            widths.append(gap)
        content_columns.append(len(row))
        row.append(cell)
        widths.append(column_width)

    if trailing_slack:
        row.append("")
        widths.append(trailing_slack)

    commands = [
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
    ]
    return [row], widths, commands, content_columns


def _pdf_title_markup(meta: dict[str, Any]) -> str:
    """The title bold, the variant tag beside it neither bold nor black.

    .examTitle is bold; .variantTag inside it resets to weight 400 and the muted
    ink, so the paper reads as one exam with a variant rather than two headings.
    """
    title = _xml_escape(meta.get("exam_title") or "Untitled Exam")
    label = meta.get("display_label")
    if not label:
        return f"<b>{title}</b>"
    return (
        f"<b>{title}</b>"
        f'<font color="#4a4a4a"> — {_xml_escape(str(label))}</font>'
    )


def _pdf_facts_row(
    meta: dict[str, Any],
    label_style: ParagraphStyle,
    value_style: ParagraphStyle,
) -> Table:
    """Date / Time Allowed / Total Marks between two rules, label above value.

    .factsRow: a 1.5px rule top and bottom, 0.9rem of padding inside each, three
    equal cells reading across the page.
    """
    facts = _front_page_facts(meta)
    label_cells = [Paragraph(_xml_escape(label.upper()), label_style) for label, _ in facts]
    value_cells = [Paragraph(_xml_escape(value), value_style) for _, value in facts]

    (label_row, widths, commands, _columns) = _pdf_gapped_columns(
        label_cells, gap=16 * _PX, total_width=_CONTENT_WIDTH
    )
    value_row = list(label_row[0])
    for column, cell in zip(
        [index for index, width in enumerate(widths) if width != 16 * _PX], value_cells
    ):
        value_row[column] = cell

    table = Table([label_row[0], value_row], colWidths=widths)
    table.setStyle(
        TableStyle(
            commands
            + [
                # .factCell gap 0.2rem, then .factsRow padding 0.9rem 0.
                ("TOPPADDING", (0, 0), (-1, 0), 14.4 * _PX),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 3.2 * _PX),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 14.4 * _PX),
                ("LINEABOVE", (0, 0), (-1, 0), _FACTS_RULE_WIDTH, _INK),
                ("LINEBELOW", (0, 1), (-1, 1), _FACTS_RULE_WIDTH, _INK),
            ]
        )
    )
    return table


def _pdf_fill_field_row(
    labels: tuple[str, ...],
    label_style: ParagraphStyle,
    *,
    total_width: float,
) -> Table:
    """Labelled ruled lines for a student to write on, side by side.

    Label above its own rule, one rule per field with a gap between them --
    .studentInfoRow / .studentInfoField / .fillLine on the preview.
    """
    trailing_slack = max(0.0, total_width - _CONTENT_WIDTH)
    label_cells = [Paragraph(_xml_escape(label.upper()), label_style) for label in labels]

    (label_row, widths, commands, content_columns) = _pdf_gapped_columns(
        label_cells,
        gap=_FIELD_GAP,
        total_width=_CONTENT_WIDTH,
        trailing_slack=trailing_slack,
    )
    # .studentInfoField gap: 0.4rem between the label and the rule below it.
    rule_row = ["" for _ in label_row]

    table = Table(
        [label_row[0], rule_row],
        colWidths=widths,
        rowHeights=[None, _FIELD_WRITING_SPACE],
    )
    style = list(commands)
    for column in content_columns:
        style.append(
            ("LINEBELOW", (column, 1), (column, 1), _FILL_RULE_WIDTH, _INK)
        )
    table.setStyle(TableStyle(style))
    return table


def _build_pdf(meta: dict[str, Any], questions: list[dict[str, Any]]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=_PAGE_SIDE_MARGIN,
        rightMargin=_PAGE_SIDE_MARGIN,
        topMargin=_PAGE_VERTICAL_MARGIN,
        bottomMargin=_PAGE_VERTICAL_MARGIN,
    )

    base = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "ExamTitle",
        parent=base["Title"],
        fontName=_SERIF,
        fontSize=_TITLE_SIZE,
        leading=_TITLE_SIZE * 1.3,
        textColor=_INK,
        spaceAfter=24 * _PX,  # .examTitle margin-bottom 1.5rem
    )
    instructions_style = ParagraphStyle(
        "Instructions",
        parent=base["Normal"],
        fontName=_SERIF,
        fontSize=_BODY_SIZE,
        leading=_BODY_LEADING,
        textColor=_INK,
        spaceAfter=14.4 * _PX,  # .instructionsText margin-bottom 0.9rem
    )
    rich_list_item_style = ParagraphStyle(
        "InstructionsListItem",
        parent=instructions_style,
        spaceAfter=5.6 * _PX,  # .standardRules li margin-bottom 0.35rem
    )
    section_label_style = ParagraphStyle(
        "SectionLabel",
        parent=base["Normal"],
        fontName=_SERIF_BOLD,
        fontSize=_SECTION_HEADING_SIZE,
        leading=_SECTION_HEADING_SIZE * 1.3,
        textColor=_INK,
        spaceAfter=9.6 * _PX,  # .sectionHeading margin-bottom 0.6rem
    )
    question_style = ParagraphStyle(
        "Question",
        parent=base["Normal"],
        fontSize=11,
        leading=15,
        # Separates each question from the one above it. This has to live on
        # the question rather than as a trailing Spacer after the options: a
        # trailing spacer on a full page overflows onto a page of its own,
        # which the PageBreak before the Answer Key then turns into a blank
        # page. spaceBefore is dropped at the top of a frame, so it can't.
        spaceBefore=8,
        spaceAfter=4,
        # Serif throughout, as on the preview's paper: the exported document is
        # the same sheet, not a differently-set one.
        fontName=_SERIF_BOLD,
        textColor=_INK,
    )
    option_style = ParagraphStyle(
        "Option",
        parent=base["Normal"],
        fontName=_SERIF,
        fontSize=10,
        leading=14,
        leftIndent=16,
        spaceAfter=2,
        textColor=_INK,
    )
    # Write-in area heading ("Answer:" / "Answers:"), indented to line up with
    # the ruled lines below it rather than with the question text.
    write_in_heading_style = ParagraphStyle(
        "WriteInHeading",
        parent=option_style,
        fontName=_SERIF_BOLD,
        spaceBefore=2,
        spaceAfter=4,
    )
    answer_key_header_style = ParagraphStyle(
        "AKHeader",
        parent=base["Heading2"],
        fontName=_SERIF_BOLD,
        fontSize=13,
        # Avoid a second blank page when the questions already flow to the
        # top of a new page before the answer key.
        pageBreakBefore=1,
        spaceBefore=24,
        spaceAfter=8,
    )

    # --- Front page styles, read off ExamFrontPage.module.css ---
    university_style = ParagraphStyle(
        "University",
        parent=base["Normal"],
        fontName=_SERIF_BOLD,
        fontSize=_UNIVERSITY_SIZE,
        leading=_UNIVERSITY_SIZE * 1.3,
        textColor=_INK,
        alignment=1,
        spaceAfter=2.4 * _PX,  # .campus margin-top 0.15rem
    )
    campus_style = ParagraphStyle(
        "Campus",
        parent=university_style,
        fontName=_SERIF,
        fontSize=_CAMPUS_SIZE,
        leading=_CAMPUS_SIZE * 1.3,
        textColor=_MUTED,
        spaceAfter=28 * _PX,  # .letterhead margin-bottom 1.75rem
    )
    course_style = ParagraphStyle(
        "Course",
        parent=university_style,
        fontSize=_COURSE_SIZE,
        leading=_COURSE_SIZE * 1.3,
        spaceAfter=3.2 * _PX,  # .termLine margin-top 0.2rem
    )
    term_style = ParagraphStyle(
        "Term",
        parent=campus_style,
        fontSize=_TERM_SIZE,
        leading=_TERM_SIZE * 1.3,
        spaceAfter=24 * _PX,  # .courseBlock margin-bottom 1.5rem
    )
    fact_label_style = ParagraphStyle(
        "FactLabel",
        parent=base["Normal"],
        fontName=_SERIF,
        fontSize=_FACT_LABEL_SIZE,
        leading=_FACT_LABEL_SIZE * 1.4,
        textColor=_MUTED,
    )
    fact_value_style = ParagraphStyle(
        "FactValue",
        parent=fact_label_style,
        fontName=_SERIF_BOLD,
        fontSize=_FACT_VALUE_SIZE,
        leading=_FACT_VALUE_SIZE * 1.3,
        textColor=_INK,
    )
    field_label_style = ParagraphStyle(
        "FieldLabel",
        parent=fact_label_style,
        fontSize=_FIELD_LABEL_SIZE,
        leading=_FIELD_LABEL_SIZE * 1.4,
    )
    integrity_style = ParagraphStyle(
        "Integrity",
        parent=base["Normal"],
        fontName=_SERIF_ITALIC,
        fontSize=_BODY_SIZE,
        leading=_BODY_LEADING,
        textColor=_INTEGRITY_INK,
        spaceAfter=16 * _PX,  # .integritySection gap 1rem
    )

    story = []

    # --- Front page ---
    story.append(Paragraph(_LETTERHEAD_LINES[0], university_style))
    story.append(Paragraph(_LETTERHEAD_LINES[1], campus_style))

    course_lines = _front_page_course_lines(meta)
    for index, line in enumerate(course_lines):
        story.append(
            Paragraph(
                _xml_escape(line),
                course_style if index == 0 else term_style,
            )
        )
    if course_lines:
        # A course name with no term line below it still needs the block's
        # bottom margin, which term_style would otherwise have carried.
        if len(course_lines) == 1:
            story.append(Spacer(1, 24 * _PX - 3.2 * _PX))
    story.append(Paragraph(_pdf_title_markup(meta), title_style))

    story.append(_pdf_facts_row(meta, fact_label_style, fact_value_style))
    story.append(Spacer(1, 24 * _PX))  # .factsRow margin-bottom 1.5rem

    story.append(
        _pdf_fill_field_row(
            _STUDENT_INFO_FIELDS, field_label_style, total_width=_CONTENT_WIDTH
        )
    )
    story.append(Spacer(1, 32 * _PX))  # .studentInfoRow margin-bottom 2rem

    # --- Instructions / Standard Rules ---
    for heading, html in _front_page_sections(meta):
        story.append(Paragraph(heading.upper(), section_label_style))
        story.extend(
            _rich_text_to_pdf_flowables(html, instructions_style, rich_list_item_style)
        )

    # --- Academic integrity declaration ---
    # Below a hairline, in italics, with no heading of its own: the preview's
    # .integritySection. What the student signs, not another section to read.
    story.append(Spacer(1, 32 * _PX - 14.4 * _PX))
    story.append(HRFlowable(width="100%", thickness=_FILL_RULE_WIDTH, color=_HAIRLINE,
                            spaceBefore=0, spaceAfter=20 * _PX))
    story.extend(
        _rich_text_to_pdf_flowables(
            _front_page_integrity_html(meta), integrity_style, rich_list_item_style
        )
    )
    story.append(
        _pdf_fill_field_row(
            (_SIGNATURE_FIELD,), field_label_style, total_width=_SIGNATURE_WIDTH
        )
    )
    # The cover is a sheet of its own, as on the preview, where ExamFrontPage
    # renders a full page and the questions begin on the next one.
    story.append(PageBreak())

    # --- Questions ---
    # Each question is one block, so a page break can never land between the
    # question text and its choices or write-in area: the whole question moves
    # to the next page instead. KeepTogether degrades to a normal split for a
    # question too tall to fit a page on its own, rather than looping forever.
    for q in questions:
        block: list[Any] = [
            Paragraph(f"{q['question_number']}. {q['question_text']}", question_style)
        ]
        for opt in q["options"]:
            block.append(Paragraph(f"{opt['label']}.  {opt['text']}", option_style))

        write_in = _write_in_area(q)
        if write_in is not None:
            heading, rules = write_in
            block.append(Paragraph(heading, write_in_heading_style))
            for rule in rules:
                block.append(Paragraph(rule, option_style))

        story.append(KeepTogether(block))

    # --- Answer Key ---
    story.append(Paragraph("Answer Key", answer_key_header_style))
    ak_data = [["Q#", "Answer"]] + [
        [str(q["question_number"]), _answer_key_text(q)]
        for q in questions
    ]
    # Manually graded rows carry a phrase rather than a letter, so the answer
    # column has to be wide enough not to clip it.
    ak_table = Table(ak_data, colWidths=[0.6 * inch, 1.6 * inch])
    ak_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a5f")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 10),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f0f4f8")]),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cccccc")),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(ak_table)

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# DOCX generation
# ---------------------------------------------------------------------------

def _add_docx_spacer(doc, height_pt: float) -> None:
    """An empty paragraph standing in for a CSS bottom margin."""
    para = doc.add_paragraph()
    para.paragraph_format.space_before = Pt(0)
    para.paragraph_format.space_after = Pt(0)
    para.paragraph_format.line_spacing = Pt(height_pt)


def _add_docx_hairline(doc, *, space_before: float, space_after: float) -> None:
    """The thin rule the integrity declaration sits below."""
    para = doc.add_paragraph()
    para.paragraph_format.space_before = Pt(space_before)
    para.paragraph_format.space_after = Pt(space_after)

    borders = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "0")
    bottom.set(qn("w:color"), _DOCX_HAIRLINE_HEX)
    borders.append(bottom)
    para._p.get_or_add_pPr().append(borders)


def _set_docx_cell_border(cell, edge: str, *, width_eighths: int, color: str) -> None:
    """Draw one border edge on a table cell.

    python-docx exposes no border API, so the w:tcBorders element is written
    directly. Widths are in eighths of a point, as the format defines them.
    """
    properties = cell._tc.get_or_add_tcPr()
    borders = properties.find(qn("w:tcBorders"))
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        properties.append(borders)

    element = OxmlElement(f"w:{edge}")
    element.set(qn("w:val"), "single")
    element.set(qn("w:sz"), str(width_eighths))
    element.set(qn("w:space"), "0")
    element.set(qn("w:color"), color)
    borders.append(element)


def _docx_label_run(cell, text: str, *, size_pt: float) -> None:
    """An uppercase muted field label, as .factLabel / .studentInfoField."""
    run = cell.paragraphs[0].add_run(text.upper())
    run.font.size = Pt(size_pt)
    run.font.color.rgb = _DOCX_MUTED


def _add_docx_facts_row(doc, facts: list[tuple[str, str]]) -> None:
    """Date / Time Allowed / Total Marks between two rules, label above value.

    The same shape the PDF draws and the preview lays out -- .factsRow's 1.5px
    rule above and below, three equal cells reading across the page.
    """
    table = doc.add_table(rows=2, cols=len(facts))
    for column, (label, value) in enumerate(facts):
        label_cell = table.rows[0].cells[column]
        _docx_label_run(label_cell, label, size_pt=_FACT_LABEL_SIZE)
        # .factsRow's 0.9rem of padding inside each rule. Word puts a cell's
        # text hard against its border without this, which reads as the rule
        # underlining the label rather than framing the row.
        label_cell.paragraphs[0].paragraph_format.space_before = Pt(_FACTS_ROW_PADDING)
        _set_docx_cell_border(
            label_cell, "top", width_eighths=12, color=_DOCX_INK_HEX
        )

        value_cell = table.rows[1].cells[column]
        value_run = value_cell.paragraphs[0].add_run(value)
        value_run.bold = True
        value_run.font.size = Pt(_FACT_VALUE_SIZE)
        value_cell.paragraphs[0].paragraph_format.space_after = Pt(_FACTS_ROW_PADDING)
        _set_docx_cell_border(
            value_cell, "bottom", width_eighths=12, color=_DOCX_INK_HEX
        )


def _add_docx_fill_field_row(
    doc, labels: tuple[str, ...], *, total_width: float = _CONTENT_WIDTH
) -> None:
    """Labelled ruled lines for a student to write on, side by side.

    A cell border under each field rather than a run of underscores, so the rule
    is the field's own width -- .studentInfoRow / .fillLine on the preview.

    The gaps between fields are empty columns of their own, as in the PDF. Word
    draws adjacent cell borders as one continuous edge, so without them the three
    rules join into a single line across the page.
    """
    count = len(labels)
    trailing_slack = max(0.0, _CONTENT_WIDTH - total_width)
    field_width = (total_width - _FIELD_GAP * (count - 1)) / count

    widths = []
    field_columns = []
    for index in range(count):
        if index:
            widths.append(_FIELD_GAP)
        field_columns.append(len(widths))
        widths.append(field_width)
    if trailing_slack:
        widths.append(trailing_slack)

    table = doc.add_table(rows=2, cols=len(widths))
    table.autofit = False
    for row in table.rows:
        for column, width in enumerate(widths):
            row.cells[column].width = Pt(width)

    # An exact row height rather than space_before on the rule's paragraph: the
    # paragraph's own line box would sit on top of that spacing, making the DOCX
    # gap half again as tall as the PDF's for the same number.
    rule_row = table.rows[1]
    rule_row.height = Pt(_FIELD_WRITING_SPACE)
    rule_row.height_rule = WD_ROW_HEIGHT_RULE.EXACTLY

    for label, column in zip(labels, field_columns):
        _docx_label_run(table.rows[0].cells[column], label, size_pt=_FIELD_LABEL_SIZE)
        rule_cell = rule_row.cells[column]
        rule_paragraph = rule_cell.paragraphs[0]
        rule_paragraph.paragraph_format.space_before = Pt(0)
        rule_paragraph.paragraph_format.space_after = Pt(0)
        # Small enough that the empty paragraph cannot push past the exact row
        # height above and get clipped.
        rule_paragraph.add_run("").font.size = Pt(2)
        _set_docx_cell_border(
            rule_cell, "bottom", width_eighths=8, color=_DOCX_INK_HEX
        )


def _add_docx_write_in_area(doc, question: dict[str, Any]) -> list:
    """Draw the heading and ruled lines a write-in question needs, if any.

    Returns the paragraphs it added, so the caller can keep them with the
    question they belong to across a page break.
    """
    write_in = _write_in_area(question)
    if write_in is None:
        return []

    heading, rules = write_in
    heading_para = doc.add_paragraph()
    heading_para.paragraph_format.left_indent = Pt(24)
    heading_run = heading_para.add_run(heading)
    heading_run.bold = True
    heading_run.font.size = Pt(10)
    added = [heading_para]

    for rule in rules:
        rule_para = doc.add_paragraph()
        rule_para.paragraph_format.left_indent = Pt(24)
        rule_para.add_run(rule).font.size = Pt(10)
        added.append(rule_para)

    return added


def _build_docx(meta: dict[str, Any], questions: list[dict[str, Any]]) -> bytes:
    doc = Document()

    # The same text block the PDF uses, which is the preview's .page padding.
    for section in doc.sections:
        section.top_margin = Pt(_PAGE_VERTICAL_MARGIN)
        section.bottom_margin = Pt(_PAGE_VERTICAL_MARGIN)
        section.left_margin = Pt(_PAGE_SIDE_MARGIN)
        section.right_margin = Pt(_PAGE_SIDE_MARGIN)

    # Serif throughout, as on the preview's paper -- Georgia is the family its
    # stylesheet asks for first, and Word has it.
    normal = doc.styles["Normal"]
    normal.font.name = _DOCX_SERIF
    normal.font.size = Pt(_BODY_SIZE)
    normal.font.color.rgb = _DOCX_INK

    # --- Front page ---
    def add_centred(text: str, *, size_pt: float, bold: bool = False, muted: bool = False):
        para = doc.add_paragraph()
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        para.paragraph_format.space_before = Pt(0)
        para.paragraph_format.space_after = Pt(0)
        run = para.add_run(text)
        run.bold = bold
        run.font.size = Pt(size_pt)
        if muted:
            run.font.color.rgb = _DOCX_MUTED
        return para

    add_centred(_LETTERHEAD_LINES[0], size_pt=_UNIVERSITY_SIZE, bold=True)
    campus = add_centred(_LETTERHEAD_LINES[1], size_pt=_CAMPUS_SIZE, muted=True)
    campus.paragraph_format.space_after = Pt(28 * _PX)

    course_lines = _front_page_course_lines(meta)
    for index, line in enumerate(course_lines):
        para = (
            add_centred(line, size_pt=_COURSE_SIZE, bold=True)
            if index == 0
            else add_centred(line, size_pt=_TERM_SIZE, muted=True)
        )
    if course_lines:
        para.paragraph_format.space_after = Pt(24 * _PX)

    title_para = doc.add_paragraph()
    title_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_para.paragraph_format.space_after = Pt(24 * _PX)
    title_run = title_para.add_run(meta.get("exam_title") or "Untitled Exam")
    title_run.bold = True
    title_run.font.size = Pt(_TITLE_SIZE)
    if meta.get("display_label"):
        # .variantTag: same size, but neither bold nor black.
        tag_run = title_para.add_run(f" — {meta['display_label']}")
        tag_run.font.size = Pt(_TITLE_SIZE)
        tag_run.font.color.rgb = _DOCX_MUTED

    _add_docx_facts_row(doc, _front_page_facts(meta))
    _add_docx_spacer(doc, 24 * _PX)
    _add_docx_fill_field_row(doc, _STUDENT_INFO_FIELDS)
    _add_docx_spacer(doc, 32 * _PX)

    # --- Instructions / Standard Rules ---
    def add_section_label(text: str) -> None:
        label_para = doc.add_paragraph()
        label_run = label_para.add_run(text.upper())
        label_run.bold = True
        label_run.font.size = Pt(_SECTION_HEADING_SIZE)
        label_para.paragraph_format.space_before = Pt(0)
        label_para.paragraph_format.space_after = Pt(9.6 * _PX)

    for heading, html in _front_page_sections(meta):
        add_section_label(heading)
        _rich_text_to_docx_paragraphs(doc, html, font_size_pt=_BODY_SIZE)

    # --- Academic integrity declaration ---
    # Below a hairline, in italics, with no heading of its own: the preview's
    # .integritySection. What the student signs, not another section to read.
    _add_docx_hairline(doc, space_before=32 * _PX - 14.4 * _PX, space_after=20 * _PX)
    _rich_text_to_docx_paragraphs(
        doc,
        _front_page_integrity_html(meta),
        font_size_pt=_BODY_SIZE,
        italic=True,
        color=_DOCX_INTEGRITY_INK,
    )
    _add_docx_spacer(doc, 16 * _PX)
    _add_docx_fill_field_row(doc, (_SIGNATURE_FIELD,), total_width=_SIGNATURE_WIDTH)

    # The cover is a sheet of its own, as on the preview.
    doc.add_page_break()

    # --- Questions ---
    for q in questions:
        q_para = doc.add_paragraph()
        # Same reasoning as the PDF builder's question spaceBefore. The gap
        # between questions used to be a trailing empty paragraph appended
        # after each one, which put an empty paragraph between the last
        # question and the hard page break below. An empty paragraph that
        # lands at the top of a page leaves that page otherwise blank, which
        # is what produced the extra page before the Answer Key in the PDF.
        # Paragraph spacing cannot do that because Word drops it at a page
        # boundary.
        q_para.paragraph_format.space_before = Pt(8)
        q_run = q_para.add_run(f"{q['question_number']}. {q['question_text']}")
        q_run.bold = True
        q_run.font.size = Pt(11)

        # Word decides pagination itself, so the PDF's KeepTogether has no
        # equivalent; keep_with_next on every line of a question but its last
        # is what stops a break landing between the question and its choices.
        question_paragraphs = [q_para]

        for opt in q["options"]:
            opt_para = doc.add_paragraph(style="List Bullet")
            opt_para.paragraph_format.left_indent = Pt(24)
            opt_run = opt_para.add_run(f"{opt['label']}.  {opt['text']}")
            opt_run.font.size = Pt(10)
            question_paragraphs.append(opt_para)

        question_paragraphs.extend(_add_docx_write_in_area(doc, q))

        for para in question_paragraphs[:-1]:
            para.paragraph_format.keep_with_next = True

    # --- Answer Key ---
    doc.add_page_break()
    doc.add_heading("Answer Key", level=2)

    table = doc.add_table(rows=1, cols=2)
    table.style = "Table Grid"
    hdr = table.rows[0].cells
    hdr[0].text = "Q#"
    hdr[1].text = "Answer"
    for cell in hdr:
        run = cell.paragraphs[0].runs[0]
        run.bold = True
        run.font.size = Pt(10)

    for q in questions:
        row = table.add_row().cells
        row[0].text = str(q["question_number"])
        row[1].text = _answer_key_text(q)
        for cell in row:
            cell.paragraphs[0].runs[0].font.size = Pt(10)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/{exam_id}/variants/{variant_id}/pdf")
async def export_variant_pdf(
    exam_id: int,
    variant_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download an instructor PDF copy for one exam variant, including answer key."""
    user_id = int(current_user["sub"])
    meta, questions = await _load_variant_data(db, exam_id, variant_id, user_id)

    # _build_pdf is synchronous, CPU-bound reportlab rendering — running it
    # directly here would block the event loop (and every other concurrent
    # request on this worker process) for the duration of the render.
    pdf_bytes = await run_in_threadpool(_build_pdf, meta, questions)
    filename = f"exam_{exam_id}_variant_{meta['display_label']}_instructor_key.pdf"

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{exam_id}/variants/{variant_id}/docx")
async def export_variant_docx(
    exam_id: int,
    variant_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download an instructor DOCX copy for one exam variant, including answer key."""
    user_id = int(current_user["sub"])
    meta, questions = await _load_variant_data(db, exam_id, variant_id, user_id)

    # Same reasoning as _build_pdf above: synchronous python-docx rendering
    # must not run directly on the event loop.
    docx_bytes = await run_in_threadpool(_build_docx, meta, questions)
    filename = f"exam_{exam_id}_variant_{meta['display_label']}_instructor_key.docx"

    return StreamingResponse(
        io.BytesIO(docx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{exam_id}/original/pdf")
async def export_original_exam_pdf(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download an instructor PDF copy of the original (unshuffled) exam, including answer key."""
    user_id = int(current_user["sub"])
    meta, questions = await _load_original_exam_data(db, exam_id, user_id)

    # _build_pdf is synchronous, CPU-bound reportlab rendering — running it
    # directly here would block the event loop (and every other concurrent
    # request on this worker process) for the duration of the render.
    pdf_bytes = await run_in_threadpool(_build_pdf, meta, questions)
    filename = f"exam_{exam_id}_original_instructor_key.pdf"

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{exam_id}/original/docx")
async def export_original_exam_docx(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download an instructor DOCX copy of the original (unshuffled) exam, including answer key."""
    user_id = int(current_user["sub"])
    meta, questions = await _load_original_exam_data(db, exam_id, user_id)

    # Same reasoning as _build_pdf above: synchronous python-docx rendering
    # must not run directly on the event loop.
    docx_bytes = await run_in_threadpool(_build_docx, meta, questions)
    filename = f"exam_{exam_id}_original_instructor_key.docx"

    return StreamingResponse(
        io.BytesIO(docx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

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
from typing import Any
from xml.sax.saxutils import escape as _xml_escape

from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    ListFlowable,
    ListItem,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.lib import colors

from app.auth_utils import require_instructor
from app.database import get_db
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


def _apply_docx_run(run, run_data, font_size_pt: float) -> None:
    run.bold = run_data.bold
    run.italic = run_data.italic
    run.font.size = Pt(font_size_pt)
    face = _DOCX_FONT_MAP.get(run_data.font) if run_data.font else None
    if face:
        run.font.name = face


def _rich_text_to_docx_paragraphs(document: Document, html: str, font_size_pt: float) -> None:
    for kind, payload in _group_list_blocks(parse_rich_text(html)):
        if kind == "paragraph":
            para = document.add_paragraph()
            for run_data in payload.runs:
                _apply_docx_run(para.add_run(run_data.text), run_data, font_size_pt)
        else:
            style = "List Bullet" if kind == "bullet" else "List Number"
            for block in payload:
                para = document.add_paragraph(style=style)
                for run_data in block.runs:
                    _apply_docx_run(para.add_run(run_data.text), run_data, font_size_pt)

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
        e.total_marks
    FROM exam_variant ev
    JOIN exam e ON e.exam_id = ev.exam_id
    JOIN course_offering co ON co.offering_id = e.offering_id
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
        e.total_marks
    FROM exam e
    JOIN course_offering co ON co.offering_id = e.offering_id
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


def _is_manually_graded(question: dict[str, Any]) -> bool:
    """True when the exported question needs a write-in area, not choices.

    Keyed off the absence of displayed options rather than question_type alone,
    so a question that has lost its options for any other reason still exports
    with somewhere to write instead of nothing at all.
    """
    return not question["options"]


def _write_in_area(question: dict[str, Any]) -> tuple[str, list[str]] | None:
    """(heading, ruled lines) for a write-in question, None for lettered ones.

    A fill in the blank question returns a single line holding every blank, so
    the slots sit side by side the way the sentence reads. Long enough that the
    line wraps rather than running off the page, which a Paragraph handles.
    """
    if not _is_manually_graded(question):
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
# PDF generation
# ---------------------------------------------------------------------------

def _build_pdf(meta: dict[str, Any], questions: list[dict[str, Any]]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=inch,
        rightMargin=inch,
        topMargin=inch,
        bottomMargin=inch,
    )

    base = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "ExamTitle",
        parent=base["Title"],
        fontSize=18,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "Subtitle",
        parent=base["Normal"],
        fontSize=11,
        textColor=colors.HexColor("#555555"),
        spaceAfter=2,
    )
    instructions_style = ParagraphStyle(
        "Instructions",
        parent=base["Normal"],
        fontSize=10,
        textColor=colors.HexColor("#333333"),
        spaceAfter=6,
        borderPad=6,
    )
    rich_list_item_style = ParagraphStyle(
        "InstructionsListItem",
        parent=instructions_style,
        spaceAfter=2,
    )
    # The last section rendered before the questions (Academic Integrity
    # Statement) needs a bigger spaceAfter than the sections above it, the
    # same way the single instructions_style paragraph used to: a Paragraph's
    # spaceAfter merges with the next flowable's spaceBefore (taking the
    # larger of the two), but a bare Spacer flowable does not participate in
    # that merge and would just add its height on top -- see the git history
    # on this function for the bug that produced.
    trailing_section_style = ParagraphStyle(
        "TrailingSection",
        parent=instructions_style,
        spaceAfter=18,
    )
    section_label_style = ParagraphStyle(
        "SectionLabel",
        parent=base["Normal"],
        fontSize=10,
        fontName="Helvetica-Bold",
        textColor=colors.HexColor("#333333"),
        spaceBefore=8,
        spaceAfter=3,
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
        fontName="Helvetica-Bold",
    )
    option_style = ParagraphStyle(
        "Option",
        parent=base["Normal"],
        fontSize=10,
        leading=14,
        leftIndent=16,
        spaceAfter=2,
    )
    # Write-in area heading ("Answer:" / "Answers:"), indented to line up with
    # the ruled lines below it rather than with the question text.
    write_in_heading_style = ParagraphStyle(
        "WriteInHeading",
        parent=option_style,
        fontName="Helvetica-Bold",
        spaceBefore=2,
        spaceAfter=4,
    )
    answer_key_header_style = ParagraphStyle(
        "AKHeader",
        parent=base["Heading2"],
        fontSize=13,
        # Avoid a second blank page when the questions already flow to the
        # top of a new page before the answer key.
        pageBreakBefore=1,
        spaceBefore=24,
        spaceAfter=8,
    )

    story = []

    # --- Header ---
    story.append(Paragraph(meta["exam_title"], title_style))
    story.append(Paragraph(meta["display_label"], subtitle_style))
    if meta.get("variant_id") is not None:
        story.append(Paragraph(f"Variant ID: {meta['variant_id']}", subtitle_style))
    if meta.get("generation_id") is not None:
        story.append(Paragraph(f"Generation ID: {meta['generation_id']}", subtitle_style))
    if meta.get("exam_date"):
        story.append(Paragraph(f"Date: {meta['exam_date']}", subtitle_style))
    if meta.get("total_marks"):
        story.append(Paragraph(f"Total Marks: {meta['total_marks']}", subtitle_style))
    story.append(Spacer(1, 10))

    # --- Instructions / Standard Rules / Academic Integrity Statement ---
    # Standard Rules and the Integrity Statement always render, even when an
    # instructor never customized them, so the exported document matches
    # what the on-screen front page preview already shows by default.
    if meta.get("instructions"):
        story.append(Paragraph("Instructions", section_label_style))
        story.extend(_rich_text_to_pdf_flowables(meta["instructions"], instructions_style, rich_list_item_style))

    story.append(Paragraph("Standard Rules", section_label_style))
    story.extend(
        _rich_text_to_pdf_flowables(
            meta.get("standard_rules") or DEFAULT_STANDARD_RULES_HTML, instructions_style, rich_list_item_style
        )
    )

    story.append(Paragraph("Academic Integrity Statement", section_label_style))
    story.extend(
        _rich_text_to_pdf_flowables(
            meta.get("integrity_statement") or DEFAULT_INTEGRITY_STATEMENT_HTML,
            trailing_section_style,
            rich_list_item_style,
        )
    )

    # --- Questions ---
    for q in questions:
        story.append(
            Paragraph(f"{q['question_number']}. {q['question_text']}", question_style)
        )
        for opt in q["options"]:
            story.append(
                Paragraph(f"{opt['label']}.  {opt['text']}", option_style)
            )

        write_in = _write_in_area(q)
        if write_in is not None:
            heading, rules = write_in
            story.append(Paragraph(heading, write_in_heading_style))
            for rule in rules:
                story.append(Paragraph(rule, option_style))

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

def _add_docx_write_in_area(doc, question: dict[str, Any]) -> None:
    """Draw the heading and ruled lines a write-in question needs, if any."""
    write_in = _write_in_area(question)
    if write_in is None:
        return

    heading, rules = write_in
    heading_para = doc.add_paragraph()
    heading_para.paragraph_format.left_indent = Pt(24)
    heading_run = heading_para.add_run(heading)
    heading_run.bold = True
    heading_run.font.size = Pt(10)

    for rule in rules:
        rule_para = doc.add_paragraph()
        rule_para.paragraph_format.left_indent = Pt(24)
        rule_para.add_run(rule).font.size = Pt(10)


def _build_docx(meta: dict[str, Any], questions: list[dict[str, Any]]) -> bytes:
    doc = Document()

    # Narrow margins (1 inch)
    for section in doc.sections:
        section.top_margin = Pt(72)
        section.bottom_margin = Pt(72)
        section.left_margin = Pt(72)
        section.right_margin = Pt(72)

    # --- Header ---
    title_para = doc.add_heading(meta["exam_title"], level=1)
    title_para.alignment = WD_ALIGN_PARAGRAPH.CENTER

    sub_parts = [meta["display_label"]]
    if meta.get("variant_id") is not None:
        sub_parts.append(f"Variant ID: {meta['variant_id']}")
    if meta.get("generation_id") is not None:
        sub_parts.append(f"Generation ID: {meta['generation_id']}")
    if meta.get("exam_date"):
        sub_parts.append(f"Date: {meta['exam_date']}")
    if meta.get("total_marks"):
        sub_parts.append(f"Total Marks: {meta['total_marks']}")
    sub_para = doc.add_paragraph("  |  ".join(sub_parts))
    sub_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub_para.runs[0].font.size = Pt(11)

    # --- Instructions / Standard Rules / Academic Integrity Statement ---
    # Standard Rules and the Integrity Statement always render, even when an
    # instructor never customized them, so the exported document matches
    # what the on-screen front page preview already shows by default.
    def add_section_label(text: str) -> None:
        label_para = doc.add_paragraph()
        label_run = label_para.add_run(text)
        label_run.bold = True
        label_run.font.size = Pt(10)
        label_para.paragraph_format.space_before = Pt(8)
        label_para.paragraph_format.space_after = Pt(3)

    if meta.get("instructions"):
        add_section_label("Instructions")
        _rich_text_to_docx_paragraphs(doc, meta["instructions"], font_size_pt=10)

    add_section_label("Standard Rules")
    _rich_text_to_docx_paragraphs(doc, meta.get("standard_rules") or DEFAULT_STANDARD_RULES_HTML, font_size_pt=10)

    add_section_label("Academic Integrity Statement")
    _rich_text_to_docx_paragraphs(doc, meta.get("integrity_statement") or DEFAULT_INTEGRITY_STATEMENT_HTML, font_size_pt=10)

    spacer_para = doc.add_paragraph()
    spacer_para.paragraph_format.space_after = Pt(12)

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

        for opt in q["options"]:
            opt_para = doc.add_paragraph(style="List Bullet")
            opt_para.paragraph_format.left_indent = Pt(24)
            opt_run = opt_para.add_run(f"{opt['label']}.  {opt['text']}")
            opt_run.font.size = Pt(10)

        _add_docx_write_in_area(doc, q)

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

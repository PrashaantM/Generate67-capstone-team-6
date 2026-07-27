from __future__ import annotations

import csv
import io
import re
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER, landscape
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

from app.auth_utils import require_instructor
from app.database import get_db
from app.services.course_access import user_can_access_course
from app.schemas.reports import (
    BulkStudentReportExportRequest,
    ExamReportOverview,
    OfferingReportAvailability,
    StudentReport,
)
from app.services.student_reports import (
    build_anonymized_labels,
    calculate_cohort_statistics,
    calculate_item_metrics,
    calculate_midpoint_percentiles,
)


router = APIRouter(prefix="/reports", tags=["reports"])


def _to_float(value: Any) -> float:
    return float(value or 0)


def _safe_filename(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", value.strip())
    return cleaned.strip("._") or "report"


async def _load_accessible_offering(
    db: Any,
    offering_id: int,
    user_id: int,
) -> dict[str, Any]:
    row = await db.fetchrow(
        """
        SELECT
            co.offering_id,
            co.course_id,
            co.term,
            co.year,
            co.section,
            co.status AS offering_status,
            c.course_code,
            c.course_name,
            c.status AS course_status
        FROM course_offering co
        JOIN course c ON c.course_id = co.course_id
        WHERE co.offering_id = $1
        """,
        offering_id,
    )
    if row is None or not await user_can_access_course(
        db,
        int(row["course_id"]),
        user_id,
    ):
        raise HTTPException(status_code=404, detail="Course offering not found")
    return dict(row)


async def _load_accessible_exam(
    db: Any,
    exam_id: int,
    user_id: int,
) -> dict[str, Any]:
    row = await db.fetchrow(
        """
        SELECT
            e.exam_id,
            e.exam_title,
            e.exam_date,
            e.total_marks,
            e.status AS exam_status,
            e.previous_status,
            e.offering_id,
            co.course_id,
            co.term,
            co.year,
            co.section,
            co.status AS offering_status,
            c.course_code,
            c.course_name,
            c.status AS course_status
        FROM exam e
        JOIN course_offering co ON co.offering_id = e.offering_id
        JOIN course c ON c.course_id = co.course_id
        WHERE e.exam_id = $1
        """,
        exam_id,
    )
    if row is None or not await user_can_access_course(
        db,
        int(row["course_id"]),
        user_id,
    ):
        raise HTTPException(status_code=404, detail="Exam report not found")
    return dict(row)


async def _load_latest_results(db: Any, exam_id: int) -> list[dict[str, Any]]:
    rows = await db.fetch(
        """
        WITH ranked_results AS (
            SELECT
                ser.student_exam_result_id,
                ser.student_id,
                ser.variant_id,
                ser.total_score,
                ser.percentage,
                ru.upload_id,
                ru.upload_date,
                ROW_NUMBER() OVER (
                    PARTITION BY ser.student_id
                    ORDER BY
                        ru.upload_date DESC,
                        ser.student_exam_result_id DESC
                ) AS result_rank
            FROM student_exam_result ser
            JOIN result_upload ru ON ru.upload_id = ser.upload_id
            WHERE ru.exam_id = $1
              AND ru.status = 'processed'
        )
        SELECT
            rr.student_exam_result_id,
            rr.student_id,
            s.student_number,
            s.first_name,
            s.last_name,
            s.email,
            rr.variant_id,
            ev.variant_label,
            ev.generation_id,
            rr.total_score,
            rr.percentage,
            rr.upload_id,
            rr.upload_date
        FROM ranked_results rr
        JOIN student s ON s.student_id = rr.student_id
        JOIN exam_variant ev ON ev.variant_id = rr.variant_id
        WHERE rr.result_rank = 1
        ORDER BY
            LOWER(COALESCE(s.last_name, '')),
            LOWER(COALESCE(s.first_name, '')),
            s.student_number
        """,
        exam_id,
    )
    return [dict(row) for row in rows]


async def _load_item_response_rows(db: Any, exam_id: int) -> list[dict[str, Any]]:
    rows = await db.fetch(
        """
        WITH ranked_results AS (
            SELECT
                ser.student_exam_result_id,
                ser.student_id,
                ser.percentage,
                ROW_NUMBER() OVER (
                    PARTITION BY ser.student_id
                    ORDER BY
                        ru.upload_date DESC,
                        ser.student_exam_result_id DESC
                ) AS result_rank
            FROM student_exam_result ser
            JOIN result_upload ru ON ru.upload_id = ser.upload_id
            WHERE ru.exam_id = $1
              AND ru.status = 'processed'
        )
        SELECT
            rr.student_exam_result_id,
            rr.percentage,
            eq.exam_question_id,
            sqr.is_correct
        FROM ranked_results rr
        JOIN student_question_response sqr
          ON sqr.student_exam_result_id = rr.student_exam_result_id
        JOIN variant_question vq
          ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
          ON eq.exam_question_id = vq.exam_question_id
        WHERE rr.result_rank = 1
        ORDER BY eq.exam_question_id, rr.student_exam_result_id
        """,
        exam_id,
    )
    return [dict(row) for row in rows]


async def _prepare_exam_bundle(
    db: Any,
    exam_id: int,
    user_id: int,
) -> dict[str, Any]:
    context = await _load_accessible_exam(db, exam_id, user_id)
    results = await _load_latest_results(db, exam_id)
    percentages = [_to_float(row["percentage"]) for row in results]
    score_by_result_id = {
        int(row["student_exam_result_id"]): _to_float(row["percentage"])
        for row in results
    }
    item_rows = await _load_item_response_rows(db, exam_id)

    return {
        "context": context,
        "results": results,
        "cohort": calculate_cohort_statistics(percentages),
        "percentiles": calculate_midpoint_percentiles(score_by_result_id),
        "item_metrics": calculate_item_metrics(item_rows),
    }


def _report_context(context: dict[str, Any]) -> dict[str, Any]:
    return {
        "course_id": context["course_id"],
        "course_code": context["course_code"],
        "course_name": context["course_name"],
        "offering_id": context["offering_id"],
        "term": context["term"],
        "year": context["year"],
        "section": context["section"],
        "exam_id": context["exam_id"],
        "exam_title": context["exam_title"],
        "exam_date": context["exam_date"],
        "total_marks": _to_float(context["total_marks"]),
        "topic_source": "current_question_metadata",
        "generated_at": datetime.now(timezone.utc),
    }


def _student_list_item(
    row: dict[str, Any],
    percentiles: dict[int, float | None],
) -> dict[str, Any]:
    result_id = int(row["student_exam_result_id"])
    return {
        "student_exam_result_id": result_id,
        "student_id": int(row["student_id"]),
        "student_number": row["student_number"],
        "first_name": row["first_name"] or "",
        "last_name": row["last_name"] or "",
        "email": row["email"],
        "variant_id": int(row["variant_id"]),
        "variant_label": row["variant_label"],
        "generation_id": row["generation_id"],
        "total_score": _to_float(row["total_score"]),
        "percentage": _to_float(row["percentage"]),
        "percentile": percentiles.get(result_id),
    }


async def _load_student_question_rows(
    db: Any,
    student_exam_result_id: int,
) -> list[dict[str, Any]]:
    rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            vq.question_number,
            q.question_id,
            q.question_text,
            q.topic,
            qt.tag,
            eq.marks,
            sqr.is_correct,
            sqr.marks_awarded,
            selected.selected_option_label,
            selected.selected_option_text,
            answer_vao.option_label AS answer_option_label,
            answer_ao.option_text AS answer_option_text,
            answer_ao.is_correct AS answer_is_correct
        FROM student_question_response sqr
        JOIN variant_question vq
          ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
          ON eq.exam_question_id = vq.exam_question_id
        JOIN question q
          ON q.question_id = eq.question_id
        LEFT JOIN LATERAL (
            SELECT
                STRING_AGG(
                    selected_vao.option_label,
                    ', ' ORDER BY selected_vao.option_label
                ) AS selected_option_label,
                STRING_AGG(
                    COALESCE(selected_ao.option_text, ''),
                    ' | ' ORDER BY selected_vao.option_label
                ) AS selected_option_text
            FROM student_response_selected_option selected_link
            JOIN variant_answer_option selected_vao
              ON selected_vao.variant_answer_option_id =
                 selected_link.variant_answer_option_id
            JOIN answer_option selected_ao
              ON selected_ao.answer_option_id = selected_vao.answer_option_id
            WHERE selected_link.student_question_response_id =
                  sqr.student_question_response_id
        ) selected ON TRUE
        JOIN variant_answer_option answer_vao
          ON answer_vao.variant_question_id = vq.variant_question_id
        JOIN answer_option answer_ao
          ON answer_ao.answer_option_id = answer_vao.answer_option_id
        LEFT JOIN question_tag qt
          ON qt.question_id = q.question_id
        WHERE sqr.student_exam_result_id = $1
        ORDER BY vq.question_number, answer_vao.option_label, qt.tag
        """,
        student_exam_result_id,
    )
    return [dict(row) for row in rows]


def _aggregate_question_rows(
    rows: list[dict[str, Any]],
    item_metrics: dict[int, dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    questions_by_id: dict[int, dict[str, Any]] = {}

    for row in rows:
        exam_question_id = int(row["exam_question_id"])
        question = questions_by_id.setdefault(
            exam_question_id,
            {
                "exam_question_id": exam_question_id,
                "question_number": int(row["question_number"]),
                "question_text": row["question_text"],
                "topics": set(),
                "selected_answer": (
                    {
                        "label": row["selected_option_label"],
                        "text": row["selected_option_text"] or "",
                    }
                    if row["selected_option_label"] is not None
                    else None
                ),
                "correct_answers": {},
                "is_correct": bool(row["is_correct"]),
                "marks_awarded": _to_float(row["marks_awarded"]),
                "marks_possible": _to_float(row["marks"]),
            },
        )

        if row["topic"] and str(row["topic"]).strip():
            question["topics"].add(str(row["topic"]).strip())
        if row["tag"] and str(row["tag"]).strip():
            question["topics"].add(str(row["tag"]).strip())

        if row["answer_is_correct"]:
            question["correct_answers"][row["answer_option_label"]] = {
                "label": row["answer_option_label"],
                "text": row["answer_option_text"] or "",
            }

    questions: list[dict[str, Any]] = []
    topic_totals: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "question_count": 0,
            "correct_count": 0,
            "marks_awarded": 0.0,
            "marks_possible": 0.0,
        }
    )

    for question in sorted(
        questions_by_id.values(),
        key=lambda value: value["question_number"],
    ):
        topics = sorted(question["topics"]) or ["Untagged"]
        metrics = item_metrics.get(question["exam_question_id"], {})
        output = {
            "exam_question_id": question["exam_question_id"],
            "question_number": question["question_number"],
            "question_text": question["question_text"],
            "topics": topics,
            "selected_answer": question["selected_answer"],
            "correct_answers": [
                question["correct_answers"][label]
                for label in sorted(question["correct_answers"])
            ],
            "is_correct": question["is_correct"],
            "marks_awarded": question["marks_awarded"],
            "marks_possible": question["marks_possible"],
            "item_difficulty": metrics.get("item_difficulty"),
            "point_biserial": metrics.get("point_biserial"),
            "point_biserial_unavailable_reason": metrics.get(
                "point_biserial_unavailable_reason"
            ),
            "discrimination_index": metrics.get("discrimination_index"),
            "discrimination_unavailable_reason": metrics.get(
                "discrimination_unavailable_reason"
            ),
        }
        questions.append(output)

        for topic in topics:
            total = topic_totals[topic]
            total["question_count"] += 1
            total["correct_count"] += 1 if question["is_correct"] else 0
            total["marks_awarded"] += question["marks_awarded"]
            total["marks_possible"] += question["marks_possible"]

    topic_rows: list[dict[str, Any]] = []
    for topic in sorted(topic_totals):
        total = topic_totals[topic]
        marks_possible = total["marks_possible"]
        topic_rows.append(
            {
                "topic": topic,
                "question_count": total["question_count"],
                "correct_count": total["correct_count"],
                "marks_awarded": round(total["marks_awarded"], 2),
                "marks_possible": round(marks_possible, 2),
                "percentage": (
                    round((total["marks_awarded"] / marks_possible) * 100, 2)
                    if marks_possible > 0
                    else None
                ),
            }
        )

    return questions, topic_rows


async def _build_student_report_from_bundle(
    db: Any,
    bundle: dict[str, Any],
    student_id: int,
) -> dict[str, Any]:
    matching = next(
        (
            row
            for row in bundle["results"]
            if int(row["student_id"]) == int(student_id)
        ),
        None,
    )
    if matching is None:
        raise HTTPException(
            status_code=404,
            detail="Student report not found for this exam",
        )

    result_id = int(matching["student_exam_result_id"])
    question_rows = await _load_student_question_rows(db, result_id)
    questions, topics = _aggregate_question_rows(
        question_rows,
        bundle["item_metrics"],
    )
    student = _student_list_item(matching, bundle["percentiles"])

    return {
        "context": _report_context(bundle["context"]),
        "student": student,
        "performance": {
            "total_score": student["total_score"],
            "total_marks": _to_float(bundle["context"]["total_marks"]),
            "percentage": student["percentage"],
            "percentile": student["percentile"],
        },
        "cohort": bundle["cohort"],
        "topics": topics,
        "questions": questions,
    }


@router.get(
    "/offerings/{offering_id}/availability",
    response_model=OfferingReportAvailability,
)
async def get_offering_report_availability(
    offering_id: int,
    current_user: dict[str, Any] = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    offering = await _load_accessible_offering(db, offering_id, user_id)

    exam_rows = await db.fetch(
        """
        SELECT
            e.exam_id,
            e.exam_title,
            e.exam_date,
            e.status,
            COUNT(DISTINCT ser.student_id) AS result_count
        FROM exam e
        JOIN result_upload ru
          ON ru.exam_id = e.exam_id
         AND ru.status = 'processed'
        JOIN student_exam_result ser
          ON ser.upload_id = ru.upload_id
        WHERE e.offering_id = $1
        GROUP BY e.exam_id, e.exam_title, e.exam_date, e.status
        ORDER BY e.exam_date DESC NULLS LAST, e.exam_id DESC
        """,
        offering_id,
    )

    student_rows = await db.fetch(
        """
        SELECT DISTINCT
            ser.student_id,
            e.exam_id
        FROM exam e
        JOIN result_upload ru
          ON ru.exam_id = e.exam_id
         AND ru.status = 'processed'
        JOIN student_exam_result ser
          ON ser.upload_id = ru.upload_id
        WHERE e.offering_id = $1
        ORDER BY ser.student_id, e.exam_id
        """,
        offering_id,
    )

    exams_by_student: dict[int, list[int]] = defaultdict(list)
    for row in student_rows:
        exams_by_student[int(row["student_id"])].append(int(row["exam_id"]))

    return {
        "offering_id": offering["offering_id"],
        "course_id": offering["course_id"],
        "course_code": offering["course_code"],
        "course_name": offering["course_name"],
        "term": offering["term"],
        "year": offering["year"],
        "section": offering["section"],
        "exams": [
            {
                "exam_id": int(row["exam_id"]),
                "exam_title": row["exam_title"],
                "exam_date": row["exam_date"],
                "status": row["status"],
                "result_count": int(row["result_count"]),
            }
            for row in exam_rows
        ],
        "student_results": [
            {
                "student_id": student_id,
                "exam_ids": exam_ids,
            }
            for student_id, exam_ids in sorted(exams_by_student.items())
        ],
    }


@router.get("/exams/{exam_id}", response_model=ExamReportOverview)
async def get_exam_report_overview(
    exam_id: int,
    current_user: dict[str, Any] = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    bundle = await _prepare_exam_bundle(db, exam_id, user_id)

    return {
        "context": _report_context(bundle["context"]),
        "cohort": bundle["cohort"],
        "students": [
            _student_list_item(row, bundle["percentiles"])
            for row in bundle["results"]
        ],
    }


@router.get(
    "/exams/{exam_id}/students/{student_id}",
    response_model=StudentReport,
)
async def get_student_report(
    exam_id: int,
    student_id: int,
    current_user: dict[str, Any] = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    bundle = await _prepare_exam_bundle(db, exam_id, user_id)
    return await _build_student_report_from_bundle(db, bundle, student_id)


def _display_name(
    report: dict[str, Any],
    anonymized_label: str | None,
) -> str:
    if anonymized_label:
        return anonymized_label
    student = report["student"]
    return f"{student['first_name']} {student['last_name']}".strip()


def _format_answer(answer: dict[str, Any] | None) -> str:
    if not answer:
        return "No response"
    return f"{answer['label']} — {answer['text']}"


def _student_reports_csv(
    reports: list[dict[str, Any]],
    *,
    anonymize: bool,
    include_answer_key: bool,
) -> bytes:
    output = io.StringIO(newline="")
    fieldnames = [
        "course_code",
        "course_name",
        "term",
        "year",
        "section",
        "exam_title",
        "exam_date",
        "student_name",
        "student_number",
        "email",
        "score",
        "total_marks",
        "percentage",
        "percentile",
        "cohort_mean",
        "cohort_median",
        "cohort_population_sd",
        "question_number",
        "question_text",
        "topics",
        "selected_answer",
        "correct_answer",
        "is_correct",
        "marks_awarded",
        "marks_possible",
        "item_difficulty",
        "point_biserial",
        "discrimination_index",
    ]
    writer = csv.DictWriter(output, fieldnames=fieldnames)
    writer.writeheader()

    labels = (
        build_anonymized_labels(
            report["student"]["student_id"] for report in reports
        )
        if anonymize
        else {}
    )

    for report in reports:
        student = report["student"]
        context = report["context"]
        cohort = report["cohort"]
        anonymized_label = labels.get(student["student_id"])

        for question in report["questions"]:
            correct_answer = ""
            if include_answer_key:
                correct_answer = " | ".join(
                    _format_answer(answer)
                    for answer in question["correct_answers"]
                )

            writer.writerow(
                {
                    "course_code": context["course_code"],
                    "course_name": context["course_name"],
                    "term": context["term"],
                    "year": context["year"],
                    "section": context["section"],
                    "exam_title": context["exam_title"],
                    "exam_date": context["exam_date"] or "",
                    "student_name": _display_name(report, anonymized_label),
                    "student_number": (
                        "" if anonymize else student["student_number"]
                    ),
                    "email": "" if anonymize else (student["email"] or ""),
                    "score": report["performance"]["total_score"],
                    "total_marks": report["performance"]["total_marks"],
                    "percentage": report["performance"]["percentage"],
                    "percentile": (
                        report["performance"]["percentile"]
                        if report["performance"]["percentile"] is not None
                        else ""
                    ),
                    "cohort_mean": (
                        cohort["mean_percentage"]
                        if cohort["mean_percentage"] is not None
                        else ""
                    ),
                    "cohort_median": (
                        cohort["median_percentage"]
                        if cohort["median_percentage"] is not None
                        else ""
                    ),
                    "cohort_population_sd": (
                        cohort["population_sd"]
                        if cohort["population_sd"] is not None
                        else ""
                    ),
                    "question_number": question["question_number"],
                    "question_text": question["question_text"],
                    "topics": " | ".join(question["topics"]),
                    "selected_answer": _format_answer(
                        question["selected_answer"]
                    ),
                    "correct_answer": correct_answer,
                    "is_correct": question["is_correct"],
                    "marks_awarded": question["marks_awarded"],
                    "marks_possible": question["marks_possible"],
                    "item_difficulty": (
                        question["item_difficulty"]
                        if question["item_difficulty"] is not None
                        else ""
                    ),
                    "point_biserial": (
                        question["point_biserial"]
                        if question["point_biserial"] is not None
                        else ""
                    ),
                    "discrimination_index": (
                        question["discrimination_index"]
                        if question["discrimination_index"] is not None
                        else ""
                    ),
                }
            )

    return output.getvalue().encode("utf-8-sig")


def _metric_text(value: Any, *, percent: bool = False) -> str:
    if value is None:
        return "Unavailable"
    number = float(value)
    if percent:
        return f"{number:.2f}%"
    return f"{number:.4f}"


def _student_reports_pdf(
    reports: list[dict[str, Any]],
    *,
    anonymize: bool,
    include_answer_key: bool,
) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(LETTER),
        leftMargin=0.45 * inch,
        rightMargin=0.45 * inch,
        topMargin=0.45 * inch,
        bottomMargin=0.45 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Title"],
        fontSize=18,
        leading=22,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "ReportSubtitle",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#667085"),
        spaceAfter=2,
    )
    section_style = ParagraphStyle(
        "ReportSection",
        parent=styles["Heading2"],
        fontSize=12,
        spaceBefore=10,
        spaceAfter=5,
        textColor=colors.HexColor("#1f2937"),
    )
    cell_style = ParagraphStyle(
        "ReportCell",
        parent=styles["BodyText"],
        fontSize=6.7,
        leading=8.2,
    )
    small_style = ParagraphStyle(
        "Small",
        parent=styles["BodyText"],
        fontSize=8,
        leading=10,
    )

    labels = (
        build_anonymized_labels(
            report["student"]["student_id"] for report in reports
        )
        if anonymize
        else {}
    )
    story: list[Any] = []

    for index, report in enumerate(reports):
        if index:
            story.append(PageBreak())

        student = report["student"]
        context = report["context"]
        cohort = report["cohort"]
        performance = report["performance"]
        anonymized_label = labels.get(student["student_id"])
        display_name = _display_name(report, anonymized_label)

        story.append(Paragraph("Student Performance Report", title_style))
        story.append(
            Paragraph(
                escape(
                    f"{context['course_code']} — {context['course_name']} | "
                    f"{context['term']} {context['year']} · "
                    f"Section {context['section']} | {context['exam_title']}"
                ),
                subtitle_style,
            )
        )
        story.append(
            Paragraph(
                escape(
                    f"Student: {display_name}"
                    + (
                        ""
                        if anonymize
                        else (
                            f" | Student #: {student['student_number']}"
                            f" | Email: {student['email'] or '—'}"
                        )
                    )
                ),
                subtitle_style,
            )
        )
        story.append(
            Paragraph(
                "Topic values use the current question metadata.",
                subtitle_style,
            )
        )
        story.append(Spacer(1, 6))

        summary_data = [
            ["Score", "Percentage", "Percentile", "Cohort", "Mean", "Median", "Population SD"],
            [
                f"{performance['total_score']:.2f} / {performance['total_marks']:.2f}",
                _metric_text(performance["percentage"], percent=True),
                _metric_text(performance["percentile"], percent=True),
                str(cohort["student_count"]),
                _metric_text(cohort["mean_percentage"], percent=True),
                _metric_text(cohort["median_percentage"], percent=True),
                _metric_text(cohort["population_sd"]),
            ],
        ]
        summary_table = Table(summary_data, repeatRows=1)
        summary_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e8edf3")),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(summary_table)

        story.append(Paragraph("Topic Breakdown", section_style))
        if report["topics"]:
            topic_data = [["Topic", "Correct", "Questions", "Marks", "Percentage"]]
            topic_data.extend(
                [
                    topic["topic"],
                    str(topic["correct_count"]),
                    str(topic["question_count"]),
                    f"{topic['marks_awarded']:.2f} / {topic['marks_possible']:.2f}",
                    _metric_text(topic["percentage"], percent=True),
                ]
                for topic in report["topics"]
            )
            topic_table = Table(
                topic_data,
                colWidths=[2.1 * inch, 0.75 * inch, 0.8 * inch, 1.0 * inch, 0.9 * inch],
                repeatRows=1,
            )
            topic_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f2f4f7")),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#d0d5dd")),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ]
                )
            )
            story.append(topic_table)
        else:
            story.append(Paragraph("No topic data is available.", small_style))

        story.append(Paragraph("Question-Level Results", section_style))
        headers = [
            "Q",
            "Topic",
            "Question",
            "Selected answer",
            "Correct answer" if include_answer_key else "Answer key",
            "Result",
            "Marks",
            "Difficulty",
            "Point-biserial",
            "Discrimination",
        ]
        question_data: list[list[Any]] = [headers]
        for question in report["questions"]:
            correct_answer = "Hidden"
            if include_answer_key:
                correct_answer = " | ".join(
                    _format_answer(answer)
                    for answer in question["correct_answers"]
                ) or "—"
            question_data.append(
                [
                    str(question["question_number"]),
                    Paragraph(escape(", ".join(question["topics"])), cell_style),
                    Paragraph(escape(question["question_text"]), cell_style),
                    Paragraph(
                        escape(_format_answer(question["selected_answer"])),
                        cell_style,
                    ),
                    Paragraph(escape(correct_answer), cell_style),
                    "Correct" if question["is_correct"] else "Incorrect",
                    f"{question['marks_awarded']:.2f}/{question['marks_possible']:.2f}",
                    _metric_text(question["item_difficulty"]),
                    _metric_text(question["point_biserial"]),
                    _metric_text(question["discrimination_index"]),
                ]
            )

        question_table = Table(
            question_data,
            colWidths=[
                0.25 * inch,
                0.65 * inch,
                1.5 * inch,
                1.3 * inch,
                1.3 * inch,
                0.5 * inch,
                0.5 * inch,
                0.55 * inch,
                0.6 * inch,
                0.65 * inch,
            ],
            repeatRows=1,
        )
        question_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f3a5f")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#cbd5e1")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("FONTSIZE", (0, 0), (-1, 0), 7),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ]
            )
        )
        story.append(question_table)

    doc.build(story)
    return buffer.getvalue()


async def _reports_for_export(
    db: Any,
    exam_id: int,
    user_id: int,
    requested_student_ids: list[int],
) -> list[dict[str, Any]]:
    bundle = await _prepare_exam_bundle(db, exam_id, user_id)
    available_ids = {
        int(row["student_id"])
        for row in bundle["results"]
    }
    selected_ids = (
        list(dict.fromkeys(int(student_id) for student_id in requested_student_ids))
        if requested_student_ids
        else sorted(available_ids)
    )

    if not selected_ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No student reports are available for this exam",
        )

    missing = [student_id for student_id in selected_ids if student_id not in available_ids]
    if missing:
        raise HTTPException(
            status_code=404,
            detail="One or more selected student reports were not found",
        )

    reports = [
        await _build_student_report_from_bundle(db, bundle, student_id)
        for student_id in selected_ids
    ]
    return reports


@router.get("/exams/{exam_id}/students/{student_id}/csv")
async def export_student_report_csv(
    exam_id: int,
    student_id: int,
    anonymize: bool = Query(False),
    include_answer_key: bool = Query(True),
    current_user: dict[str, Any] = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        [student_id],
    )
    content = _student_reports_csv(
        reports,
        anonymize=anonymize,
        include_answer_key=include_answer_key,
    )
    report = reports[0]
    filename = _safe_filename(
        f"{report['context']['exam_title']}_"
        f"{_display_name(report, 'Student_001' if anonymize else None)}"
    )
    return StreamingResponse(
        io.BytesIO(content),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}.csv"'
        },
    )


@router.get("/exams/{exam_id}/students/{student_id}/pdf")
async def export_student_report_pdf(
    exam_id: int,
    student_id: int,
    anonymize: bool = Query(False),
    include_answer_key: bool = Query(True),
    current_user: dict[str, Any] = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        [student_id],
    )
    content = _student_reports_pdf(
        reports,
        anonymize=anonymize,
        include_answer_key=include_answer_key,
    )
    report = reports[0]
    filename = _safe_filename(
        f"{report['context']['exam_title']}_"
        f"{_display_name(report, 'Student_001' if anonymize else None)}"
    )
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}.pdf"'
        },
    )


@router.post("/exams/{exam_id}/bulk/csv")
async def export_bulk_student_reports_csv(
    exam_id: int,
    request: BulkStudentReportExportRequest,
    current_user: dict[str, Any] = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        request.student_ids,
    )
    content = _student_reports_csv(
        reports,
        anonymize=request.anonymize,
        include_answer_key=request.include_answer_key,
    )
    filename = _safe_filename(
        f"{reports[0]['context']['exam_title']}_student_reports"
    )
    return StreamingResponse(
        io.BytesIO(content),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}.csv"'
        },
    )


@router.post("/exams/{exam_id}/bulk/pdf")
async def export_bulk_student_reports_pdf(
    exam_id: int,
    request: BulkStudentReportExportRequest,
    current_user: dict[str, Any] = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        request.student_ids,
    )
    content = _student_reports_pdf(
        reports,
        anonymize=request.anonymize,
        include_answer_key=request.include_answer_key,
    )
    filename = _safe_filename(
        f"{reports[0]['context']['exam_title']}_student_reports"
    )
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}.pdf"'
        },
    )

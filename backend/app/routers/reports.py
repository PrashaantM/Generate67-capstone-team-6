from __future__ import annotations

import csv
import io
import re
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    CondPageBreak,
    Flowable,
    LongTable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.auth_utils import require_course_staff
from app.database import get_db
from app.services.course_access import record_ta_access, user_can_access_offering
from app.schemas.reports import (
    BulkStudentReportExportRequest,
    ExamReportOverview,
    OfferingReportAvailability,
    ReportFilterOptions,
    StudentReport,
)
from app.services.student_identity import (
    anonymize_student_record,
    is_canonical_anonymous_id,
)
from app.services.student_reports import (
    calculate_cohort_statistics,
    calculate_item_metrics,
    calculate_midpoint_percentiles,
)


router = APIRouter(prefix="/reports", tags=["reports"])

PDF_PAGE_WIDTH = landscape(LETTER)[0]
PDF_HORIZONTAL_MARGINS = 0.9 * inch
PDF_CONTENT_WIDTH = PDF_PAGE_WIDTH - PDF_HORIZONTAL_MARGINS
QUESTION_TABLE_COLUMN_WIDTHS = [
    0.30 * inch,
    0.78 * inch,
    2.18 * inch,
    2.48 * inch,
    0.66 * inch,
    0.66 * inch,
    0.80 * inch,
    0.96 * inch,
    1.06 * inch,
]

PDF_PRIMARY = colors.HexColor("#315f8f")
PDF_PRIMARY_DARK = colors.HexColor("#1f3a5f")
PDF_PRIMARY_LIGHT = colors.HexColor("#eaf1f8")
PDF_TEXT = colors.HexColor("#1f2937")
PDF_MUTED = colors.HexColor("#667085")
PDF_BORDER = colors.HexColor("#d0d5dd")
PDF_SURFACE = colors.HexColor("#f8fafc")
PDF_SUCCESS = colors.HexColor("#18794e")
PDF_SUCCESS_BG = colors.HexColor("#e9f7ef")
PDF_DANGER = colors.HexColor("#b42318")
PDF_DANGER_BG = colors.HexColor("#fef0ef")
PDF_CAUTION = colors.HexColor("#a15c07")
PDF_CAUTION_BG = colors.HexColor("#fdf6e7")

# Partial credit is not a wrong answer, and an ungraded question is not an
# answer at all, so neither is coloured like one.
PDF_OUTCOME_COLOURS = {
    "Correct": (PDF_SUCCESS_BG, PDF_SUCCESS),
    "Partial": (PDF_CAUTION_BG, PDF_CAUTION),
    "Not graded": (PDF_SURFACE, PDF_MUTED),
    "Incorrect": (PDF_DANGER_BG, PDF_DANGER),
}


def _to_float(value: Any) -> float:
    return float(value or 0)


def question_outcome(question: dict[str, Any]) -> str:
    """How one question's marks were settled, for a student-facing report.

    A machine-scored question is only ever right or wrong, so it keeps the
    Correct/Incorrect wording it has always had. A hand-graded one can earn
    part of its marks, and while it is still awaiting a grader its zero marks
    are simply an unfinished state -- reporting either of those as "Incorrect"
    would tell the student their answer was wrong.
    """
    if question.get("grading_status") == "pending":
        return "Not graded"

    if question["is_correct"]:
        return "Correct"

    marks_awarded = question["marks_awarded"]
    if 0 < marks_awarded < question["marks_possible"]:
        return "Partial"

    return "Incorrect"


def _safe_filename(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", value.strip())
    return cleaned.strip("._") or "report"


def _filename_component(value: Any, *, max_length: int = 64) -> str:
    component = _safe_filename(str(value or ""))
    return component[:max_length].rstrip("._-") or "report"


def _report_context_filename_prefix(report: dict[str, Any]) -> str:
    context = report["context"]
    parts = [
        _filename_component(context["course_code"], max_length=24),
        _filename_component(context["term"], max_length=20),
        _filename_component(context["year"], max_length=8),
        f"Section_{_filename_component(context['section'], max_length=16)}",
        _filename_component(context["exam_title"], max_length=64),
    ]
    return "_".join(parts)


def _anonymous_student_id(student: dict[str, Any]) -> str:
    anonymous_id = student.get("anonymous_id")
    if not is_canonical_anonymous_id(anonymous_id):
        raise ValueError("Student is missing a canonical anonymous_id")
    return str(anonymous_id)


def _require_anonymized_export_identities(
    reports: list[dict[str, Any]],
    *,
    anonymize: bool,
) -> None:
    if not anonymize:
        return

    try:
        for report in reports:
            _anonymous_student_id(report["student"])
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Anonymized export is unavailable because one or more students "
                "do not have a canonical anonymous ID."
            ),
        ) from exc


def _individual_report_filename(
    report: dict[str, Any],
    *,
    anonymize: bool,
) -> str:
    prefix = _report_context_filename_prefix(report)
    if anonymize:
        anonymous_id = _filename_component(
            _anonymous_student_id(report["student"]),
            max_length=32,
        )
        return _safe_filename(f"{prefix}_{anonymous_id}_anonymized_report")

    student = report["student"]
    if not any(
        student.get(field)
        for field in ("first_name", "last_name", "student_number", "email")
    ):
        identity = _filename_component(
            _anonymous_student_id(student),
            max_length=32,
        )
    else:
        identity = "_".join(
            [
                _filename_component(student["first_name"], max_length=32),
                _filename_component(student["last_name"], max_length=32),
                _filename_component(student["student_number"], max_length=32),
            ]
        )
    return _safe_filename(f"{prefix}_{identity}_student_report")


def _bulk_report_filename(
    reports: list[dict[str, Any]],
    *,
    anonymize: bool,
) -> str:
    prefix = _report_context_filename_prefix(reports[0])
    privacy = "anonymized_" if anonymize else ""
    return _safe_filename(
        f"{prefix}_{len(reports)}_{privacy}student_reports"
    )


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
    if row is None or not await user_can_access_offering(
        db,
        int(row["offering_id"]),
        user_id,
        "results",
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
    if row is None or not await user_can_access_offering(
        db,
        int(row["offering_id"]),
        user_id,
        "results",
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
            s.anonymous_id,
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
          -- Responses still awaiting a grader carry no marks yet. Counting
          -- them would report an item difficulty that drops as more students
          -- are left ungraded, which a student reading their own report would
          -- take as a statement about the question.
          AND sqr.grading_status <> 'pending'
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
        "topic_source": "current_question_labels",
        "generated_at": datetime.now(timezone.utc),
    }


def _student_list_item(
    row: dict[str, Any],
    percentiles: dict[int, float | None],
    *,
    anonymize: bool = False,
) -> dict[str, Any]:
    result_id = int(row["student_exam_result_id"])
    identity = anonymize_student_record(row) if anonymize else row
    return {
        "student_exam_result_id": result_id,
        "student_id": int(row["student_id"]),
        "anonymous_id": identity["anonymous_id"],
        "student_number": identity["student_number"],
        "first_name": identity["first_name"],
        "last_name": identity["last_name"],
        "email": identity["email"],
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
            q.general_feedback_correct,
            q.general_feedback_incorrect,
            ql.name AS label_name,
            eq.marks,
            sqr.is_correct,
            sqr.grading_status,
            sqr.marks_awarded,
            selected.selected_option_label,
            selected.selected_option_text,
            selected.selected_option_feedback,
            answer_vao.option_label AS answer_option_label,
            answer_ao.option_text AS answer_option_text,
            answer_ao.is_correct AS answer_is_correct,
            answer_ao.feedback AS answer_option_feedback
        FROM student_question_response sqr
        JOIN variant_question vq
          ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
          ON eq.exam_question_id = vq.exam_question_id
        JOIN question q
          ON q.question_id = eq.question_id
        JOIN exam e ON e.exam_id = eq.exam_id
        JOIN course_offering co ON co.offering_id = e.offering_id
        LEFT JOIN LATERAL (
            SELECT
                STRING_AGG(
                    selected_vao.option_label,
                    ', ' ORDER BY selected_vao.option_label
                ) AS selected_option_label,
                STRING_AGG(
                    COALESCE(selected_ao.option_text, ''),
                    ' | ' ORDER BY selected_vao.option_label
                ) AS selected_option_text,
                STRING_AGG(
                    selected_ao.feedback,
                    ' | ' ORDER BY selected_vao.option_label
                ) FILTER (WHERE selected_ao.feedback IS NOT NULL) AS selected_option_feedback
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
        LEFT JOIN question_label_assignment qla
          ON qla.question_id = q.question_id
        LEFT JOIN question_label ql
          ON ql.label_id = qla.label_id
         AND (ql.scope_type = 'global' OR ql.course_id = co.course_id)
        WHERE sqr.student_exam_result_id = $1
        ORDER BY vq.question_number, answer_vao.option_label, ql.name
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
                        "feedback": row["selected_option_feedback"],
                    }
                    if row["selected_option_label"] is not None
                    else None
                ),
                "correct_answers": {},
                "is_correct": bool(row["is_correct"]),
                "grading_status": row["grading_status"],
                "marks_awarded": _to_float(row["marks_awarded"]),
                "marks_possible": _to_float(row["marks"]),
                "general_feedback_correct": row["general_feedback_correct"],
                "general_feedback_incorrect": row["general_feedback_incorrect"],
            },
        )

        if row["label_name"] and str(row["label_name"]).strip():
            question["topics"].add(str(row["label_name"]).strip())

        if row["answer_is_correct"]:
            question["correct_answers"][row["answer_option_label"]] = {
                "label": row["answer_option_label"],
                "text": row["answer_option_text"] or "",
                "feedback": row["answer_option_feedback"],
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
        topics = sorted(question["topics"]) or ["Unlabelled"]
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
            "outcome": question_outcome(question),
            "marks_awarded": question["marks_awarded"],
            "marks_possible": question["marks_possible"],
            "general_feedback_correct": question["general_feedback_correct"],
            "general_feedback_incorrect": question["general_feedback_incorrect"],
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
    *,
    anonymize: bool = False,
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
    student = _student_list_item(
        matching,
        bundle["percentiles"],
        anonymize=anonymize,
    )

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


@router.get("/filters", response_model=ReportFilterOptions)
async def get_report_filter_options(
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    """Return every reportable course offering accessible to the instructor.

    Course and year filtering is performed by the client against this compact
    list. Only offerings with at least one processed student result are
    returned, so every option leads to an available reporting context.
    """

    user_id = int(current_user["sub"])
    rows = await db.fetch(
        """
        SELECT
            co.offering_id,
            co.course_id,
            c.course_code,
            c.course_name,
            co.term,
            co.year,
            co.section,
            e.exam_id,
            e.exam_title,
            e.exam_date,
            e.status,
            COUNT(DISTINCT ser.student_id) AS result_count
        FROM course c
        JOIN course_offering co
          ON co.course_id = c.course_id
        JOIN exam e
          ON e.offering_id = co.offering_id
        JOIN result_upload ru
          ON ru.exam_id = e.exam_id
         AND ru.status = 'processed'
        JOIN student_exam_result ser
          ON ser.upload_id = ru.upload_id
        WHERE user_can_access_offering(co.offering_id, $1, 'results')
        GROUP BY
            co.offering_id,
            co.course_id,
            c.course_code,
            c.course_name,
            co.term,
            co.year,
            co.section,
            e.exam_id,
            e.exam_title,
            e.exam_date,
            e.status
        ORDER BY
            c.course_code,
            c.course_name,
            co.year DESC,
            co.term,
            co.section,
            e.exam_date DESC NULLS LAST,
            e.exam_id DESC
        """,
        user_id,
    )
    await record_ta_access(
        db,
        current_user,
        action="ta.reports.filters.view",
        target_type="report",
    )

    offerings: list[dict[str, Any]] = []
    offering_by_id: dict[int, dict[str, Any]] = {}
    for row in rows:
        offering_id = int(row["offering_id"])
        offering = offering_by_id.get(offering_id)
        if offering is None:
            offering = {
                "offering_id": offering_id,
                "course_id": int(row["course_id"]),
                "course_code": row["course_code"],
                "course_name": row["course_name"],
                "term": row["term"],
                "year": int(row["year"]),
                "section": row["section"],
                "exams": [],
            }
            offering_by_id[offering_id] = offering
            offerings.append(offering)

        offering["exams"].append(
            {
                "exam_id": int(row["exam_id"]),
                "exam_title": row["exam_title"],
                "exam_date": row["exam_date"],
                "status": row["status"],
                "result_count": int(row["result_count"]),
            }
        )

    return {"offerings": offerings}


@router.get(
    "/offerings/{offering_id}/availability",
    response_model=OfferingReportAvailability,
)
async def get_offering_report_availability(
    offering_id: int,
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    offering = await _load_accessible_offering(db, offering_id, user_id)
    await record_ta_access(
        db,
        current_user,
        action="ta.reports.view",
        target_type="offering",
        target_id=offering_id,
    )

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
    anonymize: bool = Query(False),
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    bundle = await _prepare_exam_bundle(db, exam_id, user_id)
    await record_ta_access(
        db, current_user, action="ta.reports.view", target_type="exam", target_id=exam_id
    )

    try:
        students = [
            _student_list_item(
                row,
                bundle["percentiles"],
                anonymize=anonymize,
            )
            for row in bundle["results"]
        ]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Anonymized report is unavailable because one or more students "
                "do not have a canonical anonymous ID."
            ),
        ) from exc

    return {
        "context": _report_context(bundle["context"]),
        "cohort": bundle["cohort"],
        "students": students,
    }


@router.get(
    "/exams/{exam_id}/students/{student_id}",
    response_model=StudentReport,
)
async def get_student_report(
    exam_id: int,
    student_id: int,
    anonymize: bool = Query(False),
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    bundle = await _prepare_exam_bundle(db, exam_id, user_id)
    await record_ta_access(
        db, current_user, action="ta.reports.view", target_type="exam", target_id=exam_id
    )
    try:
        return await _build_student_report_from_bundle(
            db,
            bundle,
            student_id,
            anonymize=anonymize,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Anonymized report is unavailable because the student does not "
                "have a canonical anonymous ID."
            ),
        ) from exc


def _display_name(
    report: dict[str, Any],
    *,
    anonymize: bool,
) -> str:
    student = report["student"]
    if anonymize:
        return _anonymous_student_id(student)

    display_name = (
        f"{student.get('first_name') or ''} "
        f"{student.get('last_name') or ''}"
    ).strip()
    if display_name:
        return display_name
    return _anonymous_student_id(student)


def _format_answer(answer: dict[str, Any] | None) -> str:
    if not answer:
        return "No response"
    return f"{answer['label']} — {answer['text']}"


def _format_feedback(question: dict[str, Any]) -> str:
    parts = []
    selected = question.get("selected_answer")
    if selected and selected.get("feedback"):
        parts.append(selected["feedback"])
    general = (
        question.get("general_feedback_correct")
        if question["is_correct"]
        else question.get("general_feedback_incorrect")
    )
    if general:
        parts.append(general)
    return " | ".join(parts)


def _escape_spreadsheet_formula(value: Any) -> Any:
    """Prefix formula-like text so spreadsheet apps treat it as literal data."""

    if isinstance(value, str) and value.startswith(("=", "+", "-", "@")):
        return f"'{value}"
    return value


def _escape_spreadsheet_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        key: _escape_spreadsheet_formula(value)
        for key, value in row.items()
    }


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
        "labels",
        "selected_answer",
        "correct_answer",
        "is_correct",
        "feedback",
        "marks_awarded",
        "marks_possible",
        "item_difficulty",
        "point_biserial",
        "discrimination_index",
    ]
    writer = csv.DictWriter(output, fieldnames=fieldnames)
    writer.writeheader()

    for report in reports:
        student = report["student"]
        context = report["context"]
        cohort = report["cohort"]
        for question in report["questions"]:
            correct_answer = ""
            feedback = ""
            if include_answer_key:
                correct_answer = " | ".join(
                    _format_answer(answer)
                    for answer in question["correct_answers"]
                )
                feedback = _format_feedback(question)

            row = {
                "course_code": context["course_code"],
                "course_name": context["course_name"],
                "term": context["term"],
                "year": context["year"],
                "section": context["section"],
                "exam_title": context["exam_title"],
                "exam_date": context["exam_date"] or "",
                "student_name": _display_name(
                    report,
                    anonymize=anonymize,
                ),
                "student_number": (
                    "" if anonymize else (student["student_number"] or "")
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
                "labels": " | ".join(question["topics"]),
                "selected_answer": _format_answer(
                    question["selected_answer"]
                ),
                "correct_answer": correct_answer,
                "is_correct": question["is_correct"],
                "feedback": feedback,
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

            writer.writerow(_escape_spreadsheet_row(row))

    return output.getvalue().encode("utf-8-sig")


def _metric_text(value: Any, *, percent: bool = False) -> str:
    if value is None:
        return "Unavailable"
    number = float(value)
    if percent:
        return f"{number:.2f}%"
    return f"{number:.2f}"


class _PerformanceOverview(Flowable):
    def __init__(
        self,
        *,
        percentage: float,
        percentile: float | None,
        mean: float | None,
        median: float | None,
        correct_count: int,
        question_count: int,
        width: float,
    ) -> None:
        super().__init__()
        self.width = width
        self.height = 1.55 * inch
        self.percentage = max(0.0, min(100.0, float(percentage or 0)))
        self.percentile = (
            None
            if percentile is None
            else max(0.0, min(100.0, float(percentile)))
        )
        self.mean = None if mean is None else float(mean)
        self.median = None if median is None else float(median)
        self.correct_count = correct_count
        self.question_count = question_count

    def _draw_bar(
        self,
        canvas: Any,
        *,
        x: float,
        y: float,
        width: float,
        label: str,
        value: float | None,
        fill: Any,
    ) -> None:
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(PDF_MUTED)
        canvas.drawString(x, y + 11, label)
        value_text = "Unavailable" if value is None else f"{value:.2f}%"
        canvas.setFont("Helvetica-Bold", 7.5)
        canvas.setFillColor(PDF_TEXT)
        canvas.drawRightString(x + width, y + 11, value_text)
        canvas.setFillColor(colors.HexColor("#e4eaf0"))
        canvas.roundRect(x, y, width, 6, 3, fill=1, stroke=0)
        if value is not None:
            safe = max(0.0, min(100.0, value))
            canvas.setFillColor(fill)
            canvas.roundRect(x, y, width * safe / 100.0, 6, 3, fill=1, stroke=0)

    def draw(self) -> None:
        canvas = self.canv
        canvas.saveState()

        canvas.setFillColor(PDF_SURFACE)
        canvas.setStrokeColor(PDF_BORDER)
        canvas.roundRect(0, 0, self.width, self.height, 8, fill=1, stroke=1)

        ring_x = 54
        ring_y = self.height / 2
        radius = 32
        canvas.setLineWidth(8)
        canvas.setStrokeColor(colors.HexColor("#dfe6ed"))
        canvas.circle(ring_x, ring_y, radius, fill=0, stroke=1)
        canvas.setStrokeColor(PDF_PRIMARY)
        progress = self.percentile or 0
        canvas.arc(
            ring_x - radius,
            ring_y - radius,
            ring_x + radius,
            ring_y + radius,
            startAng=90,
            extent=-(progress * 3.6),
        )
        canvas.setFillColor(PDF_TEXT)
        canvas.setFont("Helvetica-Bold", 13)
        canvas.drawCentredString(
            ring_x,
            ring_y + 1,
            "-" if self.percentile is None else f"{self.percentile:.0f}%",
        )
        canvas.setFont("Helvetica-Bold", 6.5)
        canvas.setFillColor(PDF_MUTED)
        canvas.drawCentredString(ring_x, ring_y - 12, "PERCENTILE")

        bars_x = 110
        bars_width = self.width * 0.47
        self._draw_bar(
            canvas,
            x=bars_x,
            y=self.height - 32,
            width=bars_width,
            label="Student percentage",
            value=self.percentage,
            fill=PDF_PRIMARY,
        )
        self._draw_bar(
            canvas,
            x=bars_x,
            y=self.height - 61,
            width=bars_width,
            label="Cohort mean",
            value=self.mean,
            fill=colors.HexColor("#7894af"),
        )
        self._draw_bar(
            canvas,
            x=bars_x,
            y=self.height - 90,
            width=bars_width,
            label="Cohort median",
            value=self.median,
            fill=colors.HexColor("#9fb2c5"),
        )

        outcome_x = bars_x + bars_width + 35
        outcome_width = self.width - outcome_x - 18
        incorrect = max(0, self.question_count - self.correct_count)
        accuracy = (
            (self.correct_count / self.question_count) * 100
            if self.question_count
            else 0
        )
        canvas.setFont("Helvetica-Bold", 8)
        canvas.setFillColor(PDF_TEXT)
        canvas.drawString(outcome_x, self.height - 24, "Question outcome")
        canvas.setFont("Helvetica-Bold", 17)
        canvas.setFillColor(PDF_PRIMARY_DARK)
        canvas.drawString(
            outcome_x,
            self.height - 49,
            f"{self.correct_count} / {self.question_count}",
        )
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(PDF_MUTED)
        canvas.drawString(outcome_x, self.height - 61, f"{accuracy:.2f}% correct")

        canvas.setFillColor(colors.HexColor("#e4eaf0"))
        canvas.roundRect(outcome_x, 30, outcome_width, 10, 5, fill=1, stroke=0)
        if self.question_count:
            canvas.setFillColor(PDF_SUCCESS)
            correct_width = outcome_width * self.correct_count / self.question_count
            canvas.roundRect(outcome_x, 30, correct_width, 10, 5, fill=1, stroke=0)
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(PDF_SUCCESS)
        canvas.drawString(outcome_x, 16, f"{self.correct_count} correct")
        canvas.setFillColor(PDF_DANGER)
        canvas.drawRightString(
            outcome_x + outcome_width,
            16,
            f"{incorrect} incorrect",
        )
        canvas.restoreState()


class _TopicPerformanceBar(Flowable):
    def __init__(self, percentage: float, width: float = 2.65 * inch) -> None:
        super().__init__()
        self.width = width
        self.height = 14
        self.percentage = max(0.0, min(100.0, float(percentage or 0)))

    def draw(self) -> None:
        canvas = self.canv
        track_width = self.width - 38
        canvas.setFillColor(colors.HexColor("#e4eaf0"))
        canvas.roundRect(0, 4, track_width, 6, 3, fill=1, stroke=0)
        canvas.setFillColor(PDF_PRIMARY)
        canvas.roundRect(
            0,
            4,
            track_width * self.percentage / 100.0,
            6,
            3,
            fill=1,
            stroke=0,
        )
        canvas.setFillColor(PDF_TEXT)
        canvas.setFont("Helvetica-Bold", 7.2)
        canvas.drawRightString(self.width, 4, f"{self.percentage:.2f}%")


def _detail_card(
    title: str,
    rows: list[tuple[str, str]],
    *,
    label_style: ParagraphStyle,
    value_style: ParagraphStyle,
    title_style: ParagraphStyle,
) -> Table:
    data: list[list[Any]] = [
        [Paragraph(escape(title.upper()), title_style), ""]
    ]
    for label, value in rows:
        data.append(
            [
                Paragraph(escape(label), label_style),
                Paragraph(escape(value), value_style),
            ]
        )
    table = Table(data, colWidths=[1.05 * inch, 3.7 * inch])
    table.setStyle(
        TableStyle(
            [
                ("SPAN", (0, 0), (-1, 0)),
                ("BACKGROUND", (0, 0), (-1, 0), PDF_PRIMARY_LIGHT),
                ("BOX", (0, 0), (-1, -1), 0.6, PDF_BORDER),
                ("INNERGRID", (0, 1), (-1, -1), 0.25, colors.HexColor("#e4e7ec")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, 0), 6),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
                ("TOPPADDING", (0, 1), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 4),
            ]
        )
    )
    return table


def _student_reports_pdf(
    reports: list[dict[str, Any]],
    *,
    anonymize: bool,
    include_answer_key: bool,
) -> bytes:
    buffer = io.BytesIO()
    first_context = reports[0]["context"]
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(LETTER),
        leftMargin=0.45 * inch,
        rightMargin=0.45 * inch,
        topMargin=0.42 * inch,
        bottomMargin=0.48 * inch,
        title=(
            f"{first_context['course_code']} - "
            f"{first_context['exam_title']} - Student reports"
        ),
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=19,
        leading=22,
        alignment=0,
        textColor=PDF_TEXT,
        spaceAfter=0,
    )
    eyebrow_style = ParagraphStyle(
        "ReportEyebrow",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=7.5,
        leading=9,
        textColor=PDF_PRIMARY,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "ReportSubtitle",
        parent=styles["Normal"],
        fontSize=8,
        leading=10,
        textColor=PDF_MUTED,
        spaceAfter=2,
    )
    section_style = ParagraphStyle(
        "ReportSection",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12,
        leading=15,
        spaceBefore=10,
        spaceAfter=5,
        textColor=PDF_TEXT,
    )
    section_note_style = ParagraphStyle(
        "ReportSectionNote",
        parent=subtitle_style,
        fontSize=7.3,
        leading=9,
        spaceAfter=5,
    )
    card_title_style = ParagraphStyle(
        "ReportCardTitle",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=7.2,
        leading=8.5,
        textColor=PDF_PRIMARY_DARK,
    )
    card_label_style = ParagraphStyle(
        "ReportCardLabel",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=7,
        leading=8.5,
        textColor=PDF_MUTED,
    )
    card_value_style = ParagraphStyle(
        "ReportCardValue",
        parent=styles["Normal"],
        fontSize=7.6,
        leading=9.2,
        textColor=PDF_TEXT,
        splitLongWords=True,
    )
    metric_label_style = ParagraphStyle(
        "ReportMetricLabel",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=6.8,
        leading=8,
        textColor=PDF_MUTED,
        alignment=1,
    )
    metric_value_style = ParagraphStyle(
        "ReportMetricValue",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=13,
        textColor=PDF_TEXT,
        alignment=1,
    )
    cell_style = ParagraphStyle(
        "ReportCell",
        parent=styles["BodyText"],
        fontSize=6.5,
        leading=7.8,
        splitLongWords=True,
    )
    compact_cell_style = ParagraphStyle(
        "ReportCompactCell",
        parent=cell_style,
        fontSize=6.1,
        leading=7.2,
        alignment=1,
    )
    table_header_style = ParagraphStyle(
        "ReportTableHeader",
        parent=styles["BodyText"],
        fontName="Helvetica-Bold",
        fontSize=6.2,
        leading=7.1,
        textColor=colors.white,
        alignment=1,
        splitLongWords=True,
    )
    small_style = ParagraphStyle(
        "Small",
        parent=styles["BodyText"],
        fontSize=7.2,
        leading=9,
        textColor=PDF_MUTED,
    )

    story: list[Any] = []

    def draw_footer(canvas: Any, document: Any) -> None:
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#e4e7ec"))
        canvas.line(
            document.leftMargin,
            0.34 * inch,
            landscape(LETTER)[0] - document.rightMargin,
            0.34 * inch,
        )
        canvas.setFillColor(PDF_MUTED)
        canvas.setFont("Helvetica", 6.8)
        canvas.drawString(
            document.leftMargin,
            0.19 * inch,
            (
                f"{first_context['course_code']} | "
                f"{first_context['exam_title']} | ExamForge"
            ),
        )
        canvas.drawRightString(
            landscape(LETTER)[0] - document.rightMargin,
            0.19 * inch,
            f"Page {document.page}",
        )
        canvas.restoreState()

    for index, report in enumerate(reports):
        if index:
            story.append(PageBreak())

        student = report["student"]
        context = report["context"]
        cohort = report["cohort"]
        performance = report["performance"]
        display_name = _display_name(
            report,
            anonymize=anonymize,
        )
        question_count = len(report["questions"])
        correct_count = sum(
            1 for question in report["questions"] if question["is_correct"]
        )

        badge_text = "ANONYMIZED REPORT" if anonymize else "INSTRUCTOR REPORT"
        heading = Table(
            [
                [
                    [
                        Paragraph("STUDENT-LEVEL REPORTING", eyebrow_style),
                        Paragraph("Student Performance Report", title_style),
                    ],
                    Paragraph(
                        escape(badge_text),
                        ParagraphStyle(
                            "PrivacyBadge",
                            parent=card_title_style,
                            alignment=1,
                            textColor=PDF_PRIMARY_DARK,
                        ),
                    ),
                ]
            ],
            colWidths=[PDF_CONTENT_WIDTH - 1.45 * inch, 1.45 * inch],
        )
        heading.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("BACKGROUND", (1, 0), (1, 0), PDF_PRIMARY_LIGHT),
                    ("BOX", (1, 0), (1, 0), 0.5, colors.HexColor("#b7c9da")),
                    ("LEFTPADDING", (0, 0), (0, 0), 0),
                    ("RIGHTPADDING", (0, 0), (0, 0), 8),
                    ("TOPPADDING", (1, 0), (1, 0), 7),
                    ("BOTTOMPADDING", (1, 0), (1, 0), 7),
                ]
            )
        )
        story.append(heading)
        story.append(Spacer(1, 6))

        direct_identity_present = any(
            student.get(field)
            for field in ("student_number", "first_name", "last_name", "email")
        )
        if anonymize or not direct_identity_present:
            student_rows = [
                ("Anonymous ID", _anonymous_student_id(student)),
                (
                    "Privacy",
                    "Direct student identity removed; canonical anonymous ID retained",
                ),
            ]
        else:
            student_rows = [
                ("Name", display_name),
                ("Student number", str(student["student_number"])),
                ("Email", student["email"] or "Not provided"),
            ]

        version_label = str(student.get("variant_label") or "Not recorded")
        generation_id = student.get("generation_id")
        assessment_rows = [
            ("Course", f"{context['course_code']} - {context['course_name']}"),
            (
                "Offering",
                f"{context['term']} {context['year']} - Section {context['section']}",
            ),
            ("Exam", context["exam_title"]),
            ("Exam version", f"Version {version_label}"),
            (
                "Generation batch",
                str(generation_id) if generation_id is not None else "Not recorded",
            ),
        ]

        details = Table(
            [
                [
                    _detail_card(
                        "Student information",
                        student_rows,
                        label_style=card_label_style,
                        value_style=card_value_style,
                        title_style=card_title_style,
                    ),
                    _detail_card(
                        "Assessment information",
                        assessment_rows,
                        label_style=card_label_style,
                        value_style=card_value_style,
                        title_style=card_title_style,
                    ),
                ]
            ],
            colWidths=[PDF_CONTENT_WIDTH / 2 - 5, PDF_CONTENT_WIDTH / 2 - 5],
            hAlign="LEFT",
        )
        details.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (0, 0), 0),
                    ("RIGHTPADDING", (0, 0), (0, 0), 5),
                    ("LEFTPADDING", (1, 0), (1, 0), 5),
                    ("RIGHTPADDING", (1, 0), (1, 0), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                ]
            )
        )
        story.append(details)
        story.append(
            Paragraph(
                "Exam version identifies the shuffled form assigned to the "
                "student. Generation batch identifies the run that created "
                "that set of versions.",
                section_note_style,
            )
        )

        metric_items = [
            ("Score", f"{performance['total_score']:.2f} / {performance['total_marks']:.2f}"),
            ("Percentage", _metric_text(performance["percentage"], percent=True)),
            ("Percentile", _metric_text(performance["percentile"], percent=True)),
            ("Cohort size", str(cohort["student_count"])),
            ("Cohort mean", _metric_text(cohort["mean_percentage"], percent=True)),
            ("Cohort median", _metric_text(cohort["median_percentage"], percent=True)),
            ("Population SD", _metric_text(cohort["population_sd"])),
        ]
        metric_cells = [
            [
                Paragraph(escape(label), metric_label_style),
                Paragraph(escape(value), metric_value_style),
            ]
            for label, value in metric_items
        ]
        summary_table = Table(
            [metric_cells],
            colWidths=[PDF_CONTENT_WIDTH / len(metric_cells)] * len(metric_cells),
        )
        summary_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.6, PDF_BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.4, PDF_BORDER),
                    ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                ]
            )
        )
        story.append(summary_table)
        story.append(Spacer(1, 7))
        story.append(
            _PerformanceOverview(
                percentage=performance["percentage"],
                percentile=performance["percentile"],
                mean=cohort["mean_percentage"],
                median=cohort["median_percentage"],
                correct_count=correct_count,
                question_count=question_count,
                width=PDF_CONTENT_WIDTH,
            )
        )

        story.append(
            Paragraph("Label performance", section_style)
        )
        story.append(
            Paragraph(
                "Bars show the percentage of available marks earned for questions "
                "assigned to each current label.",
                section_note_style,
            )
        )
        if report["topics"]:
            topic_data: list[list[Any]] = [
                [
                    Paragraph("Label", card_title_style),
                    Paragraph("Performance", card_title_style),
                    Paragraph("Correct", card_title_style),
                    Paragraph("Marks", card_title_style),
                ]
            ]
            topic_data.extend(
                [
                    Paragraph(escape(topic["topic"]), card_value_style),
                    _TopicPerformanceBar(topic["percentage"]),
                    Paragraph(
                        f"{topic['correct_count']} / {topic['question_count']}",
                        compact_cell_style,
                    ),
                    Paragraph(
                        f"{topic['marks_awarded']:.2f} / {topic['marks_possible']:.2f}",
                        compact_cell_style,
                    ),
                ]
                for topic in report["topics"]
            )
            topic_table = Table(
                topic_data,
                colWidths=[2.6 * inch, 3.05 * inch, 0.95 * inch, 1.15 * inch],
                repeatRows=1,
                hAlign="LEFT",
            )
            topic_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), PDF_PRIMARY_LIGHT),
                        ("BOX", (0, 0), (-1, -1), 0.5, PDF_BORDER),
                        ("INNERGRID", (0, 0), (-1, -1), 0.3, PDF_BORDER),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PDF_SURFACE]),
                        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                        ("ALIGN", (2, 1), (-1, -1), "CENTER"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 7),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                        ("TOPPADDING", (0, 0), (-1, -1), 5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(topic_table)
        else:
            story.append(Paragraph("No label data is available.", small_style))

        story.append(CondPageBreak(0.85 * inch))
        story.append(Paragraph("Item-level analysis", section_style))
        story.append(
            Paragraph(
                "Each row shows the printed question, the student's selected "
                "answer, the answer key, instructor feedback, marks, item "
                "difficulty, point-biserial correlation, and "
                "upper-versus-lower-group discrimination.",
                section_note_style,
            )
        )
        headers = [
            "Q",
            "Labels",
            "Question",
            "Answer review",
            "Result",
            "Marks",
            "Item difficulty",
            "Point-biserial",
            "Discrimination",
        ]
        question_data: list[list[Any]] = [
            [Paragraph(escape(header), table_header_style) for header in headers]
        ]
        result_styles: list[tuple[Any, ...]] = []
        for row_index, question in enumerate(report["questions"], start=1):
            correct_answer = "Hidden"
            if include_answer_key:
                correct_answer = " | ".join(
                    _format_answer(answer)
                    for answer in question["correct_answers"]
                ) or "-"
            selected_answer = _format_answer(question["selected_answer"])
            is_correct = bool(question["is_correct"])
            # Derived rather than read off the question so a caller that built
            # its report payload by hand still renders a consistent outcome.
            outcome = question.get("outcome") or question_outcome(question)
            if not include_answer_key:
                answer_review = (
                    f"<b>Selected:</b> {escape(selected_answer)}"
                )
            elif is_correct:
                answer_review = (
                    f"<b>Answer:</b> {escape(selected_answer)}"
                )
            else:
                answer_review = (
                    f"<b>Selected:</b> {escape(selected_answer)}<br/>"
                    f"<b>Correct:</b> {escape(correct_answer)}"
                )
            if include_answer_key:
                feedback_text = _format_feedback(question)
                if feedback_text:
                    answer_review += (
                        f"<br/><b>Feedback:</b> {escape(feedback_text)}"
                    )
            question_data.append(
                [
                    Paragraph(str(question["question_number"]), compact_cell_style),
                    Paragraph(escape(", ".join(question["topics"]) or "-"), cell_style),
                    Paragraph(escape(question["question_text"]), cell_style),
                    Paragraph(answer_review, cell_style),
                    Paragraph(outcome, compact_cell_style),
                    Paragraph(
                        f"{question['marks_awarded']:.2f} / {question['marks_possible']:.2f}",
                        compact_cell_style,
                    ),
                    Paragraph(
                        _metric_text(question["item_difficulty"])
                        if question["item_difficulty"] is not None
                        else "-",
                        compact_cell_style,
                    ),
                    Paragraph(
                        _metric_text(question["point_biserial"])
                        if question["point_biserial"] is not None
                        else "-",
                        compact_cell_style,
                    ),
                    Paragraph(
                        _metric_text(question["discrimination_index"])
                        if question["discrimination_index"] is not None
                        else "-",
                        compact_cell_style,
                    ),
                ]
            )
            outcome_bg, outcome_fg = PDF_OUTCOME_COLOURS[outcome]
            result_styles.extend(
                [
                    (
                        "BACKGROUND",
                        (4, row_index),
                        (4, row_index),
                        outcome_bg,
                    ),
                    (
                        "TEXTCOLOR",
                        (4, row_index),
                        (4, row_index),
                        outcome_fg,
                    ),
                    ("FONTNAME", (4, row_index), (4, row_index), "Helvetica-Bold"),
                ]
            )

        question_table = LongTable(
            question_data,
            colWidths=QUESTION_TABLE_COLUMN_WIDTHS,
            repeatRows=1,
            splitByRow=1,
            splitInRow=1,
            hAlign="LEFT",
        )
        question_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), PDF_PRIMARY_DARK),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.3, PDF_BORDER),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PDF_SURFACE]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("ALIGN", (0, 0), (0, -1), "CENTER"),
                    ("ALIGN", (4, 1), (-1, -1), "CENTER"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    *result_styles,
                ]
            )
        )
        story.append(question_table)
        story.append(
            Paragraph(
                "A hyphen means the cohort metric is unavailable for that item. "
                "Label values use current reusable question-label assignments.",
                subtitle_style,
            )
        )

    doc.build(story, onFirstPage=draw_footer, onLaterPages=draw_footer)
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
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        [student_id],
    )
    await record_ta_access(
        db, current_user, action="ta.reports.export", target_type="exam", target_id=exam_id
    )
    _require_anonymized_export_identities(
        reports,
        anonymize=anonymize,
    )
    content = _student_reports_csv(
        reports,
        anonymize=anonymize,
        include_answer_key=include_answer_key,
    )
    report = reports[0]
    filename = _individual_report_filename(
        report,
        anonymize=anonymize,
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
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        [student_id],
    )
    await record_ta_access(
        db, current_user, action="ta.reports.export", target_type="exam", target_id=exam_id
    )
    # _student_reports_pdf is synchronous reportlab rendering — one section
    # per student, so a large class can take a while. Offload it so it
    # doesn't block other requests on this worker process.
    _require_anonymized_export_identities(
        reports,
        anonymize=anonymize,
    )
    content = await run_in_threadpool(
        _student_reports_pdf,
        reports,
        anonymize=anonymize,
        include_answer_key=include_answer_key,
    )
    report = reports[0]
    filename = _individual_report_filename(
        report,
        anonymize=anonymize,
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
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        request.student_ids,
    )
    await record_ta_access(
        db, current_user, action="ta.reports.export", target_type="exam", target_id=exam_id
    )
    _require_anonymized_export_identities(
        reports,
        anonymize=request.anonymize,
    )
    content = _student_reports_csv(
        reports,
        anonymize=request.anonymize,
        include_answer_key=request.include_answer_key,
    )
    filename = _bulk_report_filename(
        reports,
        anonymize=request.anonymize,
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
    current_user: dict[str, Any] = Depends(require_course_staff),
    db: Any = Depends(get_db),
):
    user_id = int(current_user["sub"])
    reports = await _reports_for_export(
        db,
        exam_id,
        user_id,
        request.student_ids,
    )
    await record_ta_access(
        db, current_user, action="ta.reports.export", target_type="exam", target_id=exam_id
    )
    # Bulk export renders one PDF section per selected student — offload the
    # same as the single-student export above so a large class export
    # doesn't stall other users' requests.
    _require_anonymized_export_identities(
        reports,
        anonymize=request.anonymize,
    )
    content = await run_in_threadpool(
        _student_reports_pdf,
        reports,
        anonymize=request.anonymize,
        include_answer_key=request.include_answer_key,
    )
    filename = _bulk_report_filename(
        reports,
        anonymize=request.anonymize,
    )
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}.pdf"'
        },
    )

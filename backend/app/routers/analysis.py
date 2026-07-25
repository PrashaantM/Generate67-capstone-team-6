from collections import defaultdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.analysis import ExamSimilarityResponse, ExamSummaryResponse
from app.services.exam_analytics import (
    build_score_distribution,
    percentage_from_row,
    summarize_percentages,
)
from app.services.variant_labels import fetch_variant_version_map


router = APIRouter(prefix="/analysis", tags=["analysis"])


def _calculate_similarity_score(correct_rates: list[float]) -> float:
    """
    Calculate how similar variant performance is for one question.

    A score of 1.0 means all variants had the same correct rate.
    A lower score means at least one variant performed differently.
    """

    if len(correct_rates) < 2:
        return 0.0

    highest_rate = max(correct_rates)
    lowest_rate = min(correct_rates)

    return round(1 - (highest_rate - lowest_rate), 4)


@router.get(
    "/exams/{exam_id}/similarity",
    response_model=ExamSimilarityResponse,
)
async def get_exam_similarity(
    exam_id: int,
    current_user: dict[str, Any] = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Analyze similarity in exam statistics across generated variants.

    UR2.12:
    Instructor must be able to analyze generated exam statistics
    for similarity in answers per question.

    This compares correctness rates for the same original exam question
    across variants. It uses exam_question_id so shuffled question numbers
    and shuffled answer labels do not break the comparison.
    """

    user_id = int(current_user["sub"])

    await _verify_owned_exam(db, exam_id, user_id)

    rows = await db.fetch(
        """
        SELECT
            ev.variant_id,
            ev.variant_label,
            eq.exam_question_id,
            eq.question_number AS original_question_number,
            COUNT(sqr.student_question_response_id) AS response_count,
            COUNT(*) FILTER (WHERE sqr.is_correct = TRUE) AS correct_count
        FROM exam_variant ev
        JOIN variant_question vq
            ON vq.variant_id = ev.variant_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        LEFT JOIN student_question_response sqr
            ON sqr.variant_question_id = vq.variant_question_id
        WHERE ev.exam_id = $1
        GROUP BY
            ev.variant_id,
            ev.variant_label,
            eq.exam_question_id,
            eq.question_number
        ORDER BY
            eq.question_number,
            ev.variant_label
        """,
        exam_id,
    )

    version_by_id = await fetch_variant_version_map(db, exam_id)

    variant_ids = set()
    questions_by_id = defaultdict(list)

    for row in rows:
        response_count = int(row["response_count"])
        correct_count = int(row["correct_count"])

        correct_rate = 0.0
        if response_count > 0:
            correct_rate = round(correct_count / response_count, 4)

        variant_ids.add(row["variant_id"])

        questions_by_id[row["exam_question_id"]].append(
            {
                "variant_id": row["variant_id"],
                "variant_label": row["variant_label"],
                "response_count": response_count,
                "correct_count": correct_count,
                "correct_rate": correct_rate,
                "question_number": row["original_question_number"],
            }
        )

    questions = []

    for exam_question_id, variant_stats in questions_by_id.items():
        correct_rates = [stat["correct_rate"] for stat in variant_stats]
        similarity_score = _calculate_similarity_score(correct_rates)

        questions.append(
            {
                "exam_question_id": exam_question_id,
                "question_number": variant_stats[0]["question_number"],
                "similarity_score": similarity_score,
                "variant_stats": [
                    {
                        "variant_id": stat["variant_id"],
                        "variant_label": stat["variant_label"],
                        "version_number": version_by_id.get(stat["variant_id"]),
                        "response_count": stat["response_count"],
                        "correct_count": stat["correct_count"],
                        "correct_rate": stat["correct_rate"],
                    }
                    for stat in variant_stats
                ],
            }
        )

    question_scores = [question["similarity_score"] for question in questions]

    overall_similarity_score = 0.0
    if question_scores:
        overall_similarity_score = round(sum(question_scores) / len(question_scores), 4)

    return {
        "exam_id": exam_id,
        "variant_count": len(variant_ids),
        "question_count": len(questions),
        "overall_similarity_score": overall_similarity_score,
        "questions": questions,
    }


async def _verify_owned_exam(db, exam_id: int, user_id: int):
    exam = await db.fetchrow(
        """
        SELECT e.exam_id
        FROM exam e
        JOIN course_offering co ON co.offering_id = e.offering_id
        JOIN course c ON c.course_id = co.course_id
        WHERE e.exam_id = $1
          AND user_can_access_course(c.course_id, $2)
        """,
        exam_id,
        user_id,
    )
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")
    return exam


@router.get(
    "/exams/{exam_id}/summary",
    response_model=ExamSummaryResponse,
)
async def get_exam_summary(
    exam_id: int,
    current_user: dict[str, Any] = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Return class-level result summary for an exam with uploaded results.

    Includes average/median/min/max scores, score distribution,
    per-question correctness rates, and per-variant performance.
    """
    user_id = int(current_user["sub"])
    await _verify_owned_exam(db, exam_id, user_id)

    score_rows = await db.fetch(
        """
        SELECT ser.percentage
        FROM student_exam_result ser
        JOIN result_upload ru ON ru.upload_id = ser.upload_id
        WHERE ru.exam_id = $1
        ORDER BY ser.percentage
        """,
        exam_id,
    )

    percentages = [percentage_from_row(row) for row in score_rows]
    summary = summarize_percentages(percentages)

    question_rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            eq.question_number,
            COUNT(sqr.student_question_response_id) AS response_count,
            COUNT(*) FILTER (WHERE sqr.is_correct = TRUE) AS correct_count
        FROM student_question_response sqr
        JOIN student_exam_result ser
            ON ser.student_exam_result_id = sqr.student_exam_result_id
        JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
        JOIN variant_question vq
            ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        WHERE ru.exam_id = $1
        GROUP BY eq.exam_question_id, eq.question_number
        ORDER BY eq.question_number
        """,
        exam_id,
    )

    variant_rows = await db.fetch(
        """
        SELECT
            ev.variant_id,
            ev.variant_label,
            COUNT(ser.student_exam_result_id) AS student_count,
            ROUND(AVG(ser.percentage)::numeric, 2) AS average_percentage,
            ROUND(MIN(ser.percentage)::numeric, 2) AS min_percentage,
            ROUND(MAX(ser.percentage)::numeric, 2) AS max_percentage
        FROM student_exam_result ser
        JOIN result_upload ru ON ru.upload_id = ser.upload_id
        JOIN exam_variant ev ON ev.variant_id = ser.variant_id
        WHERE ru.exam_id = $1
        GROUP BY ev.variant_id, ev.variant_label
        ORDER BY ev.variant_label
        """,
        exam_id,
    )

    questions = []
    for row in question_rows:
        response_count = int(row["response_count"])
        correct_count = int(row["correct_count"])
        correct_rate = 0.0
        if response_count > 0:
            correct_rate = round(correct_count / response_count, 4)

        questions.append(
            {
                "exam_question_id": row["exam_question_id"],
                "question_number": row["question_number"],
                "response_count": response_count,
                "correct_count": correct_count,
                "correct_rate": correct_rate,
            }
        )

    version_by_id = await fetch_variant_version_map(db, exam_id)

    variants = [
        {
            "variant_id": row["variant_id"],
            "variant_label": row["variant_label"],
            "version_number": version_by_id.get(row["variant_id"]),
            "student_count": int(row["student_count"]),
            "average_percentage": float(row["average_percentage"] or 0),
            "min_percentage": float(row["min_percentage"] or 0),
            "max_percentage": float(row["max_percentage"] or 0),
        }
        for row in variant_rows
    ]

    return {
        "exam_id": exam_id,
        **summary,
        "score_distribution": build_score_distribution(percentages),
        "questions": questions,
        "variants": variants,
    }
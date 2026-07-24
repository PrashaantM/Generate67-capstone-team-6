from collections import defaultdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.analysis import (
    ExamPerformanceComparisonResponse,
    ExamSimilarityResponse,
    ExamSummaryResponse,
)
from app.services.exam_analytics import (
    build_item_statistics,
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


async def _verify_owned_exam(db, exam_id: int, user_id: int):
    exam = await db.fetchrow(
        """
        SELECT exam_id
        FROM exam
        WHERE exam_id = $1
        AND created_by_user_id = $2
        """,
        exam_id,
        user_id,
    )
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")
    return exam


async def _verify_owned_course(db, course_id: int, user_id: int):
    course = await db.fetchrow(
        """
        SELECT course_id
        FROM course
        WHERE course_id = $1
        AND created_by_user_id = $2
        """,
        course_id,
        user_id,
    )
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    return course


async def _verify_exam_variant(db, exam_id: int, variant_id: int):
    variant = await db.fetchrow(
        """
        SELECT variant_id
        FROM exam_variant
        WHERE variant_id = $1
        AND exam_id = $2
        """,
        variant_id,
        exam_id,
    )
    if not variant:
        raise HTTPException(status_code=404, detail="Variant not found")
    return variant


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
        LEFT JOIN student_exam_result ser
            ON ser.student_exam_result_id =
                sqr.student_exam_result_id
        LEFT JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
            AND ru.upload_id = (
                SELECT latest_ru.upload_id
                FROM result_upload latest_ru
                WHERE latest_ru.exam_id = $1
                AND latest_ru.status = 'processed'
                ORDER BY latest_ru.upload_id DESC
                LIMIT 1
            )
        WHERE ev.exam_id = $1
        AND (
            sqr.student_question_response_id IS NULL
            OR ru.upload_id IS NOT NULL
        )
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
                        "version_number": version_by_id.get(
                            stat["variant_id"]
                        ),
                        "response_count": stat["response_count"],
                        "correct_count": stat["correct_count"],
                        "correct_rate": stat["correct_rate"],
                    }
                    for stat in variant_stats
                ],
            }
        )

    question_scores = [
        question["similarity_score"] for question in questions
    ]

    overall_similarity_score = 0.0
    if question_scores:
        overall_similarity_score = round(
            sum(question_scores) / len(question_scores),
            4,
        )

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
    variant_id: int | None = Query(default=None, ge=1),
    current_user: dict[str, Any] = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Return result statistics for an exam with uploaded results.

    Includes overall performance, score distribution, item analysis,
    and per-variant performance. Results can be filtered by variant.
    """

    user_id = int(current_user["sub"])
    await _verify_owned_exam(db, exam_id, user_id)

    if variant_id is not None:
        await _verify_exam_variant(db, exam_id, variant_id)

    score_rows = await db.fetch(
        """
        SELECT
            ser.variant_id,
            ser.percentage
        FROM student_exam_result ser
        JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
        WHERE ru.upload_id = (
            SELECT latest_ru.upload_id
            FROM result_upload latest_ru
            WHERE latest_ru.exam_id = $1
            AND latest_ru.status = 'processed'
            ORDER BY latest_ru.upload_id DESC
            LIMIT 1
        )
        AND (
            $2::integer IS NULL
            OR ser.variant_id = $2
        )
        ORDER BY ser.percentage
        """,
        exam_id,
        variant_id,
    )

    percentages = [
        percentage_from_row(row)
        for row in score_rows
    ]
    summary = summarize_percentages(percentages)

    question_rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            eq.question_number,
            ser.percentage,
            sqr.is_correct
        FROM student_question_response sqr
        JOIN student_exam_result ser
            ON ser.student_exam_result_id =
                sqr.student_exam_result_id
        JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
        JOIN variant_question vq
            ON vq.variant_question_id =
                sqr.variant_question_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        WHERE ru.upload_id = (
            SELECT latest_ru.upload_id
            FROM result_upload latest_ru
            WHERE latest_ru.exam_id = $1
            AND latest_ru.status = 'processed'
            ORDER BY latest_ru.upload_id DESC
            LIMIT 1
        )
        AND (
            $2::integer IS NULL
            OR ser.variant_id = $2
        )
        ORDER BY
            eq.question_number,
            ser.student_exam_result_id
        """,
        exam_id,
        variant_id,
    )

    question_results = defaultdict(
        lambda: {
            "question_number": 0,
            "correctness_values": [],
            "total_scores": [],
        }
    )

    for row in question_rows:
        question_result = question_results[
            row["exam_question_id"]
        ]
        question_result["question_number"] = row["question_number"]
        question_result["correctness_values"].append(
            bool(row["is_correct"])
        )
        question_result["total_scores"].append(
            float(row["percentage"] or 0)
        )

    questions = []

    for exam_question_id, result in question_results.items():
        correctness_values = result["correctness_values"]
        total_scores = result["total_scores"]
        item_statistics = build_item_statistics(
            correctness_values,
            total_scores,
        )

        response_count = len(correctness_values)
        correct_count = sum(
            1 for is_correct in correctness_values if is_correct
        )

        questions.append(
            {
                "exam_question_id": exam_question_id,
                "question_number": result["question_number"],
                "response_count": response_count,
                "correct_count": correct_count,
                "correct_rate": item_statistics["difficulty"],
                "difficulty": item_statistics["difficulty"],
                "point_biserial": item_statistics[
                    "point_biserial"
                ],
                "discrimination_index": item_statistics[
                    "discrimination_index"
                ],
            }
        )

    questions.sort(key=lambda question: question["question_number"])

    variant_rows = await db.fetch(
        """
        SELECT
            ev.variant_id,
            ev.variant_label,
            ser.percentage
        FROM student_exam_result ser
        JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
        JOIN exam_variant ev
            ON ev.variant_id = ser.variant_id
        WHERE ru.upload_id = (
            SELECT latest_ru.upload_id
            FROM result_upload latest_ru
            WHERE latest_ru.exam_id = $1
            AND latest_ru.status = 'processed'
            ORDER BY latest_ru.upload_id DESC
            LIMIT 1
        )
        AND (
            $2::integer IS NULL
            OR ev.variant_id = $2
        )
        ORDER BY
            ev.variant_label,
            ser.percentage
        """,
        exam_id,
        variant_id,
    )

    variant_results = defaultdict(
        lambda: {
            "variant_label": "",
            "percentages": [],
        }
    )

    for row in variant_rows:
        variant_result = variant_results[row["variant_id"]]
        variant_result["variant_label"] = row["variant_label"]
        variant_result["percentages"].append(
            percentage_from_row(row)
        )

    version_by_id = await fetch_variant_version_map(db, exam_id)

    variants = []

    for current_variant_id, result in variant_results.items():
        variant_summary = summarize_percentages(
            result["percentages"]
        )

        variants.append(
            {
                "variant_id": current_variant_id,
                "variant_label": result["variant_label"],
                "version_number": version_by_id.get(
                    current_variant_id
                ),
                **variant_summary,
            }
        )

    variants.sort(key=lambda variant: variant["variant_label"])

    return {
        "exam_id": exam_id,
        "selected_variant_id": variant_id,
        **summary,
        "score_distribution": build_score_distribution(percentages),
        "questions": questions,
        "variants": variants,
    }


@router.get(
    "/courses/{course_id}/performance",
    response_model=ExamPerformanceComparisonResponse,
)
async def get_course_performance(
    course_id: int,
    section: str | None = Query(default=None, min_length=1),
    term: str | None = Query(default=None, min_length=1),
    year: int | None = Query(default=None, ge=1900, le=9999),
    exam_title: str | None = Query(default=None, min_length=1),
    current_user: dict[str, Any] = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Compare exam performance across course offerings and years.

    Results can be filtered by section, term, year, or exam title.
    """

    user_id = int(current_user["sub"])
    await _verify_owned_course(db, course_id, user_id)

    rows = await db.fetch(
        """
        SELECT
            e.exam_id,
            e.exam_title,
            e.exam_date,
            co.offering_id,
            co.section,
            co.term,
            co.year,
            ser.percentage
        FROM exam e
        JOIN course_offering co
            ON co.offering_id = e.offering_id
        LEFT JOIN result_upload ru
            ON ru.upload_id = (
                SELECT latest_ru.upload_id
                FROM result_upload latest_ru
                WHERE latest_ru.exam_id = e.exam_id
                AND latest_ru.status = 'processed'
                ORDER BY latest_ru.upload_id DESC
                LIMIT 1
            )
        LEFT JOIN student_exam_result ser
            ON ser.upload_id = ru.upload_id
        WHERE co.course_id = $1
        AND (
            $2::text IS NULL
            OR co.section = $2
        )
        AND (
            $3::text IS NULL
            OR co.term = $3
        )
        AND (
            $4::integer IS NULL
            OR co.year = $4
        )
        AND (
            $5::text IS NULL
            OR e.exam_title = $5
        )
        ORDER BY
            co.year,
            co.term,
            co.section,
            e.exam_date,
            e.exam_id
        """,
        course_id,
        section,
        term,
        year,
        exam_title,
    )

    exam_results = {}

    for row in rows:
        exam_id = row["exam_id"]

        if exam_id not in exam_results:
            exam_results[exam_id] = {
                "exam_id": exam_id,
                "exam_title": row["exam_title"],
                "exam_date": row["exam_date"],
                "offering_id": row["offering_id"],
                "section": row["section"],
                "term": row["term"],
                "year": row["year"],
                "percentages": [],
            }

        if row["percentage"] is not None:
            exam_results[exam_id]["percentages"].append(
                percentage_from_row(row)
            )

    exams = []

    for result in exam_results.values():
        exam_summary = summarize_percentages(
            result["percentages"]
        )

        exams.append(
            {
                "exam_id": result["exam_id"],
                "exam_title": result["exam_title"],
                "exam_date": result["exam_date"],
                "offering_id": result["offering_id"],
                "section": result["section"],
                "term": result["term"],
                "year": result["year"],
                **exam_summary,
            }
        )

    return {
        "course_id": course_id,
        "exam_count": len(exams),
        "exams": exams,
    }
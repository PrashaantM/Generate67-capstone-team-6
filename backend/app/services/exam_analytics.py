"""
Exam result analytics helpers for UR2.12 summary statistics.
"""

from collections import defaultdict
from math import ceil, sqrt
from statistics import median, pstdev

from app.services.variant_labels import fetch_variant_version_map


SCORE_DISTRIBUTION_BUCKETS = (
    ("0-49%", 0, 50),
    ("50-59%", 50, 60),
    ("60-69%", 60, 70),
    ("70-79%", 70, 80),
    ("80-89%", 80, 90),
    ("90-100%", 90, 100),
)

# Shared by the two writers of exam_analytics_cache: analysis.py's
# get_exam_summary (cache-miss fallback) and the worker's compute_analytics
# task. Both cache a compute_exam_summary(..., variant_id=None) result under
# the same shape, so they share one upsert statement rather than keeping two
# copies in sync by hand.
UPSERT_EXAM_ANALYTICS_CACHE_SQL = """
    INSERT INTO exam_analytics_cache (exam_id, summary, computed_at)
    VALUES ($1, $2::jsonb, now())
    ON CONFLICT (exam_id) DO UPDATE
    SET summary = $2::jsonb, computed_at = now()
"""


def _to_float(value) -> float:
    if value is None:
        return 0.0
    return float(value)


def _validate_item_values(
    item_score_values: list[float],
    total_scores: list[float],
) -> None:
    if len(item_score_values) != len(total_scores):
        raise ValueError(
            "Correctness values and total scores must have the same length."
        )


def calculate_median_percentage(values: list[float]) -> float:
    if not values:
        return 0.0
    return round(float(median(values)), 2)


def calculate_standard_deviation(values: list[float]) -> float:
    if len(values) < 2:
        return 0.0
    return round(float(pstdev(values)), 2)


def build_score_distribution(percentages: list[float]) -> list[dict]:
    invalid_percentages = [
        value
        for value in percentages
        if value < 0 or value > 100
    ]
    if invalid_percentages:
        raise ValueError("Percentages must be between 0 and 100.")

    buckets = []

    for index, (label, lower, upper) in enumerate(
        SCORE_DISTRIBUTION_BUCKETS
    ):
        is_last_bucket = index == len(SCORE_DISTRIBUTION_BUCKETS) - 1

        if is_last_bucket:
            count = sum(
                1
                for value in percentages
                if lower <= value <= upper
            )
        else:
            count = sum(
                1
                for value in percentages
                if lower <= value < upper
            )

        buckets.append({"label": label, "count": count})

    return buckets


def summarize_percentages(percentages: list[float]) -> dict:
    if not percentages:
        return {
            "student_count": 0,
            "average_percentage": 0.0,
            "standard_deviation": 0.0,
            "median_percentage": 0.0,
            "min_percentage": 0.0,
            "max_percentage": 0.0,
        }

    return {
        "student_count": len(percentages),
        "average_percentage": round(sum(percentages) / len(percentages), 2),
        "standard_deviation": calculate_standard_deviation(percentages),
        "median_percentage": calculate_median_percentage(percentages),
        "min_percentage": round(min(percentages), 2),
        "max_percentage": round(max(percentages), 2),
    }


def calculate_question_difficulty(
    item_score_values: list[float],
) -> float:
    if not item_score_values:
        return 0.0

    return round(
        sum(item_score_values) / len(item_score_values),
        4,
    )


def calculate_point_biserial(
    item_score_values: list[float],
    total_scores: list[float],
) -> float:
    _validate_item_values(item_score_values, total_scores)

    if len(item_score_values) < 2:
        return 0.0

    item_score_deviation = pstdev(item_score_values)
    total_score_deviation = pstdev(total_scores)

    if item_score_deviation == 0 or total_score_deviation == 0:
        return 0.0

    item_score_mean = sum(item_score_values) / len(item_score_values)
    total_score_mean = sum(total_scores) / len(total_scores)

    covariance = sum(
        (item_score - item_score_mean)
        * (total_score - total_score_mean)
        for item_score, total_score in zip(
            item_score_values,
            total_scores,
            strict=True,
        )
    ) / len(item_score_values)

    correlation = covariance / (
        item_score_deviation * total_score_deviation
    )

    correlation = max(-1.0, min(1.0, correlation))
    return round(correlation, 4)


def calculate_discrimination_index(
    item_score_values: list[float],
    total_scores: list[float],
) -> float:
    _validate_item_values(item_score_values, total_scores)

    if len(item_score_values) < 2:
        return 0.0

    if max(total_scores) == min(total_scores):
        return 0.0

    ranked_results = sorted(
        zip(total_scores, item_score_values, strict=True),
        key=lambda result: result[0],
    )

    # item analysis commonly compares the upper and lower 27 percent
    group_size = max(1, ceil(len(ranked_results) * 0.27))

    lower_group = ranked_results[:group_size]
    upper_group = ranked_results[-group_size:]

    lower_average_score = (
        sum(item_score for _, item_score in lower_group)
        / group_size
    )
    upper_average_score = (
        sum(item_score for _, item_score in upper_group)
        / group_size
    )

    return round(upper_average_score - lower_average_score, 4)


def build_item_statistics(
    item_score_values: list[float],
    total_scores: list[float],
) -> dict:
    _validate_item_values(item_score_values, total_scores)

    return {
        "difficulty": calculate_question_difficulty(item_score_values),
        "point_biserial": calculate_point_biserial(
            item_score_values,
            total_scores,
        ),
        "discrimination_index": calculate_discrimination_index(
            item_score_values,
            total_scores,
        ),
    }


def percentage_from_row(row) -> float:
    return round(_to_float(row["percentage"]), 2)


async def compute_exam_summary(
    db,
    exam_id: int,
    variant_id: int | None = None,
) -> dict:
    """
    Build the same result-statistics payload GET /analysis/exams/{exam_id}/summary
    returns, live from student_exam_result/student_question_response.

    Extracted out of the router so both the request path (a cache-miss
    fallback — see analysis.py::get_exam_summary) and the worker's
    compute_analytics task (which pre-computes the variant_id=None case
    into exam_analytics_cache) call the exact same aggregation logic.
    `db` accepts either a pooled connection from the FastAPI get_db
    dependency or a raw asyncpg.Connection acquired by the worker.
    """
    score_rows = await db.fetch(
        """
        SELECT
            ser.variant_id,
            ev.variant_label,
            ser.percentage
        FROM student_exam_result ser
        JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
        JOIN exam_variant ev
            ON ev.variant_id = ser.variant_id
        WHERE ru.exam_id = $1
        AND ru.status = 'processed'
        AND (
            $2::integer IS NULL
            OR ser.variant_id = $2
        )
        ORDER BY
            ev.variant_label,
            ser.percentage
        """,
        exam_id,
        variant_id,
    )

    percentages = [
        percentage_from_row(row)
        for row in score_rows
        if row["percentage"] is not None
    ]
    summary = summarize_percentages(percentages)

    question_rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            eq.question_number,
            eq.marks AS question_marks,
            q.general_feedback_correct,
            q.general_feedback_incorrect,
            ser.percentage,
            sqr.is_correct,
            sqr.marks_awarded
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
        JOIN question q
            ON q.question_id = eq.question_id
        WHERE ru.exam_id = $1
        AND ru.status = 'processed'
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
            "general_feedback_correct": None,
            "general_feedback_incorrect": None,
            "item_score_values": [],
            "correctness_values": [],
            "total_scores": [],
        }
    )

    for row in question_rows:
        if row["percentage"] is None:
            continue

        question_marks = float(row["question_marks"])
        marks_awarded = float(row["marks_awarded"])

        item_score = 0.0
        if question_marks > 0:
            item_score = marks_awarded / question_marks

        question_result = question_results[row["exam_question_id"]]
        question_result["question_number"] = row["question_number"]
        question_result["general_feedback_correct"] = row[
            "general_feedback_correct"
        ]
        question_result["general_feedback_incorrect"] = row[
            "general_feedback_incorrect"
        ]
        question_result["item_score_values"].append(item_score)
        question_result["correctness_values"].append(bool(row["is_correct"]))
        question_result["total_scores"].append(float(row["percentage"]))

    questions = []

    for exam_question_id, result in question_results.items():
        item_score_values = result["item_score_values"]
        correctness_values = result["correctness_values"]
        total_scores = result["total_scores"]
        item_statistics = build_item_statistics(
            item_score_values,
            total_scores,
        )

        response_count = len(item_score_values)
        correct_count = sum(1 for is_correct in correctness_values if is_correct)

        questions.append(
            {
                "exam_question_id": exam_question_id,
                "question_number": result["question_number"],
                "response_count": response_count,
                "correct_count": correct_count,
                "difficulty": item_statistics["difficulty"],
                "point_biserial": item_statistics["point_biserial"],
                "discrimination_index": item_statistics["discrimination_index"],
                "general_feedback_correct": result["general_feedback_correct"],
                "general_feedback_incorrect": result["general_feedback_incorrect"],
            }
        )

    questions.sort(key=lambda question: question["question_number"])

    variant_results = defaultdict(
        lambda: {
            "variant_label": "",
            "percentages": [],
        }
    )

    for row in score_rows:
        if row["percentage"] is None:
            continue

        variant_result = variant_results[row["variant_id"]]
        variant_result["variant_label"] = row["variant_label"]
        variant_result["percentages"].append(percentage_from_row(row))

    version_by_id = await fetch_variant_version_map(db, exam_id)

    variants = []

    for current_variant_id, result in variant_results.items():
        variant_summary = summarize_percentages(result["percentages"])

        variants.append(
            {
                "variant_id": current_variant_id,
                "variant_label": result["variant_label"],
                "version_number": version_by_id.get(current_variant_id),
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

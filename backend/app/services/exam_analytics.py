"""
Exam result analytics helpers for UR2.12 summary statistics.
"""

from math import ceil, sqrt
from statistics import median, pstdev


SCORE_DISTRIBUTION_BUCKETS = (
    ("0-49%", 0, 50),
    ("50-59%", 50, 60),
    ("60-69%", 60, 70),
    ("70-79%", 70, 80),
    ("80-89%", 80, 90),
    ("90-100%", 90, 100),
)


def _to_float(value) -> float:
    if value is None:
        return 0.0
    return float(value)


def _validate_item_values(
    correctness_values: list[bool],
    total_scores: list[float],
) -> None:
    if len(correctness_values) != len(total_scores):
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
    correctness_values: list[bool],
) -> float:
    if not correctness_values:
        return 0.0

    correct_count = sum(1 for value in correctness_values if value)
    return round(correct_count / len(correctness_values), 4)


def calculate_point_biserial(
    correctness_values: list[bool],
    total_scores: list[float],
) -> float:
    _validate_item_values(correctness_values, total_scores)

    if len(correctness_values) < 2:
        return 0.0

    correct_scores = [
        float(score)
        for is_correct, score in zip(
            correctness_values,
            total_scores,
            strict=True,
        )
        if is_correct
    ]
    incorrect_scores = [
        float(score)
        for is_correct, score in zip(
            correctness_values,
            total_scores,
            strict=True,
        )
        if not is_correct
    ]

    # both groups are needed for a meaningful correlation
    if not correct_scores or not incorrect_scores:
        return 0.0

    score_deviation = pstdev(total_scores)
    if score_deviation == 0:
        return 0.0

    correct_mean = sum(correct_scores) / len(correct_scores)
    incorrect_mean = sum(incorrect_scores) / len(incorrect_scores)

    correct_proportion = len(correct_scores) / len(total_scores)
    incorrect_proportion = len(incorrect_scores) / len(total_scores)

    correlation = (
        (correct_mean - incorrect_mean)
        / score_deviation
        * sqrt(correct_proportion * incorrect_proportion)
    )

    # rounding can move the result slightly outside the valid range
    correlation = max(-1.0, min(1.0, correlation))
    return round(correlation, 4)


def calculate_discrimination_index(
    correctness_values: list[bool],
    total_scores: list[float],
) -> float:
    _validate_item_values(correctness_values, total_scores)

    if len(correctness_values) < 2:
        return 0.0

    if max(total_scores) == min(total_scores):
        return 0.0

    ranked_results = sorted(
        zip(total_scores, correctness_values, strict=True),
        key=lambda result: result[0],
    )

    # item analysis commonly compares the upper and lower 27 percent
    group_size = max(1, ceil(len(ranked_results) * 0.27))

    lower_group = ranked_results[:group_size]
    upper_group = ranked_results[-group_size:]

    lower_correct_rate = (
        sum(1 for _, is_correct in lower_group if is_correct)
        / group_size
    )
    upper_correct_rate = (
        sum(1 for _, is_correct in upper_group if is_correct)
        / group_size
    )

    return round(upper_correct_rate - lower_correct_rate, 4)


def build_item_statistics(
    correctness_values: list[bool],
    total_scores: list[float],
) -> dict:
    _validate_item_values(correctness_values, total_scores)

    return {
        "difficulty": calculate_question_difficulty(correctness_values),
        "point_biserial": calculate_point_biserial(
            correctness_values,
            total_scores,
        ),
        "discrimination_index": calculate_discrimination_index(
            correctness_values,
            total_scores,
        ),
    }


def percentage_from_row(row) -> float:
    return round(_to_float(row["percentage"]), 2)

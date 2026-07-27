from __future__ import annotations

import math
from collections import defaultdict
from statistics import fmean, median, pstdev
from typing import Any, Iterable


MIN_COHORT_FOR_DESCRIPTIVE_STATS = 2
MIN_COHORT_FOR_PERCENTILE = 2
MIN_COHORT_FOR_DISCRIMINATION = 8
DISCRIMINATION_GROUP_FRACTION = 0.27


def _as_float(value: Any) -> float:
    return float(value or 0)


def calculate_cohort_statistics(percentages: Iterable[float]) -> dict[str, Any]:
    values = [_as_float(value) for value in percentages]
    count = len(values)

    if not values:
        return {
            "student_count": 0,
            "mean_percentage": None,
            "median_percentage": None,
            "population_sd": None,
            "min_percentage": None,
            "max_percentage": None,
        }

    has_descriptive_stats = count >= MIN_COHORT_FOR_DESCRIPTIVE_STATS
    return {
        "student_count": count,
        "mean_percentage": (
            round(fmean(values), 2) if has_descriptive_stats else None
        ),
        "median_percentage": (
            round(float(median(values)), 2) if has_descriptive_stats else None
        ),
        "population_sd": (
            round(float(pstdev(values)), 2) if has_descriptive_stats else None
        ),
        "min_percentage": round(min(values), 2),
        "max_percentage": round(max(values), 2),
    }


def calculate_midpoint_percentiles(
    score_by_result_id: dict[int, float],
) -> dict[int, float | None]:
    """Return midpoint percentiles with tied scores receiving equal values.

    Percentile = (scores below + 0.5 * scores equal) / cohort size * 100.
    A cohort smaller than two deliberately reports the metric as unavailable.
    """

    count = len(score_by_result_id)
    if count < MIN_COHORT_FOR_PERCENTILE:
        return {result_id: None for result_id in score_by_result_id}

    ranked = sorted(
        (_as_float(score), result_id)
        for result_id, score in score_by_result_id.items()
    )
    percentiles: dict[int, float | None] = {}
    start = 0

    while start < count:
        end = start + 1
        score = ranked[start][0]
        while end < count and ranked[end][0] == score:
            end += 1

        equal_count = end - start
        percentile = ((start + (0.5 * equal_count)) / count) * 100
        rounded = round(percentile, 2)
        for _, result_id in ranked[start:end]:
            percentiles[result_id] = rounded

        start = end

    return percentiles


def _pearson_correlation(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 2 or len(xs) != len(ys):
        return None

    mean_x = fmean(xs)
    mean_y = fmean(ys)
    centered_x = [value - mean_x for value in xs]
    centered_y = [value - mean_y for value in ys]
    sum_x_squared = sum(value * value for value in centered_x)
    sum_y_squared = sum(value * value for value in centered_y)

    if sum_x_squared == 0 or sum_y_squared == 0:
        return None

    covariance_sum = sum(
        x_value * y_value
        for x_value, y_value in zip(centered_x, centered_y, strict=True)
    )
    return covariance_sum / math.sqrt(sum_x_squared * sum_y_squared)


def calculate_item_metrics(response_rows: Iterable[Any]) -> dict[int, dict[str, Any]]:
    """Calculate cohort item metrics keyed by original exam_question_id."""

    grouped: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for row in response_rows:
        grouped[int(row["exam_question_id"])].append(
            {
                "result_id": int(row["student_exam_result_id"]),
                "percentage": _as_float(row["percentage"]),
                "is_correct": bool(row["is_correct"]),
            }
        )

    metrics: dict[int, dict[str, Any]] = {}
    for exam_question_id, rows in grouped.items():
        correctness = [1.0 if row["is_correct"] else 0.0 for row in rows]
        percentages = [row["percentage"] for row in rows]
        response_count = len(rows)
        correct_count = sum(1 for row in rows if row["is_correct"])
        item_difficulty = (
            round(correct_count / response_count, 4)
            if response_count > 0
            else None
        )

        point_biserial = _pearson_correlation(correctness, percentages)
        point_biserial_reason = None
        if response_count < 2:
            point_biserial_reason = "Requires at least 2 completed results."
        elif len(set(correctness)) < 2:
            point_biserial_reason = (
                "Unavailable because all students had the same item outcome."
            )
        elif len(set(percentages)) < 2:
            point_biserial_reason = (
                "Unavailable because all students had the same total score."
            )

        discrimination_index = None
        discrimination_reason = None
        if response_count < MIN_COHORT_FOR_DISCRIMINATION:
            discrimination_reason = (
                f"Requires at least {MIN_COHORT_FOR_DISCRIMINATION} "
                "completed results."
            )
        else:
            ordered = sorted(
                rows,
                key=lambda row: (row["percentage"], row["result_id"]),
            )
            group_size = max(
                1,
                int(response_count * DISCRIMINATION_GROUP_FRACTION),
            )
            lower_group = ordered[:group_size]
            upper_group = ordered[-group_size:]
            upper_rate = sum(
                1 for row in upper_group if row["is_correct"]
            ) / group_size
            lower_rate = sum(
                1 for row in lower_group if row["is_correct"]
            ) / group_size
            discrimination_index = round(upper_rate - lower_rate, 4)

        metrics[exam_question_id] = {
            "response_count": response_count,
            "correct_count": correct_count,
            "item_difficulty": item_difficulty,
            "point_biserial": (
                round(point_biserial, 4)
                if point_biserial is not None
                else None
            ),
            "point_biserial_unavailable_reason": point_biserial_reason,
            "discrimination_index": discrimination_index,
            "discrimination_unavailable_reason": discrimination_reason,
        }

    return metrics


def build_anonymized_labels(student_ids: Iterable[int]) -> dict[int, str]:
    unique_ids = sorted({int(student_id) for student_id in student_ids})
    width = max(3, len(str(len(unique_ids))))
    return {
        student_id: f"Student {index:0{width}d}"
        for index, student_id in enumerate(unique_ids, start=1)
    }



def build_masked_student_numbers(
    students: Iterable[dict[str, Any]],
    *,
    mask_width: int = 3,
) -> dict[int, str]:
    '''Mask the prefix and reveal only enough digits to resolve collisions.'''

    if mask_width < 0:
        raise ValueError("mask_width cannot be negative")

    student_numbers = {
        int(student["student_id"]): str(
            student.get("student_number") or ""
        ).strip()
        for student in students
    }

    def masked_value(number: str, reveal_count: int = 0) -> str:
        masked_count = min(mask_width, len(number))
        remaining_mask = max(masked_count - reveal_count, 0)
        return "#" * remaining_mask + number[remaining_mask:]

    masked = {
        student_id: masked_value(number)
        for student_id, number in student_numbers.items()
    }

    collisions: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for student_id, number in student_numbers.items():
        collisions[masked[student_id]].append((student_id, number))

    for collision_group in collisions.values():
        if len(collision_group) < 2:
            continue

        max_reveal = max(
            min(mask_width, len(number))
            for _, number in collision_group
        )
        resolved: dict[int, str] | None = None

        for reveal_count in range(1, max_reveal + 1):
            candidates = {
                student_id: masked_value(number, reveal_count)
                for student_id, number in collision_group
            }
            if len(set(candidates.values())) == len(candidates):
                resolved = candidates
                break

        if resolved is None:
            resolved = {
                student_id: masked_value(number, max_reveal)
                for student_id, number in collision_group
            }

        masked.update(resolved)

    return masked

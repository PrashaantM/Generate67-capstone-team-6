"""
Exam result analytics helpers for UR2.12 summary statistics.
"""

from statistics import median


SCORE_DISTRIBUTION_BUCKETS = (
    ("0-49%", 0, 49),
    ("50-59%", 50, 59),
    ("60-69%", 60, 69),
    ("70-79%", 70, 79),
    ("80-89%", 80, 89),
    ("90-100%", 90, 100),
)


def _to_float(value) -> float:
    if value is None:
        return 0.0
    return float(value)


def calculate_median_percentage(values: list[float]) -> float:
    if not values:
        return 0.0
    return round(float(median(values)), 2)


def build_score_distribution(percentages: list[float]) -> list[dict]:
    buckets = []
    for label, lower, upper in SCORE_DISTRIBUTION_BUCKETS:
        count = sum(1 for value in percentages if lower <= value <= upper)
        buckets.append({"label": label, "count": count})
    return buckets


def summarize_percentages(percentages: list[float]) -> dict:
    if not percentages:
        return {
            "student_count": 0,
            "average_percentage": 0.0,
            "median_percentage": 0.0,
            "min_percentage": 0.0,
            "max_percentage": 0.0,
        }

    return {
        "student_count": len(percentages),
        "average_percentage": round(sum(percentages) / len(percentages), 2),
        "median_percentage": calculate_median_percentage(percentages),
        "min_percentage": round(min(percentages), 2),
        "max_percentage": round(max(percentages), 2),
    }


def percentage_from_row(row) -> float:
    return round(_to_float(row["percentage"]), 2)

"""
Unit tests for exam analytics helpers.
"""

from app.services.exam_analytics import (
    build_score_distribution,
    calculate_median_percentage,
    summarize_percentages,
)


def test_calculate_median_percentage_with_even_count():
    assert calculate_median_percentage([60.0, 80.0]) == 70.0


def test_calculate_median_percentage_with_odd_count():
    assert calculate_median_percentage([50.0, 70.0, 90.0]) == 70.0


def test_summarize_percentages_empty():
    summary = summarize_percentages([])
    assert summary["student_count"] == 0
    assert summary["average_percentage"] == 0.0
    assert summary["median_percentage"] == 0.0


def test_summarize_percentages_returns_expected_stats():
    summary = summarize_percentages([40.0, 60.0, 80.0, 100.0])
    assert summary["student_count"] == 4
    assert summary["average_percentage"] == 70.0
    assert summary["median_percentage"] == 70.0
    assert summary["min_percentage"] == 40.0
    assert summary["max_percentage"] == 100.0


def test_build_score_distribution_buckets():
    distribution = build_score_distribution([45.0, 55.0, 75.0, 95.0])
    assert distribution == [
        {"label": "0-49%", "count": 1},
        {"label": "50-59%", "count": 1},
        {"label": "60-69%", "count": 0},
        {"label": "70-79%", "count": 1},
        {"label": "80-89%", "count": 0},
        {"label": "90-100%", "count": 1},
    ]

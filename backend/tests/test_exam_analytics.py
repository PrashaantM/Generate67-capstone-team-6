"""
Unit tests for exam analytics helpers.
"""

import pytest

from app.services.exam_analytics import (
    build_item_statistics,
    build_score_distribution,
    calculate_discrimination_index,
    calculate_median_percentage,
    calculate_point_biserial,
    calculate_question_difficulty,
    calculate_standard_deviation,
    summarize_percentages,
)

@pytest.mark.parametrize("percentage", [-0.01, 100.01])
def test_build_score_distribution_rejects_invalid_percentages(percentage):
    with pytest.raises(
        ValueError,
        match="Percentages must be between 0 and 100.",
    ):
        build_score_distribution([percentage])


def test_calculate_median_percentage_with_even_count():
    assert calculate_median_percentage([60.0, 80.0]) == 70.0


def test_calculate_median_percentage_with_odd_count():
    assert calculate_median_percentage([50.0, 70.0, 90.0]) == 70.0


def test_calculate_median_percentage_returns_zero_when_empty():
    assert calculate_median_percentage([]) == 0.0


def test_calculate_standard_deviation():
    result = calculate_standard_deviation([40.0, 60.0, 80.0, 100.0])

    assert result == 22.36


def test_calculate_standard_deviation_returns_zero_when_empty():
    assert calculate_standard_deviation([]) == 0.0


def test_calculate_standard_deviation_returns_zero_for_one_score():
    assert calculate_standard_deviation([80.0]) == 0.0


def test_summarize_percentages_empty():
    summary = summarize_percentages([])

    assert summary["student_count"] == 0
    assert summary["average_percentage"] == 0.0
    assert summary["standard_deviation"] == 0.0
    assert summary["median_percentage"] == 0.0
    assert summary["min_percentage"] == 0.0
    assert summary["max_percentage"] == 0.0


def test_summarize_percentages_returns_expected_stats():
    summary = summarize_percentages([40.0, 60.0, 80.0, 100.0])

    assert summary["student_count"] == 4
    assert summary["average_percentage"] == 70.0
    assert summary["standard_deviation"] == 22.36
    assert summary["median_percentage"] == 70.0
    assert summary["min_percentage"] == 40.0
    assert summary["max_percentage"] == 100.0


def test_build_score_distribution_buckets():
    distribution = build_score_distribution(
        [45.0, 55.0, 65.0, 75.0, 85.0, 95.0]
    )

    assert distribution == [
        {"label": "0-49%", "count": 1},
        {"label": "50-59%", "count": 1},
        {"label": "60-69%", "count": 1},
        {"label": "70-79%", "count": 1},
        {"label": "80-89%", "count": 1},
        {"label": "90-100%", "count": 1},
    ]


def test_build_score_distribution_covers_fractional_boundaries():
    percentages = [
        0.0,
        49.5,
        50.0,
        59.5,
        60.0,
        69.5,
        70.0,
        79.5,
        80.0,
        89.5,
        90.0,
        99.5,
        100.0,
    ]

    distribution = build_score_distribution(percentages)

    assert distribution == [
        {"label": "0-49%", "count": 2},
        {"label": "50-59%", "count": 2},
        {"label": "60-69%", "count": 2},
        {"label": "70-79%", "count": 2},
        {"label": "80-89%", "count": 2},
        {"label": "90-100%", "count": 3},
    ]

    assert sum(bucket["count"] for bucket in distribution) == len(
        percentages
    )


def test_build_score_distribution_counts_each_boundary_once():
    percentages = [49.999, 50.0, 59.999, 60.0, 89.999, 90.0]

    distribution = build_score_distribution(percentages)

    assert distribution == [
        {"label": "0-49%", "count": 1},
        {"label": "50-59%", "count": 2},
        {"label": "60-69%", "count": 1},
        {"label": "70-79%", "count": 0},
        {"label": "80-89%", "count": 1},
        {"label": "90-100%", "count": 1},
    ]

    assert sum(bucket["count"] for bucket in distribution) == len(
        percentages
    )


def test_calculate_question_difficulty():
    correctness_values = [True, True, True, False]

    assert calculate_question_difficulty(correctness_values) == 0.75


def test_calculate_question_difficulty_returns_zero_when_empty():
    assert calculate_question_difficulty([]) == 0.0


def test_calculate_point_biserial():
    correctness_values = [False, False, True, True]
    total_scores = [40.0, 50.0, 80.0, 90.0]

    assert calculate_point_biserial(
        correctness_values,
        total_scores,
    ) == pytest.approx(0.9701)


def test_calculate_point_biserial_returns_zero_when_all_answers_match():
    correctness_values = [True, True, True]
    total_scores = [60.0, 70.0, 80.0]

    assert calculate_point_biserial(
        correctness_values,
        total_scores,
    ) == 0.0


def test_calculate_point_biserial_returns_zero_for_equal_scores():
    correctness_values = [False, True]
    total_scores = [70.0, 70.0]

    assert calculate_point_biserial(
        correctness_values,
        total_scores,
    ) == 0.0


def test_calculate_discrimination_index():
    correctness_values = [False, False, True, True]
    total_scores = [40.0, 50.0, 80.0, 90.0]

    assert calculate_discrimination_index(
        correctness_values,
        total_scores,
    ) == 1.0


def test_calculate_discrimination_index_can_be_negative():
    correctness_values = [True, True, False, False]
    total_scores = [40.0, 50.0, 80.0, 90.0]

    assert calculate_discrimination_index(
        correctness_values,
        total_scores,
    ) == -1.0


def test_calculate_discrimination_index_returns_zero_for_equal_scores():
    correctness_values = [True, False, True, False]
    total_scores = [70.0, 70.0, 70.0, 70.0]

    assert calculate_discrimination_index(
        correctness_values,
        total_scores,
    ) == 0.0


def test_item_calculations_reject_different_list_lengths():
    with pytest.raises(
        ValueError,
        match="Correctness values and total scores must have the same length.",
    ):
        calculate_point_biserial([True, False], [80.0])


def test_build_item_statistics():
    statistics = build_item_statistics(
        [False, False, True, True],
        [40.0, 50.0, 80.0, 90.0],
    )

    assert statistics == {
        "difficulty": 0.5,
        "point_biserial": pytest.approx(0.9701),
        "discrimination_index": 1.0,
    }


def test_build_item_statistics_accounts_for_partial_credit():
    statistics = build_item_statistics(
        [0.5, 0.5, 0.5],
        [40.0, 60.0, 80.0],
    )

    assert statistics == {
        "difficulty": 0.5,
        "point_biserial": 0.0,
        "discrimination_index": 0.0,
    }


def test_partial_credit_item_correlation():
    item_score_values = [0.0, 0.5, 0.5, 1.0]
    total_scores = [40.0, 60.0, 70.0, 90.0]

    assert calculate_point_biserial(
        item_score_values,
        total_scores,
    ) == pytest.approx(0.9806)


def test_partial_credit_discrimination_index():
    item_score_values = [0.0, 0.5, 0.5, 1.0]
    total_scores = [40.0, 60.0, 70.0, 90.0]

    assert calculate_discrimination_index(
        item_score_values,
        total_scores,
    ) == 0.5
    
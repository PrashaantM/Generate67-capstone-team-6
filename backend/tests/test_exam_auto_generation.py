"""Tests for parametric exam auto-generation (Issue 5.2)."""

from decimal import Decimal

import pytest

from app.services.exam_auto_generation import (
    DEFAULT_MARKS_BY_DIFFICULTY,
    InsufficientQuestionsError,
    _mandatory_difficulty_errors,
    apply_difficulty_distribution,
    calculate_marks_by_difficulty,
    normalize_distribution,
)


class TestDistributionHelpers:
    def test_mandatory_difficulty_errors_for_missing_metadata(self):
        errors = _mandatory_difficulty_errors(
            [{"question_id": 42, "difficulty": None}]
        )
        assert len(errors) == 1
        assert "Mandatory question 42" in errors[0]

    def test_mandatory_difficulty_errors_empty_for_valid_rows(self):
        assert _mandatory_difficulty_errors(
            [{"question_id": 1, "difficulty": "easy"}]
        ) == []

    def test_normalize_distribution_fills_missing_levels(self):
        assert normalize_distribution({"easy": 2}) == {
            "easy": 2,
            "medium": 0,
            "hard": 0,
        }

    def test_calculate_marks_by_difficulty_uses_defaults(self):
        assert calculate_marks_by_difficulty("easy") == Decimal("1")
        assert calculate_marks_by_difficulty("medium") == DEFAULT_MARKS_BY_DIFFICULTY["medium"]
        assert calculate_marks_by_difficulty("hard") == Decimal("3")

    def test_calculate_marks_by_difficulty_uses_custom_map(self):
        custom = {"easy": Decimal("2.5"), "medium": Decimal("4"), "hard": Decimal("6")}
        assert calculate_marks_by_difficulty("medium", custom) == Decimal("4")


class TestApplyDifficultyDistribution:
    def test_samples_exact_counts_per_level(self):
        import random

        available = {
            "easy": [{"question_id": 1}, {"question_id": 2}, {"question_id": 3}],
            "medium": [{"question_id": 4}, {"question_id": 5}],
            "hard": [{"question_id": 6}],
        }
        selected = apply_difficulty_distribution(
            available,
            {"easy": 2, "medium": 1, "hard": 1},
            random.Random(7),
        )
        assert len(selected) == 4
        easy_ids = {row["question_id"] for row in selected if row["question_id"] in {1, 2, 3}}
        assert len(easy_ids) == 2

    def test_raises_when_not_enough_questions(self):
        import random

        available = {"easy": [{"question_id": 1}], "medium": [], "hard": []}
        with pytest.raises(InsufficientQuestionsError):
            apply_difficulty_distribution(
                available,
                {"easy": 2, "medium": 0, "hard": 0},
                random.Random(1),
            )

    def test_is_deterministic_with_seed(self):
        import random

        available = {
            "easy": [{"question_id": i} for i in range(1, 6)],
            "medium": [{"question_id": i} for i in range(6, 11)],
            "hard": [{"question_id": i} for i in range(11, 14)],
        }
        distribution = {"easy": 2, "medium": 3, "hard": 1}
        first = apply_difficulty_distribution(available, distribution, random.Random("seed-a"))
        second = apply_difficulty_distribution(available, distribution, random.Random("seed-a"))
        assert [row["question_id"] for row in first] == [row["question_id"] for row in second]

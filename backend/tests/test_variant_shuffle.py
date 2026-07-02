"""Unit tests for variant shuffle logic (FR13.1, FR13.4)."""

import random

import pytest

from app.services.variant_shuffle import (
    AnswerOptionData,
    ExamQuestionData,
    UniquePermutationError,
    build_variant_plans,
    fisher_yates_shuffle,
    generate_unique_question_orders,
    max_unique_question_orders,
)


def _question(exam_question_id: int, number: int, labels: tuple[str, ...]) -> ExamQuestionData:
    return ExamQuestionData(
        exam_question_id=exam_question_id,
        question_number=number,
        answer_options=tuple(
            AnswerOptionData(answer_option_id=index, default_label=label)
            for index, label in enumerate(labels, start=1)
        ),
    )


class TestFisherYatesShuffle:
    def test_preserves_elements(self):
        source = [1, 2, 3, 4]
        shuffled = fisher_yates_shuffle(source, random.Random(7))
        assert sorted(shuffled) == sorted(source)
        assert source == [1, 2, 3, 4]

    def test_is_deterministic_with_seed(self):
        rng_a = random.Random(99)
        rng_b = random.Random(99)
        assert fisher_yates_shuffle([1, 2, 3, 4, 5], rng_a) == fisher_yates_shuffle(
            [1, 2, 3, 4, 5], rng_b
        )


class TestUniqueQuestionOrders:
    def test_rejects_impossible_count(self):
        with pytest.raises(UniquePermutationError):
            generate_unique_question_orders([1, 2, 3], 7, random.Random(1))

    def test_generates_distinct_orders(self):
        orders = generate_unique_question_orders([10, 20, 30], 3, random.Random(3))
        assert len(orders) == 3
        assert len({tuple(order) for order in orders}) == 3

    def test_max_unique_orders_matches_factorial(self):
        assert max_unique_question_orders(3) == 6
        assert max_unique_question_orders(1) == 1


class TestBuildVariantPlans:
    def test_questions_strategy_shuffles_order_only(self):
        questions = [
            _question(1, 1, ("A", "B", "C")),
            _question(2, 2, ("A", "B")),
        ]
        plans = build_variant_plans(questions, 2, "questions", random.Random(5))

        assert [plan.variant_label for plan in plans] == ["A", "B"]
        orders = [tuple(q.exam_question_id for q in plan.questions) for plan in plans]
        assert orders[0] != orders[1]
        assert plans[0].questions[0].answer_options[0].option_label == "A"

    def test_answers_strategy_keeps_question_order(self):
        questions = [
            _question(1, 1, ("A", "B", "C")),
            _question(2, 2, ("A", "B")),
        ]
        plans = build_variant_plans(questions, 2, "answers", random.Random(11))

        for plan in plans:
            assert [q.exam_question_id for q in plan.questions] == [1, 2]
            assert [opt.option_label for opt in plan.questions[0].answer_options] == [
                "A",
                "B",
                "C",
            ]

    def test_both_strategy_shuffles_questions_and_answers(self):
        questions = [
            _question(1, 1, ("A", "B", "C", "D")),
            _question(2, 2, ("A", "B", "C")),
            _question(3, 3, ("A", "B")),
        ]
        plans = build_variant_plans(questions, 3, "both", random.Random(21))

        question_orders = [tuple(q.exam_question_id for q in plan.questions) for plan in plans]
        assert len({order for order in question_orders}) == 3
        assert plans[0].questions[0].answer_options[0].option_label == "A"

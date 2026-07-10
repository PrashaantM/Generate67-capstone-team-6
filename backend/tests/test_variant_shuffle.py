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

        assert [plan.variant_label for plan in plans] == ["1", "2"]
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

    def test_answers_strategy_preserves_answer_option_ids(self):
        """FR13.3: shuffling labels must not drop or replace answer_option_id values."""
        questions = [_question(1, 1, ("A", "B", "C", "D"))]
        plans = build_variant_plans(questions, 2, "answers", random.Random(11))

        for plan in plans:
            options = plan.questions[0].answer_options
            assert sorted(option.answer_option_id for option in options) == [1, 2, 3, 4]
            assert sorted(option.option_label for option in options) == ["A", "B", "C", "D"]

    def test_both_strategy_assigns_permuted_option_labels(self):
        """FR13.3: answer labels may change but remain a full A-D set per question."""
        questions = [
            _question(1, 1, ("A", "B", "C", "D")),
            _question(2, 2, ("A", "B", "C")),
        ]
        plans = build_variant_plans(questions, 2, "both", random.Random(42))

        def mapping_for_question(plan, exam_question_id: int):
            question = next(
                item for item in plan.questions if item.exam_question_id == exam_question_id
            )
            return tuple(
                (option.answer_option_id, option.option_label)
                for option in question.answer_options
            )

        mappings = [mapping_for_question(plan, 1) for plan in plans]
        assert all(
            sorted(label for _, label in mapping) == ["A", "B", "C", "D"]
            for mapping in mappings
        )
        assert mappings[0] != mappings[1]

    def test_both_strategy_avoids_consecutive_same_correct_labels(self):
        """Correct answer labels should not repeat on back-to-back questions."""
        from app.services.variant_shuffle import _correct_label_for_mappings

        questions = [
            ExamQuestionData(
                exam_question_id=1,
                question_number=1,
                answer_options=(
                    AnswerOptionData(1, "A", False),
                    AnswerOptionData(2, "B", True),
                    AnswerOptionData(3, "C", False),
                ),
            ),
            ExamQuestionData(
                exam_question_id=2,
                question_number=2,
                answer_options=(
                    AnswerOptionData(4, "A", False),
                    AnswerOptionData(5, "B", False),
                    AnswerOptionData(6, "C", True),
                ),
            ),
            ExamQuestionData(
                exam_question_id=3,
                question_number=3,
                answer_options=(
                    AnswerOptionData(7, "A", True),
                    AnswerOptionData(8, "B", False),
                    AnswerOptionData(9, "C", False),
                ),
            ),
        ]
        plans = build_variant_plans(questions, 1, "both", random.Random(42))
        plan = plans[0]

        correct_labels = []
        for question in plan.questions:
            source = next(
                item for item in questions if item.exam_question_id == question.exam_question_id
            )
            correct_labels.append(
                _correct_label_for_mappings(source.answer_options, question.answer_options)
            )

        for index in range(1, len(correct_labels)):
            if correct_labels[index - 1] and correct_labels[index]:
                assert correct_labels[index - 1] != correct_labels[index]

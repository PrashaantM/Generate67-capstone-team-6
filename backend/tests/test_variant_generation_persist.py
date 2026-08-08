"""
Regression coverage for app/services/variant_generation.py::_persist_plans.

PostgreSQL does not guarantee that INSERT ... SELECT ... FROM UNNEST ...
RETURNING preserves source-array order (that's an unspecified detail of the
current plan shape, not a documented contract). _persist_plans used to zip()
plans/questions against RETURNING rows positionally, which would silently
attach one variant's persisted questions/answers to another variant, or one
question's answer options to a different question, if Postgres ever returned
rows in a different order than it was given them.

This fake db returns every batched RETURNING result in reverse order to
prove the fix (correlating by variant_label and exam_question_id, both
unique within their batch -- see _persist_plans's docstring) is actually key
based rather than incidentally still working because the fake happened to
preserve order.
"""

from datetime import datetime

from app.services.variant_generation import _persist_plans
from app.services.variant_shuffle import (
    AnswerOptionData,
    GeneratedVariantPlan,
    VariantAnswerMapping,
    VariantQuestionMapping,
)


class ReversedReturningDb:
    """
    Minimal fake asyncpg connection for _persist_plans. variant_id and
    variant_question_id are deterministic functions of the identifying
    columns (variant_label, exam_question_id) so the test can independently
    recompute "what should this row's id have been" and check the recorded
    INSERT INTO variant_answer_option call used exactly that id -- not
    whatever id happened to land in that position after reversal.
    """

    def __init__(self):
        self.answer_option_calls: list[tuple[list, list, list]] = []

    @staticmethod
    def variant_id_for(label: str) -> int:
        return 1000 + int(label)

    @staticmethod
    def variant_question_id_for(variant_id: int, exam_question_id: int) -> int:
        return variant_id * 100_000 + exam_question_id

    async def fetch(self, query, *args):
        if "INSERT INTO exam_variant" in query:
            _exam_id, _generation_id, labels = args
            rows = [
                {
                    "variant_id": self.variant_id_for(label),
                    "exam_id": _exam_id,
                    "variant_label": label,
                    "status": "generated",
                    "generated_at": datetime(2026, 6, 25, 12, 0, 0),
                }
                for label in labels
            ]
            return list(reversed(rows))

        if "INSERT INTO variant_question" in query:
            variant_id, exam_question_ids, _question_numbers = args
            rows = [
                {
                    "variant_question_id": self.variant_question_id_for(
                        variant_id, exam_question_id
                    ),
                    "exam_question_id": exam_question_id,
                }
                for exam_question_id in exam_question_ids
            ]
            return list(reversed(rows))

        raise AssertionError(f"Unexpected fetch: {query}")

    async def execute(self, query, *args):
        if "INSERT INTO variant_answer_option" in query:
            variant_question_ids, answer_option_ids, option_labels = args
            self.answer_option_calls.append(
                (variant_question_ids, answer_option_ids, option_labels)
            )
            return "INSERT 0 " + str(len(variant_question_ids))
        raise AssertionError(f"Unexpected execute: {query}")


def _plan(label: str, question_specs: list[tuple[int, list[int]]]) -> GeneratedVariantPlan:
    """question_specs: list of (exam_question_id, [answer_option_id, ...])."""
    questions = []
    for question_number, (exam_question_id, answer_option_ids) in enumerate(
        question_specs, start=1
    ):
        answer_options = tuple(
            VariantAnswerMapping(
                answer_option_id=answer_option_id,
                option_label=chr(ord("A") + index),
            )
            for index, answer_option_id in enumerate(answer_option_ids)
        )
        questions.append(
            VariantQuestionMapping(
                exam_question_id=exam_question_id,
                question_number=question_number,
                answer_options=answer_options,
            )
        )
    return GeneratedVariantPlan(variant_label=label, questions=tuple(questions))


async def test_persist_plans_correlates_by_key_when_returning_rows_are_reordered():
    db = ReversedReturningDb()

    # Two variants, each covering the same two exam questions in a
    # different (plan-specific) order -- exactly what build_variant_plans
    # produces for a "questions"/"both" strategy generation.
    plans = [
        _plan("1", [(501, [9000, 9001]), (502, [9010, 9011])]),
        _plan("2", [(502, [9010, 9011]), (501, [9000, 9001])]),
    ]

    variants = await _persist_plans(db, exam_id=7, plans=plans, generation_id=42)

    # Each VariantResponse must report the variant_id belonging to its own
    # label, not a label it got swapped with via reversed RETURNING rows.
    variant_id_by_label = {variant.variant_label: variant.variant_id for variant in variants}
    assert variant_id_by_label == {
        "1": ReversedReturningDb.variant_id_for("1"),
        "2": ReversedReturningDb.variant_id_for("2"),
    }

    assert len(db.answer_option_calls) == 2

    for label in ("1", "2"):
        variant_id = variant_id_by_label[label]
        vq_id_501 = ReversedReturningDb.variant_question_id_for(variant_id, 501)
        vq_id_502 = ReversedReturningDb.variant_question_id_for(variant_id, 502)

        matching_call = next(
            call
            for call in db.answer_option_calls
            if vq_id_501 in call[0] or vq_id_502 in call[0]
        )
        variant_question_ids, answer_option_ids, _labels = matching_call

        recorded = dict(zip(variant_question_ids, answer_option_ids))
        # Every option persisted under vq_id_501 must be one of question
        # 501's real options (never 502's, and never the other variant's
        # variant_question_id).
        options_501 = {
            option_id
            for vq_id, option_id in zip(variant_question_ids, answer_option_ids)
            if vq_id == vq_id_501
        }
        options_502 = {
            option_id
            for vq_id, option_id in zip(variant_question_ids, answer_option_ids)
            if vq_id == vq_id_502
        }
        assert options_501 == {9000, 9001}
        assert options_502 == {9010, 9011}


async def test_persist_plans_returns_empty_list_for_no_plans():
    db = ReversedReturningDb()

    variants = await _persist_plans(db, exam_id=7, plans=[], generation_id=42)

    assert variants == []
    assert db.answer_option_calls == []

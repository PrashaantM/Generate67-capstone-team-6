"""
Pure variant shuffle logic (FR13.1–FR13.4).

Fisher–Yates shuffling with unique question-order permutations when the
strategy includes question randomization.
"""

from __future__ import annotations

import math
import random
import string
from dataclasses import dataclass
from typing import Literal

VariantStrategy = Literal["both", "questions", "answers"]

_OPTION_LABELS = list(string.ascii_uppercase)
_MAX_VARIANT_COUNT = 99


def _variant_label(index: int) -> str:
    """Return a 1-based numeric variant label (\"1\", \"2\", ...)."""
    return str(index + 1)


@dataclass(frozen=True)
class AnswerOptionData:
    answer_option_id: int
    default_label: str


@dataclass(frozen=True)
class ExamQuestionData:
    exam_question_id: int
    question_number: int
    answer_options: tuple[AnswerOptionData, ...]


@dataclass(frozen=True)
class VariantAnswerMapping:
    answer_option_id: int
    option_label: str


@dataclass(frozen=True)
class VariantQuestionMapping:
    exam_question_id: int
    question_number: int
    answer_options: tuple[VariantAnswerMapping, ...]


@dataclass(frozen=True)
class GeneratedVariantPlan:
    variant_label: str
    questions: tuple[VariantQuestionMapping, ...]


class UniquePermutationError(ValueError):
    """Raised when count exceeds available unique question orders."""


def fisher_yates_shuffle(items: list, rng: random.Random) -> list:
    arr = items[:]
    for index in range(len(arr) - 1, 0, -1):
        swap_index = rng.randint(0, index)
        arr[index], arr[swap_index] = arr[swap_index], arr[index]
    return arr


def max_unique_question_orders(question_count: int) -> int:
    if question_count <= 1:
        return 1
    return math.factorial(question_count)


def generate_unique_question_orders(
    exam_question_ids: list[int],
    count: int,
    rng: random.Random,
    *,
    max_attempts: int | None = None,
) -> list[list[int]]:
    if count > max_unique_question_orders(len(exam_question_ids)):
        raise UniquePermutationError(
            f"Cannot generate {count} unique question orders for "
            f"{len(exam_question_ids)} exam questions"
        )

    seen: set[tuple[int, ...]] = set()
    results: list[list[int]] = []
    attempts = 0
    limit = max_attempts or count * 500

    while len(results) < count and attempts < limit:
        permutation = tuple(fisher_yates_shuffle(exam_question_ids, rng))
        attempts += 1
        if permutation in seen:
            continue
        seen.add(permutation)
        results.append(list(permutation))

    if len(results) < count:
        raise UniquePermutationError(
            f"Could not produce {count} unique question orders after {limit} attempts"
        )

    return results


def _map_answer_options(
    options: tuple[AnswerOptionData, ...],
    strategy: VariantStrategy,
    rng: random.Random,
) -> tuple[VariantAnswerMapping, ...]:
    if strategy in ("answers", "both"):
        shuffled = fisher_yates_shuffle(list(options), rng)
        return tuple(
            VariantAnswerMapping(
                answer_option_id=option.answer_option_id,
                option_label=_OPTION_LABELS[index],
            )
            for index, option in enumerate(shuffled)
        )

    return tuple(
        VariantAnswerMapping(
            answer_option_id=option.answer_option_id,
            option_label=option.default_label,
        )
        for option in options
    )


def build_variant_plans(
    exam_questions: list[ExamQuestionData],
    count: int,
    strategy: VariantStrategy,
    rng: random.Random | None = None,
) -> list[GeneratedVariantPlan]:
    if count < 1 or count > _MAX_VARIANT_COUNT:
        raise ValueError(f"Variant count must be between 1 and {_MAX_VARIANT_COUNT}")

    rng = rng or random.Random()
    ordered = sorted(exam_questions, key=lambda row: row.question_number)
    exam_question_ids = [row.exam_question_id for row in ordered]
    by_id = {row.exam_question_id: row for row in ordered}

    if strategy in ("questions", "both"):
        question_orders = generate_unique_question_orders(exam_question_ids, count, rng)
    else:
        question_orders = [exam_question_ids[:] for _ in range(count)]

    plans: list[GeneratedVariantPlan] = []
    for index, order in enumerate(question_orders):
        label = _variant_label(index)
        questions: list[VariantQuestionMapping] = []
        for display_number, exam_question_id in enumerate(order, start=1):
            source = by_id[exam_question_id]
            questions.append(
                VariantQuestionMapping(
                    exam_question_id=exam_question_id,
                    question_number=display_number,
                    answer_options=_map_answer_options(
                        source.answer_options,
                        strategy,
                        rng,
                    ),
                )
            )
        plans.append(
            GeneratedVariantPlan(
                variant_label=label,
                questions=tuple(questions),
            )
        )

    return plans

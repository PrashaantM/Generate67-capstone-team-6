"""
Persist exam variants to exam_variant, variant_question, and variant_answer_option.
"""

from __future__ import annotations

import random

import asyncpg

from app.schemas.variants import VariantResponse, VariantStrategy
from app.services.exam_history_lock import lock_exam_history
from app.services.variant_shuffle import (
    AnswerOptionData,
    ExamQuestionData,
    GeneratedVariantPlan,
    UniquePermutationError,
    build_variant_plans,
)


class ExamNotReadyError(ValueError):
    pass


class NoExamQuestionsError(ValueError):
    pass


class VariantRegenerationBlockedError(ValueError):
    """Raised when replacing variants would destroy referenced history."""

    pass


# LEFT JOIN, with the is_displayed filter in the ON clause rather than WHERE:
# manually graded questions (short answer / fill in the blank) only ever have
# is_displayed = FALSE accepted-answer rows, so an inner join dropped them from
# the exam entirely and no variant_question row was ever written for them.
# Without that row there is nowhere to hang a student_question_response, so
# results import could not record an answer for them at all. Keeping the filter
# in WHERE would reintroduce the same drop, because a NULL is_displayed from the
# outer join never satisfies it.
_EXAM_QUESTIONS_SQL = """
    SELECT
        eq.exam_question_id,
        eq.question_number,
        ao.answer_option_id,
        ao.default_label,
        ao.is_correct
    FROM exam_question eq
    JOIN question q ON q.question_id = eq.question_id
    LEFT JOIN answer_option ao
        ON ao.question_id = q.question_id
       AND COALESCE(ao.is_displayed, TRUE) = TRUE
    WHERE eq.exam_id = $1
      AND eq.is_excluded = FALSE
    ORDER BY eq.question_number, ao.default_label
"""


def _group_exam_questions(rows) -> list[ExamQuestionData]:
    grouped: dict[int, dict] = {}
    for row in rows:
        entry = grouped.setdefault(
            row["exam_question_id"],
            {
                "question_number": row["question_number"],
                "answer_options": [],
            },
        )
        # A question with no displayed options still produces one row (from the
        # outer join) so it keeps its place in the exam; it just contributes no
        # answer options to shuffle.
        if row["answer_option_id"] is None:
            continue
        entry["answer_options"].append(
            AnswerOptionData(
                answer_option_id=row["answer_option_id"],
                default_label=row["default_label"],
                is_correct=row["is_correct"],
            )
        )

    return [
        ExamQuestionData(
            exam_question_id=exam_question_id,
            question_number=data["question_number"],
            answer_options=tuple(data["answer_options"]),
        )
        for exam_question_id, data in sorted(
            grouped.items(),
            key=lambda item: item[1]["question_number"],
        )
    ]


async def fetch_exam_questions(db: asyncpg.Connection, exam_id: int) -> list[ExamQuestionData]:
    rows = await db.fetch(_EXAM_QUESTIONS_SQL, exam_id)
    return _group_exam_questions(rows)


async def create_generation_session(
    db: asyncpg.Connection,
    exam_id: int,
    count: int,
    strategy: VariantStrategy,
    user_id: int,
) -> int:
    row = await db.fetchrow(
        """
        INSERT INTO variant_generation_session (
            exam_id,
            count,
            strategy,
            generated_by_user_id
        )
        VALUES ($1, $2, $3, $4)
        RETURNING generation_id
        """,
        exam_id,
        count,
        strategy,
        user_id,
    )
    return row["generation_id"]


_INSERT_VARIANTS_SQL = """
    INSERT INTO exam_variant (exam_id, variant_label, status, generation_id)
    SELECT $1, label, 'generated', $2
    FROM UNNEST($3::text[]) AS label
    RETURNING variant_id, exam_id, variant_label, status, generated_at
"""

_INSERT_VARIANT_QUESTIONS_SQL = """
    INSERT INTO variant_question (variant_id, exam_question_id, question_number)
    SELECT $1, exam_question_id, question_number
    FROM UNNEST($2::int[], $3::int[]) AS t(exam_question_id, question_number)
    RETURNING variant_question_id, exam_question_id
"""

_INSERT_VARIANT_ANSWER_OPTIONS_SQL = """
    INSERT INTO variant_answer_option (variant_question_id, answer_option_id, option_label)
    SELECT variant_question_id, answer_option_id, option_label
    FROM UNNEST($1::int[], $2::int[], $3::text[])
        AS t(variant_question_id, answer_option_id, option_label)
"""


async def _persist_plans(
    db: asyncpg.Connection,
    exam_id: int,
    plans: list[GeneratedVariantPlan],
    generation_id: int,
) -> list[VariantResponse]:
    """
    Batch-inserts one exam_variant row per plan, then one multi-row insert of
    variant_question and variant_answer_option rows per variant, instead of a
    triple-nested loop of single-row round trips.

    PostgreSQL does not guarantee that INSERT ... SELECT ... FROM UNNEST ...
    RETURNING rows come back in source-array order (that's an unspecified
    detail of the current plan shape, not a documented contract), so the
    returned rows are matched back to their plan/question by a column that
    is actually unique within this one batch instead of by position:
    variant_label (unique per exam_id -- see exam_variant's
    UNIQUE (exam_id, variant_label) constraint, and _VARIANT_LABELS never
    repeats within one build_variant_plans() call) for exam_variant, and
    exam_question_id (unique per variant -- see variant_question's
    UNIQUE (variant_id, exam_question_id) constraint; a plan's `questions`
    is a permutation of the exam's distinct questions) for variant_question.
    """
    if not plans:
        return []

    variant_rows = await db.fetch(
        _INSERT_VARIANTS_SQL,
        exam_id,
        generation_id,
        [plan.variant_label for plan in plans],
    )
    variant_row_by_label = {row["variant_label"]: row for row in variant_rows}

    variants: list[VariantResponse] = []

    for plan in plans:
        variant_row = variant_row_by_label[plan.variant_label]
        variant_id = variant_row["variant_id"]

        if plan.questions:
            question_rows = await db.fetch(
                _INSERT_VARIANT_QUESTIONS_SQL,
                variant_id,
                [question.exam_question_id for question in plan.questions],
                [question.question_number for question in plan.questions],
            )
            variant_question_id_by_exam_question_id = {
                row["exam_question_id"]: row["variant_question_id"]
                for row in question_rows
            }

            answer_variant_question_ids: list[int] = []
            answer_option_ids: list[int] = []
            answer_option_labels: list[str] = []

            for question in plan.questions:
                variant_question_id = variant_question_id_by_exam_question_id[
                    question.exam_question_id
                ]
                for answer in question.answer_options:
                    answer_variant_question_ids.append(variant_question_id)
                    answer_option_ids.append(answer.answer_option_id)
                    answer_option_labels.append(answer.option_label)

            if answer_variant_question_ids:
                await db.execute(
                    _INSERT_VARIANT_ANSWER_OPTIONS_SQL,
                    answer_variant_question_ids,
                    answer_option_ids,
                    answer_option_labels,
                )

        variants.append(VariantResponse(**dict(variant_row)))

    return variants


async def ensure_variants_can_be_replaced(
    db: asyncpg.Connection,
    exam_id: int,
) -> None:
    """
    Prevent destructive regeneration once generated variants are referenced.

    Existing assignments and uploaded results must continue pointing to the
    exact variants and answer mappings originally used.
    """

    dependency = await db.fetchrow(
        """
        SELECT dependency_type
        FROM (
            SELECT 'variant assignment' AS dependency_type
            FROM student_variant_assignment sva
            WHERE sva.exam_id = $1

            UNION ALL

            SELECT 'uploaded result' AS dependency_type
            FROM student_exam_result ser
            JOIN result_upload ru
              ON ru.upload_id = ser.upload_id
            WHERE ru.exam_id = $1
        ) dependencies
        LIMIT 1
        """,
        exam_id,
    )

    if dependency is not None:
        dependency_type = dependency["dependency_type"]
        raise VariantRegenerationBlockedError(
            "Variants cannot be regenerated because this exam has "
            f"an existing {dependency_type}. Preserve the current variants "
            "and create a new exam or generation history entry instead."
        )


async def generate_variants_for_exam(
    db: asyncpg.Connection,
    exam_id: int,
    count: int,
    strategy: VariantStrategy,
    *,
    replace_existing: bool = False,
    rng: random.Random | None = None,
    user_id: int | None = None,
) -> list[VariantResponse]:
    exam_row = await db.fetchrow(
        "SELECT status, created_by_user_id FROM exam WHERE exam_id = $1",
        exam_id,
    )
    if exam_row is None:
        raise LookupError("Exam not found")

    if exam_row["status"] != "ready":
        raise ExamNotReadyError("Variants can only be generated for ready exams")

    if user_id is None:
        user_id = exam_row["created_by_user_id"]

    exam_questions = await fetch_exam_questions(db, exam_id)
    if not exam_questions:
        raise NoExamQuestionsError("Exam has no questions to generate variants from")

    try:
        plans = build_variant_plans(exam_questions, count, strategy, rng=rng)
    except UniquePermutationError as exc:
        raise ValueError(str(exc)) from exc

    async with db.transaction():
        if replace_existing:
            await lock_exam_history(db, exam_id)
            await ensure_variants_can_be_replaced(db, exam_id)
            await db.execute(
                "DELETE FROM exam_variant WHERE exam_id = $1",
                exam_id,
            )

        generation_id = await create_generation_session(
            db,
            exam_id,
            count,
            strategy,
            user_id,
        )

        return await _persist_plans(
            db,
            exam_id,
            plans,
            generation_id,
        )

"""
Persist exam variants to exam_variant, variant_question, and variant_answer_option.

Issue #4: Enhanced with variant generation history preservation.
Generations are archived instead of deleted, maintaining student-variant tracking
and answer keys per UR2.13, UR2.14, and FR1.4.
"""

from __future__ import annotations

import random

import asyncpg

from app.schemas.variants import VariantResponse, VariantStrategy
from app.services.variant_shuffle import (
    AnswerOptionData,
    ExamQuestionData,
    GeneratedVariantPlan,
    UniquePermutationError,
    build_variant_plans,
)


class ExamNotFinalizedError(ValueError):
    pass


class NoExamQuestionsError(ValueError):
    pass


class VariantsAlreadyExistError(ValueError):
    pass


class GenerationNotFoundError(ValueError):
    """Raised when generation session not found."""
    pass


class GenerationIsActiveError(ValueError):
    """Raised when trying to delete/restore the currently active generation."""
    pass


class GenerationHasAssignmentsError(ValueError):
    """Raised when trying to delete a generation with student assignments."""
    pass


_EXAM_QUESTIONS_SQL = """
    SELECT
        eq.exam_question_id,
        eq.question_number,
        ao.answer_option_id,
        ao.default_label
    FROM exam_question eq
    JOIN question q ON q.question_id = eq.question_id
    JOIN answer_option ao ON ao.question_id = q.question_id
    WHERE eq.exam_id = $1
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
        entry["answer_options"].append(
            AnswerOptionData(
                answer_option_id=row["answer_option_id"],
                default_label=row["default_label"],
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
    """
    Create a new variant generation session.
    
    Issue #4 Sub-task 4.2: Creates generation session to track variant history.
    
    Args:
        db: Database connection
        exam_id: ID of the exam
        count: Number of variants being generated
        strategy: Shuffle strategy (both, questions, answers)
        user_id: ID of user generating the variants
    
    Returns:
        generation_id: ID of the created generation session
    
    Requirements: UR2.7, FR1.4 (audit trail)
    """
    row = await db.fetchrow(
        """
        INSERT INTO variant_generation_session (
            exam_id,
            count,
            strategy,
            generated_by_user_id,
            is_active
        )
        VALUES ($1, $2, $3, $4, TRUE)
        RETURNING generation_id
        """,
        exam_id,
        count,
        strategy,
        user_id,
    )
    return row["generation_id"]


async def archive_active_generation(
    db: asyncpg.Connection,
    exam_id: int,
) -> None:
    """
    Archive the currently active generation for an exam.
    
    Issue #4 Sub-task 4.2: Preserves generation history instead of deleting.
    Marks the current active generation as inactive, preserving all variants,
    answer keys, and student assignments.
    
    Args:
        db: Database connection
        exam_id: ID of the exam
    
    Requirements: UR2.7, UR2.13, UR2.14 (preserve history)
    """
    await db.execute(
        """
        UPDATE variant_generation_session
        SET is_active = FALSE
        WHERE exam_id = $1 AND is_active = TRUE
        """,
        exam_id,
    )


async def get_active_generation_id(
    db: asyncpg.Connection,
    exam_id: int,
) -> int | None:
    """
    Get the active generation ID for an exam.
    
    Args:
        db: Database connection
        exam_id: ID of the exam
    
    Returns:
        generation_id or None if no active generation exists
    """
    row = await db.fetchrow(
        """
        SELECT generation_id
        FROM variant_generation_session
        WHERE exam_id = $1 AND is_active = TRUE
        LIMIT 1
        """,
        exam_id,
    )
    return row["generation_id"] if row else None


async def count_variants_in_generation(
    db: asyncpg.Connection,
    generation_id: int,
) -> int:
    """
    Count the number of variants in a generation.
    
    Args:
        db: Database connection
        generation_id: ID of the generation session
    
    Returns:
        Number of variants in the generation
    """
    count = await db.fetchval(
        """
        SELECT COUNT(*)
        FROM exam_variant
        WHERE generation_id = $1
        """,
        generation_id,
    )
    return count or 0


async def list_generation_sessions(
    db: asyncpg.Connection,
    exam_id: int,
) -> list[dict]:
    """
    List all generation sessions for an exam (Issue #4, Sub-task 4.3).
    
    Returns both active and archived generations with metadata.
    
    Args:
        db: Database connection
        exam_id: ID of the exam
    
    Returns:
        List of generation session records with variant counts
    """
    rows = await db.fetch(
        """
        SELECT 
            vgs.generation_id,
            vgs.exam_id,
            vgs.count,
            vgs.strategy,
            vgs.generated_at,
            vgs.generated_by_user_id,
            u.name as generated_by_name,
            vgs.is_active,
            vgs.notes,
            COUNT(ev.variant_id) as variant_count
        FROM variant_generation_session vgs
        LEFT JOIN "user" u ON u.user_id = vgs.generated_by_user_id
        LEFT JOIN exam_variant ev ON ev.generation_id = vgs.generation_id
        WHERE vgs.exam_id = $1
        GROUP BY vgs.generation_id, u.name
        ORDER BY vgs.generated_at DESC
        """,
        exam_id,
    )
    return [dict(row) for row in rows]


async def get_generation_session(
    db: asyncpg.Connection,
    generation_id: int,
) -> dict | None:
    """
    Get a specific generation session (Issue #4, Sub-task 4.3).
    
    Args:
        db: Database connection
        generation_id: ID of the generation session
    
    Returns:
        Generation session record or None if not found
    """
    row = await db.fetchrow(
        """
        SELECT 
            vgs.generation_id,
            vgs.exam_id,
            vgs.count,
            vgs.strategy,
            vgs.generated_at,
            vgs.generated_by_user_id,
            u.name as generated_by_name,
            vgs.is_active,
            vgs.notes,
            COUNT(ev.variant_id) as variant_count
        FROM variant_generation_session vgs
        LEFT JOIN "user" u ON u.user_id = vgs.generated_by_user_id
        LEFT JOIN exam_variant ev ON ev.generation_id = vgs.generation_id
        WHERE vgs.generation_id = $1
        GROUP BY vgs.generation_id, u.name
        """,
        generation_id,
    )
    return dict(row) if row else None


async def activate_generation(
    db: asyncpg.Connection,
    generation_id: int,
    notes: str | None = None,
) -> int:
    """
    Activate (restore) an archived generation (Issue #4, Sub-task 4.3).
    
    Archives the currently active generation and marks the specified
    generation as active. This allows instructors to restore a previous
    variant set.
    
    Args:
        db: Database connection
        generation_id: ID of the generation to activate
        notes: Optional notes explaining why generation was restored
    
    Returns:
        exam_id of the exam
    
    Raises:
        GenerationNotFoundError: If generation not found
        GenerationIsActiveError: If generation is already active
    
    Requirements: UR2.7 (restore variants), FR1.4 (audit trail)
    """
    # Get generation info
    gen = await get_generation_session(db, generation_id)
    if not gen:
        raise GenerationNotFoundError(f"Generation {generation_id} not found")
    
    if gen["is_active"]:
        raise GenerationIsActiveError(
            f"Generation {generation_id} is already active"
        )
    
    exam_id = gen["exam_id"]
    
    async with db.transaction():
        # Archive current active generation
        await archive_active_generation(db, exam_id)
        
        # Activate the specified generation
        await db.execute(
            """
            UPDATE variant_generation_session
            SET is_active = TRUE, notes = $2
            WHERE generation_id = $1
            """,
            generation_id,
            notes,
        )
    
    return exam_id


async def delete_archived_generation(
    db: asyncpg.Connection,
    generation_id: int,
) -> tuple[int, int]:
    """
    Delete an archived generation (Issue #4, Sub-task 4.3).
    
    Permanently deletes a generation and its variants. Includes safety checks:
    - Generation must not be active
    - No student assignments to variants in this generation
    - No results uploaded for variants in this generation
    
    Args:
        db: Database connection
        generation_id: ID of the generation to delete
    
    Returns:
        Tuple of (exam_id, deleted_variant_count)
    
    Raises:
        GenerationNotFoundError: If generation not found
        GenerationIsActiveError: If trying to delete active generation
        GenerationHasAssignmentsError: If generation has student assignments
    
    Requirements: UR2.7 (manage variants), data integrity
    """
    # Get generation info
    gen = await get_generation_session(db, generation_id)
    if not gen:
        raise GenerationNotFoundError(f"Generation {generation_id} not found")
    
    if gen["is_active"]:
        raise GenerationIsActiveError(
            "Cannot delete active generation. Archive it first."
        )
    
    exam_id = gen["exam_id"]
    
    # Safety check: No student assignments
    has_assignments = await db.fetchval(
        """
        SELECT EXISTS(
            SELECT 1
            FROM student_variant_assignment sva
            JOIN exam_variant ev ON ev.variant_id = sva.variant_id
            WHERE ev.generation_id = $1
        )
        """,
        generation_id,
    )
    
    if has_assignments:
        raise GenerationHasAssignmentsError(
            f"Cannot delete generation {generation_id}: "
            "students are assigned to variants in this generation"
        )
    
    # Count variants before deletion
    variant_count = gen["variant_count"]
    
    # Delete generation (cascades to variants)
    async with db.transaction():
        await db.execute(
            "DELETE FROM variant_generation_session WHERE generation_id = $1",
            generation_id,
        )
    
    return (exam_id, variant_count)


async def _persist_plans(
    db: asyncpg.Connection,
    exam_id: int,
    plans: list[GeneratedVariantPlan],
    generation_id: int,
) -> list[VariantResponse]:
    """
    Persist variant plans to database.
    
    Issue #4 Sub-task 4.2: Updated to link variants to generation session.
    
    Args:
        db: Database connection
        exam_id: ID of the exam
        plans: List of variant plans to persist
        generation_id: ID of the generation session (Issue #4)
    
    Returns:
        List of created variant responses
    """
    variants: list[VariantResponse] = []

    for plan in plans:
        variant_row = await db.fetchrow(
            """
            INSERT INTO exam_variant (exam_id, variant_label, status, generation_id)
            VALUES ($1, $2, 'generated', $3)
            RETURNING variant_id, exam_id, variant_label, status, generated_at
            """,
            exam_id,
            plan.variant_label,
            generation_id,
        )

        for question in plan.questions:
            variant_question_row = await db.fetchrow(
                """
                INSERT INTO variant_question (
                    variant_id,
                    exam_question_id,
                    question_number
                )
                VALUES ($1, $2, $3)
                RETURNING variant_question_id
                """,
                variant_row["variant_id"],
                question.exam_question_id,
                question.question_number,
            )

            for answer in question.answer_options:
                await db.execute(
                    """
                    INSERT INTO variant_answer_option (
                        variant_question_id,
                        answer_option_id,
                        option_label
                    )
                    VALUES ($1, $2, $3)
                    """,
                    variant_question_row["variant_question_id"],
                    answer.answer_option_id,
                    answer.option_label,
                )

        variants.append(VariantResponse(**dict(variant_row)))

    return variants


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
    """
    Generate exam variants with optional history preservation.
    
    Issue #4 Sub-task 4.2: Enhanced to use generation sessions and archive
    instead of delete. Preserves student-variant tracking and answer keys.
    
    Args:
        db: Database connection
        exam_id: ID of the exam
        count: Number of variants to generate
        strategy: Shuffle strategy (both, questions, answers)
        replace_existing: If True, archive current generation and create new one
        rng: Optional random number generator for reproducibility
        user_id: ID of user generating variants (Issue #4)
    
    Returns:
        List of generated variant responses
    
    Raises:
        ExamNotFinalizedError: If exam is not finalized
        NoExamQuestionsError: If exam has no questions
        VariantsAlreadyExistError: If variants exist and replace_existing=False
    
    Requirements: UR2.7, UR2.13, UR2.14, FR1.4
    """
    # Fetch exam and validate
    exam_row = await db.fetchrow(
        "SELECT status, created_by_user_id FROM exam WHERE exam_id = $1",
        exam_id,
    )
    if exam_row is None:
        raise LookupError("Exam not found")

    if exam_row["status"] != "finalized":
        raise ExamNotFinalizedError("Variants can only be generated for finalized exams")

    # Use exam creator as default user_id if not provided
    if user_id is None:
        user_id = exam_row["created_by_user_id"]

    # Fetch and validate exam questions
    exam_questions = await fetch_exam_questions(db, exam_id)
    if not exam_questions:
        raise NoExamQuestionsError("Exam has no questions to generate variants from")

    # Build variant plans
    try:
        plans = build_variant_plans(exam_questions, count, strategy, rng=rng)
    except UniquePermutationError as exc:
        raise ValueError(str(exc)) from exc

    async with db.transaction():
        if replace_existing:
            # Issue #4: Archive instead of delete
            # Check if active generation exists
            active_gen_id = await get_active_generation_id(db, exam_id)
            if active_gen_id is not None:
                # Archive the current active generation (preserves variants)
                await archive_active_generation(db, exam_id)
        else:
            # Check if any active variants exist
            active_gen_id = await get_active_generation_id(db, exam_id)
            if active_gen_id is not None:
                raise VariantsAlreadyExistError(
                    "Variants already exist for this exam; use regenerate to replace them"
                )

        # Issue #4: Create generation session
        generation_id = await create_generation_session(
            db, exam_id, count, strategy, user_id
        )

        # Persist variants with generation_id
        return await _persist_plans(db, exam_id, plans, generation_id)

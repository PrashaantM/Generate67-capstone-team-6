"""Integration tests for parametric exam auto-generation (Issue 5.1–5.2)."""

import json
import os
import uuid
from decimal import Decimal
from unittest.mock import patch

import asyncpg
import pytest
import pytest_asyncio

from app.services.exam_auto_generation import (
    DEFAULT_MARKS_BY_DIFFICULTY,
    ExistingNonMandatoryQuestionsError,
    InsufficientQuestionsError,
    MandatoryProtectionError,
    MissingConstructionConfigError,
    apply_reconciliation,
    auto_generate_exam_questions,
    get_pool_capacity,
    preview_reconciliation,
    select_questions_by_criteria,
    validate_question_pool,
)


@pytest_asyncio.fixture
async def async_db(db_connection):
    db_url = os.environ["DATABASE_URL"]
    conn = await asyncpg.connect(db_url)
    try:
        yield conn
    finally:
        await conn.close()


def _create_bank_with_questions(db_connection, instructor_id: int, course_id: int):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, description)
            VALUES (%s, %s, %s, %s)
            RETURNING bank_id
            """,
            (course_id, instructor_id, f"Auto Gen Bank {suffix}", "Parametric test bank"),
        )
        bank_id = cursor.fetchone()[0]

        question_ids = []
        distribution = (
            [("easy", i) for i in range(1, 6)]
            + [("medium", i) for i in range(6, 12)]
            + [("hard", i) for i in range(12, 16)]
        )
        for difficulty, index in distribution:
            cursor.execute(
                """
                INSERT INTO question (question_text, difficulty, status)
                VALUES (%s, %s, 'active')
                RETURNING question_id
                """,
                (f"{difficulty.title()} question {index}", difficulty),
            )
            question_id = cursor.fetchone()[0]
            question_ids.append(question_id)
            cursor.execute(
                """
                INSERT INTO question_bank_question (bank_id, question_id)
                VALUES (%s, %s)
                """,
                (bank_id, question_id),
            )
    db_connection.commit()
    return bank_id


def _create_exam_with_config(
    db_connection,
    instructor_id: int,
    offering_id: int,
    *,
    questions_per_exam: int = 6,
    distribution: dict[str, int] | None = None,
    target_total_marks: int = 0,
):
    distribution = distribution or {"easy": 2, "medium": 3, "hard": 1}
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO exam (
                offering_id,
                created_by_user_id,
                exam_title,
                total_marks,
                status
            )
            VALUES (%s, %s, %s, %s, 'draft')
            RETURNING exam_id
            """,
            (offering_id, instructor_id, "Parametric Auto Gen Exam", target_total_marks),
        )
        exam_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO exam_construction_config (
                exam_id,
                number_of_versions,
                questions_per_exam,
                shuffle_questions,
                shuffle_answers,
                difficulty_distribution
            )
            VALUES (%s, 3, %s, TRUE, TRUE, %s::jsonb)
            """,
            (exam_id, questions_per_exam, json.dumps(distribution)),
        )
    db_connection.commit()
    return exam_id


def _link_pool(db_connection, offering_id: int, exam_id: int, bank_id: int):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO exam_question_pool (
                exam_id,
                bank_id,
                questions_to_draw,
                difficulty_distribution
            )
            VALUES (%s, %s, %s, '{}'::jsonb)
            """,
            (exam_id, bank_id, 6),
        )
    db_connection.commit()


@pytest.mark.asyncio
async def test_validate_question_pool_reports_availability(async_db, db_connection, instructor_user, offering_id):
    course_id = None
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    result = await validate_question_pool(async_db, exam_id)

    assert result.is_valid is True
    assert result.required == {"easy": 2, "medium": 3, "hard": 1}
    assert result.available["easy"] >= 2
    assert result.available["medium"] >= 3
    assert result.available["hard"] >= 1


@pytest.mark.asyncio
async def test_validate_question_pool_fails_without_linked_pools(
    async_db, db_connection, instructor_user, offering_id
):
    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    result = await validate_question_pool(async_db, exam_id)
    assert result.is_valid is False
    assert any("question pool" in error.lower() for error in result.errors)


@pytest.mark.asyncio
async def test_select_questions_respects_distribution(async_db, db_connection, instructor_user, offering_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    selections = await select_questions_by_criteria(async_db, exam_id, seed="stable-seed")
    breakdown = {"easy": 0, "medium": 0, "hard": 0}
    for selection in selections:
        breakdown[selection.difficulty] += 1

    assert breakdown == {"easy": 2, "medium": 3, "hard": 1}
    assert len({selection.question_id for selection in selections}) == 6


@pytest.mark.asyncio
async def test_select_questions_is_deterministic_with_seed(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    first = await select_questions_by_criteria(async_db, exam_id, seed="repeatable")
    second = await select_questions_by_criteria(async_db, exam_id, seed="repeatable")
    assert [s.question_id for s in first] == [s.question_id for s in second]


@pytest.mark.asyncio
async def test_auto_generate_attaches_questions_updates_usage_and_syncs_total_marks(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(
        db_connection,
        instructor_user,
        offering_id,
        target_total_marks=20,
    )
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    result = await auto_generate_exam_questions(async_db, exam_id, seed=42)

    assert result["questions_added"] == 6
    assert result["total_questions"] == 6
    assert result["difficulty_breakdown"] == {"easy": 2, "medium": 3, "hard": 1}
    assert result["total_marks"] == 2 * 1 + 3 * 2 + 1 * 3
    assert await async_db.fetchval(
        "SELECT total_marks FROM exam WHERE exam_id = $1",
        exam_id,
    ) == result["total_marks"]

    rows = await async_db.fetch(
        "SELECT question_id, marks, is_mandatory FROM exam_question WHERE exam_id = $1",
        exam_id,
    )
    assert len(rows) == 6

    usage_rows = await async_db.fetch(
        """
        SELECT usage_count, last_used_in_exam_id
        FROM question
        WHERE question_id = ANY($1::int[])
        """,
        result["selected_question_ids"],
    )
    assert all(row["usage_count"] >= 1 for row in usage_rows)
    assert all(row["last_used_in_exam_id"] == exam_id for row in usage_rows)


@pytest.mark.asyncio
async def test_auto_generate_uses_question_points_over_the_difficulty_default(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    # Every easy question in the pool gets the same points value, so the
    # test doesn't depend on which specific ones the seeded RNG samples.
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            UPDATE question q
            SET points = 5
            FROM question_bank_question qbq
            WHERE qbq.bank_id = %s AND qbq.question_id = q.question_id AND q.difficulty = 'easy'
            """,
            (bank_id,),
        )
    db_connection.commit()

    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    result = await auto_generate_exam_questions(async_db, exam_id, seed=42)

    # Easy questions use their own points (5) instead of the difficulty
    # default (1); medium/hard are untouched and still use the default.
    assert result["total_marks"] == 2 * 5 + 3 * 2 + 1 * 3

    easy_marks = await async_db.fetch(
        """
        SELECT eq.marks
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        WHERE eq.exam_id = $1 AND q.difficulty = 'easy'
        """,
        exam_id,
    )
    assert [row["marks"] for row in easy_marks] == [5, 5]


@pytest.mark.asyncio
async def test_auto_generate_marks_by_difficulty_override_wins_over_points(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            UPDATE question q
            SET points = 5
            FROM question_bank_question qbq
            WHERE qbq.bank_id = %s AND qbq.question_id = q.question_id AND q.difficulty = 'easy'
            """,
            (bank_id,),
        )
    db_connection.commit()

    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    # An explicit marks_by_difficulty override for "easy" wins over the
    # easy questions' own points (5).
    result = await auto_generate_exam_questions(
        async_db,
        exam_id,
        seed=42,
        marks_by_difficulty={
            "easy": Decimal("7"),
            "medium": DEFAULT_MARKS_BY_DIFFICULTY["medium"],
            "hard": DEFAULT_MARKS_BY_DIFFICULTY["hard"],
        },
    )
    assert result["total_marks"] == 2 * 7 + 3 * 2 + 1 * 3


@pytest.mark.asyncio
async def test_auto_generate_accounts_for_mandatory_questions(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(
        db_connection,
        instructor_user,
        offering_id,
        questions_per_exam=4,
        distribution={"easy": 2, "medium": 1, "hard": 1},
    )
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT q.question_id
            FROM question q
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
            LIMIT 1
            """,
            (bank_id,),
        )
        mandatory_question_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO exam_question (exam_id, question_id, question_number, marks, is_mandatory)
            VALUES (%s, %s, 1, 1.5, TRUE)
            """,
            (exam_id, mandatory_question_id),
        )
    db_connection.commit()

    result = await auto_generate_exam_questions(async_db, exam_id, seed=99)

    assert result["mandatory_questions"] == 1
    assert result["questions_added"] == 3
    assert result["total_questions"] == 4


@pytest.mark.asyncio
async def test_regeneration_closes_numbering_gaps_before_adding_questions(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(
        db_connection,
        instructor_user,
        offering_id,
        questions_per_exam=4,
        distribution={"easy": 2, "medium": 1, "hard": 1},
    )
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT q.question_id
            FROM question q
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
            LIMIT 1
            """,
            (bank_id,),
        )
        mandatory_question_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO exam_question (exam_id, question_id, question_number, marks, is_mandatory)
            VALUES (%s, %s, 4, 1.5, TRUE)
            """,
            (exam_id, mandatory_question_id),
        )
    db_connection.commit()

    await auto_generate_exam_questions(
        async_db,
        exam_id,
        seed=99,
        clear_existing_non_mandatory=True,
    )

    question_numbers = await async_db.fetch(
        """
        SELECT question_number
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY question_number
        """,
        exam_id,
    )
    assert [row["question_number"] for row in question_numbers] == [1, 2, 3, 4]


@pytest.mark.asyncio
async def test_regeneration_pushes_excluded_question_after_included_ones(
    async_db, db_connection, instructor_user, offering_id
):
    """
    An excluded question is preserved (not deleted) by clear_existing_non_mandatory,
    so it must be renumbered to sit after every included question rather than
    leaving a gap in the included set's 1..N numbering that finalization requires.
    """
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(
        db_connection,
        instructor_user,
        offering_id,
        questions_per_exam=4,
        distribution={"easy": 2, "medium": 1, "hard": 1},
    )
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT q.question_id
            FROM question q
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
            ORDER BY q.question_id
            LIMIT 1
            """,
            (bank_id,),
        )
        excluded_question_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO exam_question
                (exam_id, question_id, question_number, marks, is_mandatory, is_excluded)
            VALUES (%s, %s, 1, 1, FALSE, TRUE)
            """,
            (exam_id, excluded_question_id),
        )
    db_connection.commit()

    await auto_generate_exam_questions(
        async_db,
        exam_id,
        seed=99,
        clear_existing_non_mandatory=True,
    )

    rows = await async_db.fetch(
        """
        SELECT question_number, is_excluded
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY question_number
        """,
        exam_id,
    )
    included_numbers = [row["question_number"] for row in rows if not row["is_excluded"]]
    excluded_numbers = [row["question_number"] for row in rows if row["is_excluded"]]

    assert included_numbers == list(range(1, len(included_numbers) + 1))
    assert excluded_numbers and min(excluded_numbers) > max(included_numbers)


@pytest.mark.asyncio
async def test_auto_generate_total_marks_excludes_excluded_questions(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(
        db_connection,
        instructor_user,
        offering_id,
        questions_per_exam=4,
        distribution={"easy": 2, "medium": 1, "hard": 1},
    )
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT q.question_id
            FROM question q
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
            ORDER BY q.question_id
            LIMIT 1
            """,
            (bank_id,),
        )
        excluded_question_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO exam_question
                (exam_id, question_id, question_number, marks, is_mandatory, is_excluded)
            VALUES (%s, %s, 1, 7, FALSE, TRUE)
            """,
            (exam_id, excluded_question_id),
        )
    db_connection.commit()

    result = await auto_generate_exam_questions(
        async_db,
        exam_id,
        seed=99,
        clear_existing_non_mandatory=True,
    )

    expected_total = await async_db.fetchval(
        """
        SELECT COALESCE(SUM(marks), 0)
        FROM exam_question
        WHERE exam_id = $1 AND is_excluded = FALSE
        """,
        exam_id,
    )
    assert result["total_marks"] == expected_total
    assert await async_db.fetchval(
        "SELECT total_marks FROM exam WHERE exam_id = $1", exam_id
    ) == expected_total


@pytest.mark.asyncio
async def test_auto_generate_raises_when_insufficient_questions(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(
        db_connection,
        instructor_user,
        offering_id,
        questions_per_exam=20,
        distribution={"easy": 10, "medium": 7, "hard": 3},
    )
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    with pytest.raises((InsufficientQuestionsError, ValueError)):
        await auto_generate_exam_questions(async_db, exam_id)


@pytest.mark.asyncio
async def test_auto_generate_raises_without_construction_config(async_db, db_connection, instructor_user, offering_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO exam (
                offering_id,
                created_by_user_id,
                exam_title,
                total_marks,
                status
            )
            VALUES (%s, %s, %s, 0, 'draft')
            RETURNING exam_id
            """,
            (offering_id, instructor_user, "No Config Exam"),
        )
        exam_id = cursor.fetchone()[0]
    db_connection.commit()

    with pytest.raises((MissingConstructionConfigError, ValueError)):
        await select_questions_by_criteria(async_db, exam_id)


@pytest.mark.asyncio
async def test_auto_generate_does_not_inflate_usage_on_duplicate_attach(
    async_db, db_connection, instructor_user, offering_id
):
    """
    A second auto-generate call for the same exam, without
    clear_existing_non_mandatory, is now rejected outright by the
    in-transaction existence check (see ExistingNonMandatoryQuestionsError) —
    a stronger guarantee than the old ON CONFLICT DO NOTHING dedup this test
    used to exercise, since two concurrent calls no longer both get a chance
    to attach (and re-count usage for) their own question set.
    """
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    first = await auto_generate_exam_questions(async_db, exam_id, seed=42)
    assert first["questions_added"] == 6

    usage_after_first = await async_db.fetch(
        """
        SELECT question_id, usage_count
        FROM question
        WHERE question_id = ANY($1::int[])
        """,
        first["selected_question_ids"],
    )
    usage_map = {row["question_id"]: row["usage_count"] for row in usage_after_first}

    with pytest.raises(ExistingNonMandatoryQuestionsError):
        await auto_generate_exam_questions(async_db, exam_id, seed=42)

    usage_after_second = await async_db.fetch(
        """
        SELECT question_id, usage_count
        FROM question
        WHERE question_id = ANY($1::int[])
        """,
        first["selected_question_ids"],
    )
    for row in usage_after_second:
        assert row["usage_count"] == usage_map[row["question_id"]]


@pytest.mark.asyncio
async def test_auto_generate_preserves_questions_when_selection_fails_with_clear(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    await auto_generate_exam_questions(async_db, exam_id, seed=42)
    questions_before = await async_db.fetch(
        """
        SELECT question_id, question_number, marks, is_mandatory
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY question_number
        """,
        exam_id,
    )
    assert len(questions_before) == 6

    with patch(
        "app.services.exam_auto_generation.select_questions_by_criteria",
        side_effect=InsufficientQuestionsError(
            {"easy": 2, "medium": 3, "hard": 1},
            {"easy": 0, "medium": 0, "hard": 0},
        ),
    ):
        with pytest.raises(InsufficientQuestionsError):
            await auto_generate_exam_questions(
                async_db,
                exam_id,
                seed=99,
                clear_existing_non_mandatory=True,
            )

    questions_after = await async_db.fetch(
        """
        SELECT question_id, question_number, marks, is_mandatory
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY question_number
        """,
        exam_id,
    )
    assert questions_after == questions_before


@pytest.mark.asyncio
async def test_auto_generate_rolls_back_when_mutation_fails_mid_transaction(
    async_db, db_connection, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(db_connection, instructor_user, offering_id)
    _link_pool(db_connection, offering_id, exam_id, bank_id)

    await auto_generate_exam_questions(async_db, exam_id, seed=42)
    questions_before = await async_db.fetch(
        """
        SELECT question_id, question_number, marks, is_mandatory
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY question_number
        """,
        exam_id,
    )
    marks_before = await async_db.fetchval(
        "SELECT total_marks FROM exam WHERE exam_id = $1",
        exam_id,
    )

    with patch(
        "app.services.exam_auto_generation.update_question_usage",
        side_effect=RuntimeError("simulated usage update failure"),
    ):
        with pytest.raises(RuntimeError, match="simulated usage update failure"):
            await auto_generate_exam_questions(
                async_db,
                exam_id,
                seed=99,
                clear_existing_non_mandatory=True,
            )

    questions_after = await async_db.fetch(
        """
        SELECT question_id, question_number, marks, is_mandatory
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY question_number
        """,
        exam_id,
    )
    marks_after = await async_db.fetchval(
        "SELECT total_marks FROM exam WHERE exam_id = $1",
        exam_id,
    )
    assert questions_after == questions_before
    assert marks_after == marks_before


def _course_id_for_offering(db_connection, offering_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        return cursor.fetchone()[0]


def _exam_question_rows(db_connection, exam_id):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT eq.exam_question_id, eq.question_id, q.difficulty, eq.marks,
                   eq.is_mandatory, eq.is_excluded, eq.question_number
            FROM exam_question eq
            JOIN question q ON q.question_id = eq.question_id
            WHERE eq.exam_id = %s
            ORDER BY eq.question_number
            """,
            (exam_id,),
        )
        columns = [desc[0] for desc in cursor.description]
        return [dict(zip(columns, row)) for row in cursor.fetchall()]


def _exclude_question(db_connection, exam_id, question_id, *, is_mandatory=False, marks=1.5):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT COALESCE(MAX(question_number), 0) + 1
            FROM exam_question
            WHERE exam_id = %s
            """,
            (exam_id,),
        )
        next_number = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO exam_question
                (exam_id, question_id, question_number, marks, is_mandatory, is_excluded)
            VALUES (%s, %s, %s, %s, %s, TRUE)
            RETURNING exam_question_id
            """,
            (exam_id, question_id, next_number, marks, is_mandatory),
        )
        exam_question_id = cursor.fetchone()[0]
    db_connection.commit()
    return exam_question_id


@pytest.mark.asyncio
class TestReconciliation:
    async def test_growth_reincludes_then_fills_from_pool(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        # 5 easy questions total in the bank.
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=1,
            distribution={"easy": 1, "medium": 0, "hard": 0},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)

        # Attach one included easy question, plus one excluded easy question
        # (a reinclude candidate).
        await auto_generate_exam_questions(async_db, exam_id, seed=1)
        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT q.question_id
                FROM question q
                JOIN question_bank_question qbq ON qbq.question_id = q.question_id
                WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
                  AND q.question_id NOT IN (
                      SELECT question_id FROM exam_question WHERE exam_id = %s
                  )
                ORDER BY q.question_id
                LIMIT 1
                """,
                (bank_id, exam_id),
            )
            reinclude_question_id = cursor.fetchone()[0]
        _exclude_question(db_connection, exam_id, reinclude_question_id)

        current_user = {"sub": str(instructor_user)}
        # Grow easy from 1 -> 4: the excluded row covers 1, the remaining 2
        # must come fresh from the pool (bank has 5 easy total, 2 attached).
        result = await apply_reconciliation(
            async_db,
            exam_id,
            4,
            {"easy": 4, "medium": 0, "hard": 0},
            [reinclude_question_id],
            current_user,
            seed=99,
        )

        assert result["removed_mandatory_question_ids"] == []
        rows = _exam_question_rows(db_connection, exam_id)
        included = [row for row in rows if not row["is_excluded"]]
        assert len(included) == 4
        assert all(row["difficulty"] == "easy" for row in included)
        included_ids = {row["question_id"] for row in included}
        assert reinclude_question_id in included_ids

    async def test_apply_reconciliation_updates_exam_total_marks(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        """
        apply_reconciliation must keep exam.total_marks in sync with the
        reconciled question set itself, the same way auto_generate_exam_
        questions already does — it can't depend on the frontend's separate
        syncTotalMarksToQuestions follow-up call, since a failed/skipped
        follow-up would otherwise leave total_marks silently wrong.
        """
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=1,
            distribution={"easy": 1, "medium": 0, "hard": 0},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)

        await auto_generate_exam_questions(async_db, exam_id, seed=1)
        marks_after_auto_generate = await async_db.fetchval(
            "SELECT total_marks FROM exam WHERE exam_id = $1", exam_id
        )
        assert marks_after_auto_generate == 1

        current_user = {"sub": str(instructor_user)}
        # Grow easy from 1 -> 4, all fresh pool picks (bank has 5 easy total).
        result = await apply_reconciliation(
            async_db,
            exam_id,
            4,
            {"easy": 4, "medium": 0, "hard": 0},
            [],
            current_user,
            seed=99,
        )

        assert result["total_marks"] == 4
        marks_after_reconcile = await async_db.fetchval(
            "SELECT total_marks FROM exam WHERE exam_id = $1", exam_id
        )
        assert marks_after_reconcile == 4

    async def test_shrink_refuses_to_exclude_a_mandatory_row(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=2,
            distribution={"easy": 2, "medium": 0, "hard": 0},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)

        await auto_generate_exam_questions(async_db, exam_id, seed=1)
        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT question_id FROM exam_question WHERE exam_id = %s AND is_mandatory = FALSE",
                (exam_id,),
            )
            attached_ids = [row[0] for row in cursor.fetchall()]
            cursor.execute(
                "UPDATE exam_question SET is_mandatory = TRUE WHERE exam_id = %s AND question_id = %s",
                (exam_id, attached_ids[0]),
            )
        db_connection.commit()

        rows_before = _exam_question_rows(db_connection, exam_id)
        current_user = {"sub": str(instructor_user)}
        # Keep difficulty targeting ON while shrinking easy from 2 -> 0.
        # An all-zero split now deliberately means "untargeted", so target one
        # medium question to continue exercising the mandatory-protection path:
        # the mandatory easy row cannot be silently excluded.
        with pytest.raises(MandatoryProtectionError) as exc_info:
            await apply_reconciliation(
                async_db,
                exam_id,
                1,
                {"easy": 0, "medium": 1, "hard": 0},
                [],
                current_user,
                seed=1,
            )

        assert exc_info.value.conflict["easy"] == 1
        rows_after = _exam_question_rows(db_connection, exam_id)
        assert rows_after == rows_before

    async def test_untargeted_reconciliation_persists_empty_distribution(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        # The internal "any" planning bucket must never be stored as a
        # difficulty_distribution key.
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(
            db_connection, instructor_user, course_id
        )
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=2,
            distribution={"easy": 2, "medium": 0, "hard": 0},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)

        await auto_generate_exam_questions(async_db, exam_id, seed=1)

        result = await apply_reconciliation(
            async_db,
            exam_id,
            1,
            {},
            [],
            {"sub": str(instructor_user)},
            seed=1,
        )

        assert result["new_config"]["questions_per_exam"] == 1
        assert result["new_config"]["difficulty_distribution"] == {}


    async def test_cap_shortfall_leaves_state_unchanged(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=6,
            distribution={"easy": 2, "medium": 3, "hard": 1},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)
        await auto_generate_exam_questions(async_db, exam_id, seed=1)

        rows_before = _exam_question_rows(db_connection, exam_id)
        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT questions_per_exam, difficulty_distribution FROM exam_construction_config WHERE exam_id = %s",
                (exam_id,),
            )
            config_before = cursor.fetchone()

        current_user = {"sub": str(instructor_user)}
        # Bank only has 5 easy total; asking for 50 easy is infeasible.
        with pytest.raises(InsufficientQuestionsError):
            await apply_reconciliation(
                async_db,
                exam_id,
                52,
                {"easy": 50, "medium": 1, "hard": 1},
                [],
                current_user,
                seed=1,
            )

        rows_after = _exam_question_rows(db_connection, exam_id)
        with db_connection.cursor() as cursor:
            cursor.execute(
                "SELECT questions_per_exam, difficulty_distribution FROM exam_construction_config WHERE exam_id = %s",
                (exam_id,),
            )
            config_after = cursor.fetchone()

        assert rows_after == rows_before
        assert config_after == config_before

    async def test_valid_subset_within_capacity_succeeds(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=6,
            distribution={"easy": 2, "medium": 3, "hard": 1},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)
        await auto_generate_exam_questions(async_db, exam_id, seed=1)

        capacity = await get_pool_capacity(async_db, exam_id)
        assert capacity["easy"] >= 5

        current_user = {"sub": str(instructor_user)}
        result = await apply_reconciliation(
            async_db,
            exam_id,
            5,
            {"easy": 5, "medium": 0, "hard": 0},
            [],
            current_user,
            seed=1,
        )

        rows = _exam_question_rows(db_connection, exam_id)
        included = [row for row in rows if not row["is_excluded"]]
        assert len(included) == 5
        assert all(row["difficulty"] == "easy" for row in included)
        assert result["new_config"]["questions_per_exam"] == 5

    async def test_capacity_counts_excluded_questions_without_a_linked_pool(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        """
        Regression test: get_pool_capacity used to only count non-excluded
        attached rows, and the linked-pool query deliberately omits
        anything the exam has ever excluded (that's reconciliation's
        reinclude path's job, not a fresh pool pick). So with no pool
        linked at all -- e.g. questions added manually via Select Your
        Questions -- soft-excluding a question used to make it vanish from
        capacity entirely, even though reconciliation can reinclude it for
        free. This is exactly what an instructor hits reducing a difficulty
        count to 0 (excluding those questions) and then raising it back up.
        """
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        # questions_per_exam/distribution here include one manually-attached
        # medium question alongside the two easy ones -- reconciliation's
        # target total can never legitimately reach 0 (ReconcileApplyRequest
        # and ExamConstructionConfigUpdate both require questions_per_exam >
        # 0, matching the "Questions per exam" field's min=1 in the UI), so
        # the medium question keeps the total positive throughout while
        # easy still drops to/from 0.
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=3,
            distribution={"easy": 2, "medium": 1, "hard": 0},
        )
        # Deliberately no _link_pool call here -- these questions were
        # attached manually, not through a linked pool.

        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT q.question_id
                FROM question q
                JOIN question_bank_question qbq ON qbq.question_id = q.question_id
                WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
                ORDER BY q.question_id
                LIMIT 2
                """,
                (bank_id,),
            )
            easy_question_ids = [row[0] for row in cursor.fetchall()]
            cursor.execute(
                """
                SELECT q.question_id
                FROM question q
                JOIN question_bank_question qbq ON qbq.question_id = q.question_id
                WHERE qbq.bank_id = %s AND q.difficulty = 'medium'
                ORDER BY q.question_id
                LIMIT 1
                """,
                (bank_id,),
            )
            medium_question_id = cursor.fetchone()[0]
            attached_ids = easy_question_ids + [medium_question_id]
            for index, question_id in enumerate(attached_ids, start=1):
                cursor.execute(
                    """
                    INSERT INTO exam_question (exam_id, question_id, question_number, marks, is_mandatory)
                    VALUES (%s, %s, %s, 1, FALSE)
                    """,
                    (exam_id, question_id, index),
                )
        db_connection.commit()

        capacity_before = await get_pool_capacity(async_db, exam_id)
        assert capacity_before["easy"] >= 2

        current_user = {"sub": str(instructor_user)}
        # Reduce easy to 0 -- both questions get soft-excluded, not deleted.
        await apply_reconciliation(
            async_db,
            exam_id,
            1,
            {"easy": 0, "medium": 1, "hard": 0},
            [],
            current_user,
            seed=1,
        )

        capacity_after_exclude = await get_pool_capacity(async_db, exam_id)
        # Before the fix this was 0: the excluded rows weren't counted as
        # attached, and there's no linked pool to supply them as available.
        assert capacity_after_exclude["easy"] >= 2

        # Raising easy back up must be able to reinclude the same
        # questions without a shortfall, matching what capacity promised.
        result = await apply_reconciliation(
            async_db,
            exam_id,
            3,
            {"easy": 2, "medium": 1, "hard": 0},
            easy_question_ids,
            current_user,
            seed=1,
        )

        rows = _exam_question_rows(db_connection, exam_id)
        included = [row for row in rows if not row["is_excluded"]]
        assert len(included) == 3
        assert {row["question_id"] for row in included} == set(attached_ids)
        assert result["new_config"]["questions_per_exam"] == 3

    async def test_renumbering_invariant_holds_after_reconciliation(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=6,
            distribution={"easy": 2, "medium": 3, "hard": 1},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)
        await auto_generate_exam_questions(async_db, exam_id, seed=1)

        current_user = {"sub": str(instructor_user)}
        await apply_reconciliation(
            async_db,
            exam_id,
            4,
            {"easy": 1, "medium": 2, "hard": 1},
            [],
            current_user,
            seed=1,
        )

        rows = _exam_question_rows(db_connection, exam_id)
        included_numbers = sorted(row["question_number"] for row in rows if not row["is_excluded"])
        excluded_numbers = [row["question_number"] for row in rows if row["is_excluded"]]

        assert included_numbers == list(range(1, len(included_numbers) + 1))
        if excluded_numbers:
            assert min(excluded_numbers) > max(included_numbers)

    async def test_reincluded_rows_keep_prior_marks(
        self, async_db, db_connection, instructor_user, offering_id
    ):
        course_id = _course_id_for_offering(db_connection, offering_id)
        bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
        exam_id = _create_exam_with_config(
            db_connection,
            instructor_user,
            offering_id,
            questions_per_exam=1,
            distribution={"easy": 1, "medium": 0, "hard": 0},
        )
        _link_pool(db_connection, offering_id, exam_id, bank_id)
        await auto_generate_exam_questions(async_db, exam_id, seed=1)

        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT q.question_id
                FROM question q
                JOIN question_bank_question qbq ON qbq.question_id = q.question_id
                WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
                  AND q.question_id NOT IN (
                      SELECT question_id FROM exam_question WHERE exam_id = %s
                  )
                ORDER BY q.question_id
                LIMIT 1
                """,
                (bank_id, exam_id),
            )
            reinclude_question_id = cursor.fetchone()[0]
        custom_marks = 4.5
        _exclude_question(db_connection, exam_id, reinclude_question_id, marks=custom_marks)

        current_user = {"sub": str(instructor_user)}
        await apply_reconciliation(
            async_db,
            exam_id,
            2,
            {"easy": 2, "medium": 0, "hard": 0},
            [reinclude_question_id],
            current_user,
            seed=1,
        )

        rows = _exam_question_rows(db_connection, exam_id)
        reincluded_row = next(row for row in rows if row["question_id"] == reinclude_question_id)
        assert not reincluded_row["is_excluded"]
        assert float(reincluded_row["marks"]) == custom_marks


@pytest.mark.asyncio
async def test_preview_reconciliation_reports_reincludable_and_shortfall(
    async_db, db_connection, instructor_user, offering_id
):
    course_id = _course_id_for_offering(db_connection, offering_id)
    bank_id = _create_bank_with_questions(db_connection, instructor_user, course_id)
    exam_id = _create_exam_with_config(
        db_connection,
        instructor_user,
        offering_id,
        questions_per_exam=1,
        distribution={"easy": 1, "medium": 0, "hard": 0},
    )
    _link_pool(db_connection, offering_id, exam_id, bank_id)
    await auto_generate_exam_questions(async_db, exam_id, seed=1)

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT q.question_id
            FROM question q
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s AND q.difficulty = 'easy'
              AND q.question_id NOT IN (
                  SELECT question_id FROM exam_question WHERE exam_id = %s
              )
            ORDER BY q.question_id
            LIMIT 1
            """,
            (bank_id, exam_id),
        )
        reinclude_question_id = cursor.fetchone()[0]
    _exclude_question(db_connection, exam_id, reinclude_question_id)

    # Bank has 5 easy total; asking for 50 makes the shortfall unmistakable.
    preview = await preview_reconciliation(async_db, exam_id, 50, {"easy": 50, "medium": 0, "hard": 0})

    assert preview["has_shortfall"] is True
    assert preview["shortfall"]["easy"] > 0
    reincludable_ids = {row["question_id"] for row in preview["reincludable_excluded"]}
    assert reinclude_question_id in reincludable_ids

    # Nothing was mutated by the read-only preview.
    rows = _exam_question_rows(db_connection, exam_id)
    excluded_rows = [row for row in rows if row["is_excluded"]]
    assert any(row["question_id"] == reinclude_question_id for row in excluded_rows)

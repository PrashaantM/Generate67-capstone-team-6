"""Integration tests for parametric exam auto-generation (Issue 5.1–5.2)."""

import json
import os
import uuid
from unittest.mock import patch

import asyncpg
import pytest
import pytest_asyncio

from app.services.exam_auto_generation import (
    InsufficientQuestionsError,
    MissingConstructionConfigError,
    auto_generate_exam_questions,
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
            INSERT INTO offering_question_bank (offering_id, bank_id)
            VALUES (%s, %s)
            ON CONFLICT (offering_id, bank_id) DO NOTHING
            """,
            (offering_id, bank_id),
        )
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
async def test_validate_question_pool_fails_for_mandatory_without_difficulty(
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
            INSERT INTO question (question_text, difficulty, status)
            VALUES ('Mandatory but untagged', NULL, 'active')
            RETURNING question_id
            """
        )
        mandatory_question_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO question_bank_question (bank_id, question_id)
            VALUES (%s, %s)
            """,
            (bank_id, mandatory_question_id),
        )
        cursor.execute(
            """
            INSERT INTO exam_question (exam_id, question_id, question_number, marks, is_mandatory)
            VALUES (%s, %s, 1, 1.0, TRUE)
            """,
            (exam_id, mandatory_question_id),
        )
    db_connection.commit()

    result = await validate_question_pool(async_db, exam_id)
    assert result.is_valid is False
    assert any("Mandatory question" in error for error in result.errors)

    with pytest.raises(ValueError, match="Mandatory question"):
        await select_questions_by_criteria(async_db, exam_id)


@pytest.mark.asyncio
async def test_auto_generate_does_not_inflate_usage_on_duplicate_attach(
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

    second = await auto_generate_exam_questions(async_db, exam_id, seed=42)
    assert second["questions_added"] == 0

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

"""
Tests for variant generation history preservation (Issue #4, Sub-task 4.2).

Tests the new generation session functionality that archives instead of deletes.
"""

from datetime import datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.services.variant_generation import (
    archive_active_generation,
    count_variants_in_generation,
    create_generation_session,
    get_active_generation_id,
)


class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


def _mock_db():
    """Create mock database with transaction support."""
    db = AsyncMock()
    db.transaction = MagicMock(return_value=_FakeTransaction())
    return db


@pytest.mark.asyncio
async def test_create_generation_session_inserts_record():
    """Test that create_generation_session inserts a new generation session."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value={"generation_id": 1})

    generation_id = await create_generation_session(
        db, exam_id=10, count=3, strategy="both", user_id=2
    )

    assert generation_id == 1
    db.fetchrow.assert_called_once()
    call_args = db.fetchrow.call_args[0]
    assert "INSERT INTO variant_generation_session" in call_args[0]
    assert call_args[1] == 10  # exam_id
    assert call_args[2] == 3  # count
    assert call_args[3] == "both"  # strategy
    assert call_args[4] == 2  # user_id


@pytest.mark.asyncio
async def test_create_generation_session_sets_active_true():
    """Test that new generation sessions are marked as active."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value={"generation_id": 1})

    await create_generation_session(
        db, exam_id=10, count=3, strategy="both", user_id=2
    )

    call_args = db.fetchrow.call_args[0]
    sql = call_args[0]
    # Verify is_active is set to TRUE in the SQL
    assert "is_active" in sql.lower()
    assert "TRUE" in sql


@pytest.mark.asyncio
async def test_archive_active_generation_marks_inactive():
    """Test that archive_active_generation sets is_active to FALSE."""
    db = _mock_db()
    db.execute = AsyncMock()

    await archive_active_generation(db, exam_id=10)

    db.execute.assert_called_once()
    call_args = db.execute.call_args[0]
    sql = call_args[0]
    assert "UPDATE variant_generation_session" in sql
    assert "SET is_active = FALSE" in sql
    assert "WHERE exam_id = $1 AND is_active = TRUE" in sql
    assert call_args[1] == 10  # exam_id


@pytest.mark.asyncio
async def test_get_active_generation_id_returns_id_when_exists():
    """Test that get_active_generation_id returns the active generation."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value={"generation_id": 5})

    result = await get_active_generation_id(db, exam_id=10)

    assert result == 5
    db.fetchrow.assert_called_once()
    call_args = db.fetchrow.call_args[0]
    assert "SELECT generation_id" in call_args[0]
    assert "WHERE exam_id = $1 AND is_active = TRUE" in call_args[0]


@pytest.mark.asyncio
async def test_get_active_generation_id_returns_none_when_not_exists():
    """Test that get_active_generation_id returns None when no active generation."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value=None)

    result = await get_active_generation_id(db, exam_id=10)

    assert result is None


@pytest.mark.asyncio
async def test_count_variants_in_generation_returns_count():
    """Test that count_variants_in_generation returns correct count."""
    db = _mock_db()
    db.fetchval = AsyncMock(return_value=3)

    count = await count_variants_in_generation(db, generation_id=5)

    assert count == 3
    db.fetchval.assert_called_once()
    call_args = db.fetchval.call_args[0]
    assert "SELECT COUNT(*)" in call_args[0]
    assert "FROM exam_variant" in call_args[0]
    assert "WHERE generation_id = $1" in call_args[0]


@pytest.mark.asyncio
async def test_count_variants_in_generation_handles_null():
    """Test that count_variants_in_generation returns 0 when NULL."""
    db = _mock_db()
    db.fetchval = AsyncMock(return_value=None)

    count = await count_variants_in_generation(db, generation_id=5)

    assert count == 0


def _two_question_fetch_rows():
    return [
        {
            "exam_question_id": 1,
            "question_number": 1,
            "answer_option_id": 1,
            "default_label": "A",
            "is_correct": True,
        },
        {
            "exam_question_id": 1,
            "question_number": 1,
            "answer_option_id": 2,
            "default_label": "B",
            "is_correct": False,
        },
        {
            "exam_question_id": 2,
            "question_number": 2,
            "answer_option_id": 3,
            "default_label": "A",
            "is_correct": True,
        },
        {
            "exam_question_id": 2,
            "question_number": 2,
            "answer_option_id": 4,
            "default_label": "B",
            "is_correct": False,
        },
    ]


def _generation_fetchrow_side_effect():
    call_count = 0

    def side_effect(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        sql = args[0] if args else ""

        if call_count == 1 or "FROM exam WHERE exam_id" in sql:
            return {"status": "finalized", "created_by_user_id": 2}
        if "INSERT INTO variant_generation_session" in sql:
            return {"generation_id": 1}
        if "INSERT INTO variant_question" in sql:
            return {"variant_question_id": call_count}
        return {
            "variant_id": call_count,
            "exam_id": 10,
            "variant_label": str(max(call_count - 10, 1)),
            "status": "generated",
            "generated_at": datetime(2026, 7, 9, 23, 0, 0),
        }

    return side_effect


@pytest.mark.asyncio
async def test_generate_variants_creates_generation_session():
    """Test that generate_variants_for_exam creates a generation session."""
    from app.services.variant_generation import generate_variants_for_exam

    db = _mock_db()
    db.fetch = AsyncMock(return_value=_two_question_fetch_rows())
    db.fetchrow = AsyncMock(side_effect=_generation_fetchrow_side_effect())
    db.execute = AsyncMock()

    variants = await generate_variants_for_exam(
        db, exam_id=10, count=2, strategy="both", user_id=2
    )

    assert db.fetchrow.call_count >= 2
    assert len(variants) == 2


@pytest.mark.asyncio
async def test_regenerate_preserves_previous_generation():
    """Regenerate adds a new generation without deleting archived variants."""
    from app.services.variant_generation import generate_variants_for_exam

    db = _mock_db()
    db.fetch = AsyncMock(return_value=_two_question_fetch_rows())
    db.fetchrow = AsyncMock(side_effect=_generation_fetchrow_side_effect())
    db.execute = AsyncMock()

    variants = await generate_variants_for_exam(
        db, exam_id=10, count=2, strategy="both", replace_existing=True, user_id=2
    )

    execute_calls = [call[0][0] for call in db.execute.call_args_list]
    delete_call_found = any("DELETE FROM exam_variant" in call for call in execute_calls)
    assert not delete_call_found, "DELETE should not be called when preserving history"
    assert len(variants) == 2


@pytest.mark.asyncio
async def test_variants_linked_to_generation():
    """Test that persisted variants include generation_id."""
    from app.services.variant_generation import generate_variants_for_exam

    db = _mock_db()

    # Setup mocks
    db.fetch = AsyncMock(
        return_value=[
            {
                "exam_question_id": 1,
                "question_number": 1,
                "answer_option_id": 1,
                "default_label": "A",
                "is_correct": True,
            },
        ]
    )

    db.fetchrow = AsyncMock(side_effect=_generation_fetchrow_side_effect())
    db.execute = AsyncMock()

    await generate_variants_for_exam(
        db, exam_id=10, count=1, strategy="both", user_id=2
    )

    # Verify variant INSERT includes generation_id
    variant_insert_calls = [
        call[0][0]
        for call in db.fetchrow.call_args_list
        if "INSERT INTO exam_variant" in call[0][0]
    ]
    assert len(variant_insert_calls) > 0
    # Check if generation_id is in the INSERT
    assert any("generation_id" in call for call in variant_insert_calls)

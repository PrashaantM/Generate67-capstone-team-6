"""
Tests for variant generation history management (Issue #4, Sub-task 4.3).

Tests the new API endpoints and service functions for managing generation history.
"""

from datetime import datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.services.variant_generation import (
    GenerationHasAssignmentsError,
    GenerationIsActiveError,
    GenerationNotFoundError,
    activate_generation,
    delete_archived_generation,
    get_generation_session,
    list_generation_sessions,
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
async def test_list_generation_sessions_returns_all_generations():
    """Test that list_generation_sessions returns all generations for an exam."""
    db = _mock_db()
    db.fetch = AsyncMock(return_value=[
        {
            "generation_id": 1,
            "exam_id": 10,
            "count": 3,
            "strategy": "both",
            "generated_at": datetime(2026, 7, 9, 10, 0, 0),
            "generated_by_user_id": 2,
            "generated_by_name": "John Instructor",
            "is_active": False,
            "notes": None,
            "variant_count": 3,
        },
        {
            "generation_id": 2,
            "exam_id": 10,
            "count": 5,
            "strategy": "questions",
            "generated_at": datetime(2026, 7, 10, 12, 0, 0),
            "generated_by_user_id": 2,
            "generated_by_name": "John Instructor",
            "is_active": True,
            "notes": None,
            "variant_count": 5,
        },
    ])

    generations = await list_generation_sessions(db, exam_id=10)

    assert len(generations) == 2
    assert generations[0]["generation_id"] == 1
    assert generations[0]["is_active"] is False
    assert generations[1]["generation_id"] == 2
    assert generations[1]["is_active"] is True


@pytest.mark.asyncio
async def test_list_generation_sessions_orders_by_date_desc():
    """Test that generations are ordered by date descending (newest first)."""
    db = _mock_db()
    db.fetch = AsyncMock(return_value=[])

    await list_generation_sessions(db, exam_id=10)

    call_args = db.fetch.call_args[0]
    sql = call_args[0]
    assert "ORDER BY vgs.generated_at DESC" in sql


@pytest.mark.asyncio
async def test_get_generation_session_returns_details():
    """Test that get_generation_session returns generation details."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 1,
        "exam_id": 10,
        "count": 3,
        "strategy": "both",
        "generated_at": datetime(2026, 7, 9, 10, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": True,
        "notes": "Initial generation",
        "variant_count": 3,
    })

    gen = await get_generation_session(db, generation_id=1)

    assert gen is not None
    assert gen["generation_id"] == 1
    assert gen["exam_id"] == 10
    assert gen["count"] == 3
    assert gen["variant_count"] == 3


@pytest.mark.asyncio
async def test_get_generation_session_returns_none_when_not_found():
    """Test that get_generation_session returns None for non-existent generation."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value=None)

    gen = await get_generation_session(db, generation_id=999)

    assert gen is None


@pytest.mark.asyncio
async def test_activate_generation_archives_current_and_activates_target():
    """Test that activate_generation archives current and activates target."""
    db = _mock_db()
    
    # Mock get_generation_session
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 1,
        "exam_id": 10,
        "count": 3,
        "strategy": "both",
        "generated_at": datetime(2026, 7, 9, 10, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": False,  # Not currently active
        "notes": None,
        "variant_count": 3,
    })
    
    db.execute = AsyncMock()

    exam_id = await activate_generation(db, generation_id=1, notes="Restoring previous")

    assert exam_id == 10
    
    # Verify archive called (UPDATE is_active = FALSE)
    execute_calls = [call[0][0] for call in db.execute.call_args_list]
    archive_call_found = any(
        "UPDATE variant_generation_session" in call 
        and "SET is_active = FALSE" in call
        for call in execute_calls
    )
    assert archive_call_found

    # Verify activate called (UPDATE is_active = TRUE)
    activate_call_found = any(
        "UPDATE variant_generation_session" in call 
        and "SET is_active = TRUE" in call
        for call in execute_calls
    )
    assert activate_call_found


@pytest.mark.asyncio
async def test_activate_generation_raises_if_not_found():
    """Test that activate_generation raises if generation not found."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value=None)

    with pytest.raises(GenerationNotFoundError):
        await activate_generation(db, generation_id=999)


@pytest.mark.asyncio
async def test_activate_generation_raises_if_already_active():
    """Test that activate_generation raises if generation already active."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 2,
        "exam_id": 10,
        "count": 5,
        "strategy": "questions",
        "generated_at": datetime(2026, 7, 10, 12, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": True,  # Already active
        "notes": None,
        "variant_count": 5,
    })

    with pytest.raises(GenerationIsActiveError):
        await activate_generation(db, generation_id=2)


@pytest.mark.asyncio
async def test_delete_archived_generation_deletes_successfully():
    """Test that delete_archived_generation deletes generation and variants."""
    db = _mock_db()
    
    # Mock get_generation_session
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 1,
        "exam_id": 10,
        "count": 3,
        "strategy": "both",
        "generated_at": datetime(2026, 7, 9, 10, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": False,  # Not active - safe to delete
        "notes": None,
        "variant_count": 3,
    })
    
    # Mock has_assignments check (no assignments)
    db.fetchval = AsyncMock(return_value=False)
    
    db.execute = AsyncMock()

    exam_id, variant_count = await delete_archived_generation(db, generation_id=1)

    assert exam_id == 10
    assert variant_count == 3
    
    # Verify DELETE called
    execute_calls = [call[0][0] for call in db.execute.call_args_list]
    delete_call_found = any(
        "DELETE FROM variant_generation_session" in call
        for call in execute_calls
    )
    assert delete_call_found


@pytest.mark.asyncio
async def test_delete_archived_generation_raises_if_not_found():
    """Test that delete_archived_generation raises if generation not found."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value=None)

    with pytest.raises(GenerationNotFoundError):
        await delete_archived_generation(db, generation_id=999)


@pytest.mark.asyncio
async def test_delete_archived_generation_raises_if_active():
    """Test that delete_archived_generation raises if generation is active."""
    db = _mock_db()
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 2,
        "exam_id": 10,
        "count": 5,
        "strategy": "questions",
        "generated_at": datetime(2026, 7, 10, 12, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": True,  # Active - cannot delete
        "notes": None,
        "variant_count": 5,
    })

    with pytest.raises(GenerationIsActiveError):
        await delete_archived_generation(db, generation_id=2)


@pytest.mark.asyncio
async def test_delete_archived_generation_raises_if_has_assignments():
    """Test that delete_archived_generation raises if generation has student assignments."""
    db = _mock_db()
    
    # Mock get_generation_session
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 1,
        "exam_id": 10,
        "count": 3,
        "strategy": "both",
        "generated_at": datetime(2026, 7, 9, 10, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": False,
        "notes": None,
        "variant_count": 3,
    })
    
    # Mock has_assignments check (has assignments!)
    db.fetchval = AsyncMock(return_value=True)

    with pytest.raises(GenerationHasAssignmentsError):
        await delete_archived_generation(db, generation_id=1)


@pytest.mark.asyncio
async def test_delete_checks_for_student_assignments():
    """Test that delete checks for student assignments before deleting."""
    db = _mock_db()
    
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 1,
        "exam_id": 10,
        "count": 3,
        "strategy": "both",
        "generated_at": datetime(2026, 7, 9, 10, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": False,
        "notes": None,
        "variant_count": 3,
    })
    
    db.fetchval = AsyncMock(return_value=False)
    db.execute = AsyncMock()

    await delete_archived_generation(db, generation_id=1)

    # Verify safety check query was called
    fetchval_call = db.fetchval.call_args[0]
    safety_query = fetchval_call[0]
    assert "student_variant_assignment" in safety_query
    assert "EXISTS" in safety_query


@pytest.mark.asyncio
async def test_activate_generation_updates_notes():
    """Test that activate_generation can update notes field."""
    db = _mock_db()
    
    db.fetchrow = AsyncMock(return_value={
        "generation_id": 1,
        "exam_id": 10,
        "count": 3,
        "strategy": "both",
        "generated_at": datetime(2026, 7, 9, 10, 0, 0),
        "generated_by_user_id": 2,
        "generated_by_name": "John Instructor",
        "is_active": False,
        "notes": None,
        "variant_count": 3,
    })
    
    db.execute = AsyncMock()

    await activate_generation(
        db, 
        generation_id=1, 
        notes="Restoring after accidental regeneration"
    )

    # Verify notes parameter passed in UPDATE
    execute_calls = db.execute.call_args_list
    activate_call = [
        call for call in execute_calls 
        if "SET is_active = TRUE" in call[0][0]
    ]
    assert len(activate_call) > 0
    # Notes should be second parameter ($2)
    assert activate_call[0][0][2] == "Restoring after accidental regeneration"

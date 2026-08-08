import asyncio
import os
from contextlib import contextmanager
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.exams import router as exams_router
from app.services.variant_generation import (
    VariantRegenerationBlockedError,
    ensure_variants_can_be_replaced,
)


SECRET_KEY = os.environ["JWT_SECRET_KEY"]

app = FastAPI()
app.include_router(exams_router, prefix="/api/v1")

FINALIZED_EXAM = {
    "exam_id": 10,
    "offering_id": 2,
    "created_by_user_id": 2,
    "exam_title": "Midterm",
    "exam_date": "2026-10-15",
    "instructions": "Answer all.",
    "total_marks": 100.0,
    "status": "finalized",
    "created_at": datetime(2026, 6, 8, 12, 0, 0),
    "course_status": "active",
    "offering_status": "active",
}

HEADERS = {
    "Authorization": (
        "Bearer "
        + jwt.encode(
            {"sub": "2", "role": "instructor"},
            SECRET_KEY,
            algorithm="HS256",
        )
    )
}


class FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, traceback):
        return False


@contextmanager
def db_override(mock_db):
    async def override():
        yield mock_db

    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override

    try:
        yield
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous


@pytest.fixture
def client():
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def test_replacement_guard_allows_unreferenced_variants():
    db = AsyncMock()
    db.fetchrow.return_value = None

    asyncio.run(ensure_variants_can_be_replaced(db, 10))

    db.fetchrow.assert_awaited_once()


def test_replacement_guard_blocks_variant_assignments():
    db = AsyncMock()
    db.fetchrow.return_value = {
        "dependency_type": "variant assignment",
    }

    with pytest.raises(
        VariantRegenerationBlockedError,
        match="existing variant assignment",
    ):
        asyncio.run(ensure_variants_can_be_replaced(db, 10))


def test_replacement_guard_blocks_uploaded_results():
    db = AsyncMock()
    db.fetchrow.return_value = {
        "dependency_type": "uploaded result",
    }

    with pytest.raises(
        VariantRegenerationBlockedError,
        match="existing uploaded result",
    ):
        asyncio.run(ensure_variants_can_be_replaced(db, 10))


def test_regeneration_returns_409_when_history_is_referenced(client):
    # PATCH /{exam_id}/variants now only performs the cheap synchronous
    # checks (finalized status, ensure_variants_can_be_replaced) before
    # enqueueing a variant_generation_job row for the worker to process; the
    # exam-row FOR UPDATE lock (lock_exam_history) has moved into the worker's
    # generate_variants_for_exam call, which never runs here because the
    # dependency check below blocks the request with a 409 first.
    db = AsyncMock()
    db.transaction = MagicMock(return_value=FakeTransaction())

    async def fetchrow_side_effect(query, *args):
        if "FROM exam" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
            return FINALIZED_EXAM

        if query.strip() == "SELECT status FROM exam WHERE exam_id = $1":
            return {"status": "finalized"}

        if "SELECT dependency_type" in query:
            return {"dependency_type": "variant assignment"}

        return None

    db.fetchrow.side_effect = fetchrow_side_effect
    db.fetch.return_value = [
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
    ]

    with db_override(db):
        response = client.patch(
            "/api/v1/exams/10/variants",
            headers=HEADERS,
            json={"count": 1, "strategy": "answers"},
        )

    assert response.status_code == 409
    assert "cannot be regenerated" in response.json()["detail"]

    queries = [call.args[0] for call in db.fetchrow.await_args_list]
    assert any("SELECT dependency_type" in query for query in queries)
    assert not any("FOR UPDATE" in query for query in queries)

    # Blocked before enqueueing: no job row inserted, no worker-side delete.
    db.fetchval.assert_not_awaited()
    delete_calls = [
        call
        for call in db.execute.await_args_list
        if "DELETE FROM exam_variant" in call.args[0]
    ]
    assert delete_calls == []

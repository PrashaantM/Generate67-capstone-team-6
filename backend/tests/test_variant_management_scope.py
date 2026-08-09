"""
UR2.7 / Issue #291 — Variant management MVP scope tests.

Documents allowed variant management operations and confirms that manual
in place editing of generated variant content is not exposed in the API.
"""

import os
from contextlib import contextmanager
from datetime import datetime
from unittest.mock import AsyncMock

import pytest
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.exams import router as exams_router

load_dotenv()

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

scope_app = FastAPI()
scope_app.include_router(exams_router, prefix="/api/v1")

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
}

INSTRUCTOR_HEADERS = {
    "Authorization": f"Bearer {jwt.encode({'sub': '2', 'role': 'instructor'}, SECRET_KEY, algorithm='HS256')}"
}


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = scope_app.dependency_overrides.get(get_db)
    scope_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            scope_app.dependency_overrides[get_db] = prev
        else:
            scope_app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def client():
    with TestClient(scope_app, raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(AsyncMock()):
        yield


def _owner_side_effect(owner_id=2, variant_exists=True):
    async def side(query, *args):
        if "FROM exam" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
            return {**FINALIZED_EXAM, "created_by_user_id": owner_id}
        if "FROM exam_variant" in query and "variant_id = $1" in query:
            if not variant_exists:
                return None
            return {
                "variant_id": 1,
                "exam_id": 10,
                "variant_label": "1",
                "status": "generated",
                "generated_at": datetime(2026, 6, 25, 12, 0, 0),
            }
        return None

    return side


class TestVariantManagementScope:
    """Allowed management routes remain available; manual edit routes are not."""

    def test_list_variants_allowed(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect()
        mock_db.fetch.return_value = []

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200

    def test_regenerate_variants_route_exists(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants",
                headers=INSTRUCTOR_HEADERS,
                json={"count": 2, "strategy": "both"},
            )

        assert response.status_code == 404
        assert response.json()["detail"] == "Exam not found"
        mock_db.fetchrow.assert_awaited_once()
        mock_db.execute.assert_not_awaited()

    def test_patch_single_variant_not_allowed(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect()

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants/1",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_label": "Z"},
            )

        assert response.status_code == 405

    def test_put_single_variant_not_allowed(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect()

        with db_override(mock_db):
            response = client.put(
                "/api/v1/exams/10/variants/1",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_label": "Z"},
            )

        assert response.status_code == 405

    def test_variant_preview_omits_correct_answers(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect()
        detail_rows = [
            {
                "question_number": 1,
                "question_text": "Pick one",
                "question_type": "mc",
                "blank_keys": None,
                "option_label": "A",
                "option_text": "First",
            },
            {
                "question_number": 1,
                "question_text": "Pick one",
                "question_type": "mc",
                "blank_keys": None,
                "option_label": "B",
                "option_text": "Second",
            },
        ]
        version_rows = [
            {
                "variant_id": 1,
                "exam_id": 10,
                "variant_label": "1",
                "status": "generated",
                "generated_at": datetime(2026, 6, 25, 12, 0, 0),
                "generation_id": 1,
            }
        ]
        mock_db.fetch.side_effect = [detail_rows, version_rows]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        body = response.json()
        options = body["questions"][0]["answer_options"]
        assert all("is_correct" not in option for option in options)

"""
Tests for exam variant generation API scaffold (Feature 13 — Issue #171).

Endpoints under test:
    POST   /api/v1/exams/{exam_id}/generate-variants
    GET    /api/v1/exams/{exam_id}/variants
    PATCH  /api/v1/exams/{exam_id}/variants
"""

import os
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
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

variants_app = FastAPI()
variants_app.include_router(exams_router, prefix="/api/v1")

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


def make_instructor_token(user_id: int = 2) -> str:
    return jwt.encode({"sub": str(user_id), "role": "instructor"}, SECRET_KEY, algorithm="HS256")


def make_admin_token(user_id: int = 1) -> str:
    return jwt.encode({"sub": str(user_id), "role": "admin"}, SECRET_KEY, algorithm="HS256")


INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(2)}"}
OTHER_INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(99)}"}
ADMIN_HEADERS = {"Authorization": f"Bearer {make_admin_token()}"}

VALID_PAYLOAD = {"count": 3, "strategy": "both"}


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = variants_app.dependency_overrides.get(get_db)
    variants_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            variants_app.dependency_overrides[get_db] = prev
        else:
            variants_app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def client():
    with TestClient(variants_app, raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(AsyncMock()):
        yield


def _owner_side_effect(owner_id=2):
    async def side(query, *args):
        if "FROM exam" in query and "created_by_user_id" in query:
            return {**FINALIZED_EXAM, "created_by_user_id": owner_id}
        if "FROM exam_variant" in query:
            return []
        return None

    return side


class TestGenerateVariantsValidation:
    def test_rejects_count_below_one(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 0, "strategy": "both"},
        )
        assert response.status_code == 422

    def test_rejects_count_above_twenty_six(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 27, "strategy": "both"},
        )
        assert response.status_code == 422

    def test_rejects_invalid_strategy(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 2, "strategy": "random"},
        )
        assert response.status_code == 422

    def test_rejects_missing_fields(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 2},
        )
        assert response.status_code == 422


class TestGenerateVariantsScaffold:
    def test_returns_stub_variants_for_valid_request(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 201
        body = response.json()
        assert body["exam_id"] == 10
        assert body["count"] == 3
        assert body["strategy"] == "both"
        assert body["stub"] is True
        assert len(body["variants"]) == 3
        assert [v["variant_label"] for v in body["variants"]] == ["A", "B", "C"]
        assert all(v["status"] == "generated" for v in body["variants"])

    def test_accepts_all_valid_strategies(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        for strategy in ("questions", "answers", "both"):
            with db_override(mock_db):
                response = client.post(
                    "/api/v1/exams/10/generate-variants",
                    headers=INSTRUCTOR_HEADERS,
                    json={"count": 1, "strategy": strategy},
                )
            assert response.status_code == 201
            assert response.json()["strategy"] == strategy

    def test_other_instructor_gets_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=OTHER_INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 404

    def test_missing_exam_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 404

    def test_unauthenticated_returns_403(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            json=VALID_PAYLOAD,
        )
        assert response.status_code == 403

    def test_admin_cannot_generate_variants(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=ADMIN_HEADERS,
            json=VALID_PAYLOAD,
        )
        assert response.status_code == 403


class TestListVariantsScaffold:
    def test_returns_variant_list_from_database(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.fetch.return_value = [
            {
                "variant_id": 1,
                "exam_id": 10,
                "variant_label": "A",
                "status": "generated",
                "generated_at": datetime(2026, 6, 25, 12, 0, 0),
            }
        ]

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert len(body) == 1
        assert body[0]["variant_label"] == "A"

    def test_returns_empty_list_when_no_variants(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.fetch.return_value = []

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        assert response.json() == []


class TestRegenerateVariantsScaffold:
    def test_rejects_invalid_count(self, client):
        response = client.patch(
            "/api/v1/exams/10/variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 0, "strategy": "both"},
        )
        assert response.status_code == 422

    def test_returns_stub_variants_for_valid_request(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants",
                headers=INSTRUCTOR_HEADERS,
                json={"count": 2, "strategy": "answers"},
            )

        assert response.status_code == 200
        body = response.json()
        assert body["count"] == 2
        assert body["strategy"] == "answers"
        assert body["stub"] is True
        assert [v["variant_label"] for v in body["variants"]] == ["A", "B"]


class TestWorkerStub:
    def test_generate_exam_variants_for_exam_defined_in_worker_tasks(self):
        repo_root = Path(__file__).resolve().parents[2]
        tasks_file = repo_root / "worker" / "app" / "tasks.py"
        if not tasks_file.is_file():
            pytest.skip("worker source is not mounted in the backend test container")
        source = tasks_file.read_text(encoding="utf-8")
        assert "async def generate_exam_variants_for_exam" in source

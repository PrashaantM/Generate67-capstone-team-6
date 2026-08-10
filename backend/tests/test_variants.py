"""
Tests for exam variant generation API (Feature 13 — Issues #171, #166).

Endpoints under test:
    POST   /api/v1/exams/{exam_id}/generate-variants
    GET    /api/v1/exams/{exam_id}/variants
    PATCH  /api/v1/exams/{exam_id}/variants
"""

import os
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock


class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


def _mock_transaction(db):
    db.transaction = MagicMock(return_value=_FakeTransaction())
    return db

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

READY_EXAM = {
    "exam_id": 10,
    "offering_id": 2,
    "created_by_user_id": 2,
    "exam_title": "Midterm",
    "exam_date": "2026-10-15",
    "instructions": "Answer all.",
    "total_marks": 100.0,
    "status": "ready",
    "previous_status": None,
    "created_at": datetime(2026, 6, 8, 12, 0, 0),
    "course_status": "active",
    "offering_status": "active",
}


def make_instructor_token(user_id: int = 2) -> str:
    return jwt.encode({"sub": str(user_id), "role": "instructor"}, SECRET_KEY, algorithm="HS256")


def make_admin_token(user_id: int = 1) -> str:
    return jwt.encode({"sub": str(user_id), "role": "admin"}, SECRET_KEY, algorithm="HS256")


def make_ta_token(user_id: int = 44) -> str:
    return jwt.encode({"sub": str(user_id), "role": "ta"}, SECRET_KEY, algorithm="HS256")


INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(2)}"}
OTHER_INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(99)}"}
ADMIN_HEADERS = {"Authorization": f"Bearer {make_admin_token()}"}
TA_HEADERS = {"Authorization": f"Bearer {make_ta_token()}"}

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
        if "FROM exam" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
            if len(args) > 1 and int(args[1]) != int(owner_id):
                return None
            return {**READY_EXAM, "created_by_user_id": owner_id, "course_id": 1}
        if "FROM exam_variant" in query:
            return []
        return None

    return side


def _list_variants_fetch_side_effect(variant_rows=None):
    variant_rows = variant_rows or []

    async def side(query, *args):
        if "GROUP BY generation_id" in query:
            if not variant_rows:
                return []
            return [
                {
                    "generation_id": row.get("generation_id", 1),
                    "min_at": row["generated_at"],
                }
                for row in variant_rows
            ]
        if "FROM exam_variant ev" in query:
            return [
                {
                    **row,
                    "generation_id": row.get("generation_id", 1),
                }
                for row in variant_rows
            ]
        return []

    return side


def _variant_rows_for_version_map():
    return [
        {
            "variant_id": 1,
            "exam_id": 10,
            "variant_label": "1",
            "status": "generated",
            "generated_at": datetime(2026, 6, 25, 12, 0, 0),
            "generation_id": 1,
        }
    ]


class TestGenerateVariantsValidation:
    def test_rejects_count_below_one(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 0, "strategy": "both"},
        )
        assert response.status_code == 422

    def test_rejects_count_above_max(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 101, "strategy": "both"},
        )
        assert response.status_code == 422

    def test_rejects_invalid_strategy(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={"count": 2, "strategy": "random"},
        )
        assert response.status_code == 422

    def test_rejects_missing_count(self, client):
        response = client.post(
            "/api/v1/exams/10/generate-variants",
            headers=INSTRUCTOR_HEADERS,
            json={},
        )
        assert response.status_code == 422

    def test_accepts_count_without_strategy(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.fetchval.return_value = 501

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json={"count": 2},
            )

        assert response.status_code == 202
        insert_args = mock_db.fetchval.await_args.args[1:]
        assert insert_args[3] == "both"  # strategy defaults to "both"


class TestGenerateVariantsAuth:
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


class TestGenerateVariantsQueuing:
    """
    generate-variants no longer does the work inline — it validates cheaply
    (ownership, active course, finalized status) and inserts a 'queued' row
    into variant_generation_job for the worker to pick up, returning 202.
    """

    def test_queues_job_and_returns_202(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.fetchval.return_value = 501

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 202
        assert response.json() == {"job_id": 501, "status": "queued"}

        insert_query = mock_db.fetchval.await_args.args[0]
        insert_args = mock_db.fetchval.await_args.args[1:]
        assert "INSERT INTO variant_generation_job" in insert_query
        assert insert_args[0] == 10  # exam_id
        assert insert_args[1] == 2  # requested_by_user_id
        assert insert_args[2] == 3  # count
        assert insert_args[3] == "both"  # strategy
        assert insert_args[4] is False  # replace_existing

    def test_reuses_an_already_active_job_instead_of_queuing_a_duplicate(self, client):
        """
        Regression test for the blocking review finding that a frontend
        retry (its poll for the previous request timed out client-side
        while the job was still running server-side -- see
        ExamVariantPanel.jsx's JOB_POLL_TIMEOUT_MS) could queue a second
        job for the same exam and race the first to persist variants.
        """
        mock_db = _mock_transaction(AsyncMock())

        async def fetchrow_side_effect(query, *args):
            if "job_id, status" in query and "variant_generation_job" in query:
                return {"job_id": 42, "status": "processing", "replace_existing": False}
            return await _owner_side_effect(2)(query, *args)

        mock_db.fetchrow.side_effect = fetchrow_side_effect

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 202
        assert response.json() == {"job_id": 42, "status": "processing"}
        mock_db.fetchval.assert_not_awaited()

    def test_active_regenerate_job_is_incompatible_and_returns_409(self, client):
        """
        A queued/processing job with a *different* replace_existing isn't a
        safe dedup target: reusing it would tell the caller their generate
        request is queued when the running job is actually a wipe-and-replace
        (see worker/worker_app/tasks.py:generate_exam_variants). It must be
        reported as a conflict, not silently handed back.
        """
        mock_db = _mock_transaction(AsyncMock())

        async def fetchrow_side_effect(query, *args):
            if "job_id, status" in query and "variant_generation_job" in query:
                return {"job_id": 42, "status": "processing", "replace_existing": True}
            return await _owner_side_effect(2)(query, *args)

        mock_db.fetchrow.side_effect = fetchrow_side_effect

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 409
        assert "42" in response.json()["detail"]
        mock_db.fetchval.assert_not_awaited()

    def test_rejects_non_ready_exam_without_queuing(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = {
            **READY_EXAM,
            "status": "draft",
            "created_by_user_id": 2,
            "course_id": 1,
        }

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 400
        assert "ready" in response.json()["detail"].lower()
        mock_db.fetchval.assert_not_awaited()

    def test_rejects_archived_course_without_queuing(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = {
            **READY_EXAM,
            "created_by_user_id": 2,
            "course_id": 1,
            "course_status": "archived",
        }

        with db_override(mock_db):
            response = client.post(
                "/api/v1/exams/10/generate-variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 409
        mock_db.fetchval.assert_not_awaited()


class TestRegenerateVariantsQueuing:
    """Same queuing behavior as generate, plus the cheap pre-check that
    regeneration isn't blocked by existing history."""

    def _side_effect(self, owner_id=2, blocked=False):
        async def side(query, *args):
            if "FROM exam" in query and (
                "created_by_user_id" in query or "user_can_access_course" in query
            ):
                if len(args) > 1 and int(args[1]) != int(owner_id):
                    return None
                return {**READY_EXAM, "created_by_user_id": owner_id, "course_id": 1}
            if "dependency_type" in query:
                return {"dependency_type": "variant assignment"} if blocked else None
            return None

        return side

    def test_queues_job_and_returns_202(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = self._side_effect()
        mock_db.fetchval.return_value = 777

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 202
        assert response.json() == {"job_id": 777, "status": "queued"}

        insert_args = mock_db.fetchval.await_args.args[1:]
        assert insert_args[4] is True  # replace_existing

    def test_reuses_an_already_active_job_instead_of_queuing_a_duplicate(self, client):
        mock_db = _mock_transaction(AsyncMock())

        async def fetchrow_side_effect(query, *args):
            if "job_id, status" in query and "variant_generation_job" in query:
                return {"job_id": 43, "status": "queued", "replace_existing": True}
            return await self._side_effect()(query, *args)

        mock_db.fetchrow.side_effect = fetchrow_side_effect

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 202
        assert response.json() == {"job_id": 43, "status": "queued"}
        mock_db.fetchval.assert_not_awaited()

    def test_active_generate_job_is_incompatible_and_returns_409(self, client):
        """Mirror of the generate-side test: an in-flight generate job
        (replace_existing=False) must not be handed back as the result of a
        regenerate (replace_existing=True) request."""
        mock_db = _mock_transaction(AsyncMock())

        async def fetchrow_side_effect(query, *args):
            if "job_id, status" in query and "variant_generation_job" in query:
                return {"job_id": 43, "status": "queued", "replace_existing": False}
            return await self._side_effect()(query, *args)

        mock_db.fetchrow.side_effect = fetchrow_side_effect

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 409
        assert "43" in response.json()["detail"]
        mock_db.fetchval.assert_not_awaited()

    def test_blocked_regeneration_returns_409_without_queuing(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._side_effect(blocked=True)

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 409
        mock_db.fetchval.assert_not_awaited()

    def test_rejects_non_ready_exam_without_queuing(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = {
            **READY_EXAM,
            "status": "analytics_available",
            "created_by_user_id": 2,
            "course_id": 1,
        }

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/exams/10/variants",
                headers=INSTRUCTOR_HEADERS,
                json=VALID_PAYLOAD,
            )

        assert response.status_code == 400
        mock_db.fetchval.assert_not_awaited()


class TestVariantGenerationJobStatus:
    """GET /{exam_id}/generate-variants/jobs/{job_id} — polled by the
    frontend until the worker finishes the queued job."""

    def _owner_row(self, owner_id=2):
        return {**READY_EXAM, "created_by_user_id": owner_id, "course_id": 1}

    def test_queued_job_status(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = [
            self._owner_row(),
            {
                "job_id": 5,
                "exam_id": 10,
                "status": "queued",
                "result": None,
                "error_message": None,
            },
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/generate-variants/jobs/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        body = response.json()
        assert body == {
            "job_id": 5,
            "exam_id": 10,
            "status": "queued",
            "result": None,
            "error_message": None,
        }

    def test_processing_job_status(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = [
            self._owner_row(),
            {
                "job_id": 5,
                "exam_id": 10,
                "status": "processing",
                "result": None,
                "error_message": None,
            },
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/generate-variants/jobs/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        assert response.json()["status"] == "processing"

    def test_completed_job_returns_result_matching_old_synchronous_shape(self, client):
        import json as _json

        result_payload = {
            "exam_id": 10,
            "count": 1,
            "strategy": "both",
            "variants": [
                {
                    "variant_id": 1,
                    "exam_id": 10,
                    "variant_label": "1",
                    "status": "generated",
                    "generated_at": "2026-06-25T12:00:00",
                }
            ],
        }
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = [
            self._owner_row(),
            {
                "job_id": 5,
                "exam_id": 10,
                "status": "completed",
                "result": _json.dumps(result_payload),
                "error_message": None,
            },
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/generate-variants/jobs/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "completed"
        assert body["result"]["exam_id"] == 10
        assert body["result"]["variants"][0]["variant_label"] == "1"

    def test_failed_job_surfaces_error_message(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = [
            self._owner_row(),
            {
                "job_id": 5,
                "exam_id": 10,
                "status": "failed",
                "result": None,
                "error_message": "Exam has no questions to generate variants from",
            },
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/generate-variants/jobs/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "failed"
        assert body["result"] is None
        assert "no questions" in body["error_message"].lower()

    def test_missing_job_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = [self._owner_row(), None]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/generate-variants/jobs/999",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_other_instructor_gets_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/generate-variants/jobs/5",
                headers=OTHER_INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404


class TestListVariants:
    def test_ta_with_exam_access_can_list_variants(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = {**READY_EXAM, "course_id": 1}
        mock_db.fetch.side_effect = _list_variants_fetch_side_effect([])

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=TA_HEADERS)

        assert response.status_code == 200
        access_query = mock_db.fetchrow.await_args.args[0]
        assert "user_can_access_offering(e.offering_id, $2, 'exams')" in access_query

    def test_ta_without_exam_access_cannot_discover_variants(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=TA_HEADERS)

        assert response.status_code == 404
        assert response.json()["detail"] == "Exam not found"

    def test_returns_variant_list_from_database(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        variant_rows = [
            {
                "variant_id": 1,
                "exam_id": 10,
                "variant_label": "1",
                "status": "generated",
                "generated_at": datetime(2026, 6, 25, 12, 0, 0),
                "generation_id": 1,
                "strategy": "both",
                "generation_count": 3,
            }
        ]
        mock_db.fetch.side_effect = _list_variants_fetch_side_effect(variant_rows)

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert len(body) == 1
        assert body[0]["variant_label"] == "1"
        assert body[0]["version_number"] == 1
        assert body[0]["generation_id"] == 1
        assert body[0]["strategy"] == "both"
        assert body[0]["generation_count"] == 3

    def test_returns_null_generation_metadata_for_legacy_variants(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        variant_rows = [
            {
                "variant_id": 2,
                "exam_id": 10,
                "variant_label": "2",
                "status": "generated",
                "generated_at": datetime(2026, 6, 25, 12, 0, 0),
                "generation_id": None,
                "strategy": None,
                "generation_count": None,
            }
        ]
        mock_db.fetch.side_effect = _list_variants_fetch_side_effect(variant_rows)

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert body[0]["generation_id"] is None
        assert body[0]["strategy"] is None
        assert body[0]["generation_count"] is None

    def test_returns_empty_list_when_no_variants(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.fetch.side_effect = _list_variants_fetch_side_effect([])

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        assert response.json() == []



class TestVariantDetail:
    def _detail_side_effect(self, owner_id=2, variant_exists=True):
        async def side(query, *args):
            if "FROM exam" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
                if len(args) > 1 and int(args[1]) != int(owner_id):
                    return None
                return {**READY_EXAM, "created_by_user_id": owner_id, "course_id": 1}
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

    def test_returns_ordered_questions_for_owned_variant(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._detail_side_effect(2)
        detail_rows = [
            {"question_number": 1, "question_text": "What is a loop?",
             "question_type": "mc", "blank_keys": None,
             "option_label": "A", "option_text": "A control structure"},
            {"question_number": 1, "question_text": "What is a loop?",
             "question_type": "mc", "blank_keys": None,
             "option_label": "B", "option_text": "A variable"},
            {"question_number": 2, "question_text": "What is a list?",
             "question_type": "mc", "blank_keys": None,
             "option_label": "A", "option_text": "An ordered collection"},
        ]
        mock_db.fetch.side_effect = [detail_rows, _variant_rows_for_version_map()]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 200
        body = response.json()
        assert body["variant_label"] == "1"
        assert body["version_number"] == 1
        assert body["exam_title"] == "Midterm"
        assert len(body["questions"]) == 2
        assert body["questions"][0]["question_number"] == 1
        assert len(body["questions"][0]["answer_options"]) == 2
        assert body["questions"][0]["answer_options"][0]["option_label"] == "A"

    def test_ta_with_exam_access_can_open_variant_detail(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = [
            {**READY_EXAM, "course_id": 1},
            {
                "variant_id": 1,
                "exam_id": 10,
                "variant_label": "1",
                "status": "generated",
                "generated_at": datetime(2026, 6, 25, 12, 0, 0),
            },
        ]
        mock_db.fetch.side_effect = [[], _variant_rows_for_version_map()]

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variants/1", headers=TA_HEADERS)

        assert response.status_code == 200
        assert response.json()["variant_id"] == 1

    def test_missing_variant_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._detail_side_effect(2, variant_exists=False)

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/999", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 404

    def test_other_instructor_gets_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._detail_side_effect(2)

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1", headers=OTHER_INSTRUCTOR_HEADERS
            )

        assert response.status_code == 404


class TestWorkerEntryPoint:
    def test_generate_exam_variants_for_exam_defined_in_worker_tasks(self):
        repo_root = Path(__file__).resolve().parents[2]
        tasks_file = repo_root / "worker" / "worker_app" / "tasks.py"
        if not tasks_file.is_file():
            pytest.skip("worker source is not mounted in the backend test container")
        source = tasks_file.read_text(encoding="utf-8")
        assert "async def generate_exam_variants_for_exam" in source
        assert "generate_variants_for_exam" in source


class TestVariantAnswerKey:
    def _answer_key_side_effect(self, owner_id=2, variant_exists=True):
        async def side(query, *args):
            if "FROM exam" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
                if len(args) > 1 and int(args[1]) != int(owner_id):
                    return None
                return {**READY_EXAM, "created_by_user_id": owner_id, "course_id": 1}
            if "FROM exam_variant" in query and "variant_id" in query:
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

    def test_returns_valid_answer_key_for_owned_variant(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = self._answer_key_side_effect()
        answer_key_rows = [
            {
                "variant_question_id": 100,
                "exam_question_id": 55,
                "question_number": 1,
                "question_text": "What is 1 + 1?",
                "question_type": "mc",
                "accepted_answers": None,
                "answer_option_id": 701,
                "option_label": "A",
                "option_text": "1",
                "is_correct": False,
            },
            {
                "variant_question_id": 100,
                "exam_question_id": 55,
                "question_number": 1,
                "question_text": "What is 1 + 1?",
                "question_type": "mc",
                "accepted_answers": None,
                "answer_option_id": 702,
                "option_label": "B",
                "option_text": "2",
                "is_correct": True,
            },
        ]
        mock_db.fetch.side_effect = [answer_key_rows, _variant_rows_for_version_map()]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1/answer-key",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        body = response.json()
        assert body["variant_label"] == "1"
        assert body["version_number"] == 1
        assert body["exam_title"] == "Midterm"
        assert body["is_valid"] is True
        assert body["issue_count"] == 0
        assert body["questions"][0]["correct_labels"] == ["B"]
        assert body["questions"][0]["correct_options"][0]["option_text"] == "2"
        assert body["questions"][0]["exam_question_id"] == 55
        assert body["questions"][0]["answer_options"][1]["answer_option_id"] == 702

    def test_ta_with_exam_access_cannot_open_variant_answer_key(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = [
            {**READY_EXAM, "course_id": 1},
            {
                "variant_id": 1,
                "exam_id": 10,
                "variant_label": "1",
                "status": "generated",
                "generated_at": datetime(2026, 6, 25, 12, 0, 0),
            },
        ]
        mock_db.fetch.side_effect = [
            [
                {
                    "variant_question_id": 100,
                    "exam_question_id": 55,
                    "question_number": 1,
                    "question_text": "What is 1 + 1?",
                    "question_type": "mc",
                    "accepted_answers": None,
                    "answer_option_id": 702,
                    "option_label": "B",
                    "option_text": "2",
                    "is_correct": True,
                }
            ],
            _variant_rows_for_version_map(),
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1/answer-key",
                headers=TA_HEADERS,
            )

        assert response.status_code == 403
        assert response.json()["detail"] == "Invalid role"
        mock_db.fetchrow.assert_not_awaited()
        mock_db.fetch.assert_not_awaited()

    def test_reports_missing_correct_answer_mapping(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = self._answer_key_side_effect()
        answer_key_rows = [
            {
                "variant_question_id": 100,
                "question_number": 1,
                "question_text": "What is 1 + 1?",
                "question_type": "mc",
                "accepted_answers": None,
                "option_label": "A",
                "option_text": "1",
                "is_correct": False,
            },
            {
                "variant_question_id": 100,
                "question_number": 1,
                "question_text": "What is 1 + 1?",
                "question_type": "mc",
                "accepted_answers": None,
                "option_label": "B",
                "option_text": "2",
                "is_correct": False,
            },
        ]
        mock_db.fetch.side_effect = [answer_key_rows, _variant_rows_for_version_map()]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1/answer-key",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        body = response.json()
        assert body["is_valid"] is False
        assert body["issue_count"] == 1
        assert body["questions"][0]["is_valid"] is False
        assert body["issues"][0]["question_number"] == 1
        assert "No correct answer" in body["issues"][0]["issue"]

    def test_reports_missing_answer_options_mapping(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = self._answer_key_side_effect()
        answer_key_rows = [
            {
                "variant_question_id": 100,
                "question_number": 1,
                "question_text": "What is 1 + 1?",
                "question_type": "mc",
                "accepted_answers": None,
                "option_label": None,
                "option_text": None,
                "is_correct": None,
            },
        ]
        mock_db.fetch.side_effect = [answer_key_rows, _variant_rows_for_version_map()]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1/answer-key",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        body = response.json()
        assert body["is_valid"] is False
        assert body["issue_count"] == 2
        assert any("No answer options" in issue["issue"] for issue in body["issues"])
        assert any("No correct answer" in issue["issue"] for issue in body["issues"])

    def test_answer_key_missing_variant_returns_404(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = self._answer_key_side_effect(variant_exists=False)

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/999/answer-key",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_answer_key_other_instructor_gets_404(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = self._answer_key_side_effect(owner_id=2)

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1/answer-key",
                headers=OTHER_INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404


def _exam_row_side_effect(owner_id=2):
    async def side(query, *args):
        if len(args) > 1 and int(args[1]) != int(owner_id):
            return None
        return {**READY_EXAM, "created_by_user_id": owner_id, "course_id": 1}

    return side


class TestOriginalExamDetail:
    def test_returns_ordered_questions_for_owned_exam(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [
            {"exam_question_id": 55, "question_number": 1, "question_text": "What is a loop?",
             "question_type": "mc", "blank_keys": None,
             "answer_option_id": 701, "option_label": "A", "option_text": "A control structure"},
            {"exam_question_id": 55, "question_number": 1, "question_text": "What is a loop?",
             "question_type": "mc", "blank_keys": None,
             "answer_option_id": 702, "option_label": "B", "option_text": "A variable"},
            {"exam_question_id": 56, "question_number": 2, "question_text": "What is a list?",
             "question_type": "mc", "blank_keys": None,
             "answer_option_id": 703, "option_label": "A", "option_text": "An ordered collection"},
        ]

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/original", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert body["exam_id"] == 10
        assert body["exam_title"] == "Midterm"
        assert "variant_id" not in body
        assert len(body["questions"]) == 2
        assert body["questions"][0]["question_number"] == 1
        assert len(body["questions"][0]["answer_options"]) == 2
        assert body["questions"][0]["answer_options"][0]["option_label"] == "A"

    def test_ta_with_exam_access_can_open_original_detail(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = {**READY_EXAM, "course_id": 1}
        mock_db.fetch.return_value = []

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/original", headers=TA_HEADERS)

        assert response.status_code == 200
        assert response.json()["exam_id"] == 10

    def test_missing_exam_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/original", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 404

    def test_other_instructor_gets_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/original", headers=OTHER_INSTRUCTOR_HEADERS)

        assert response.status_code == 404


class TestOriginalExamAnswerKey:
    def test_returns_valid_answer_key_for_owned_exam(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [
            {"exam_question_id": 55, "question_number": 1, "question_text": "What is 1 + 1?",
             "question_type": "mc", "accepted_answers": None,
             "answer_option_id": 701, "option_label": "A", "option_text": "1", "is_correct": False},
            {"exam_question_id": 55, "question_number": 1, "question_text": "What is 1 + 1?",
             "question_type": "mc", "accepted_answers": None,
             "answer_option_id": 702, "option_label": "B", "option_text": "2", "is_correct": True},
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 200
        body = response.json()
        assert body["exam_id"] == 10
        assert body["exam_title"] == "Midterm"
        assert "variant_id" not in body
        assert body["is_valid"] is True
        assert body["issue_count"] == 0
        assert body["questions"][0]["correct_labels"] == ["B"]
        assert body["questions"][0]["correct_options"][0]["option_text"] == "2"
        assert body["questions"][0]["exam_question_id"] == 55

    def test_ta_with_exam_access_cannot_open_original_answer_key(self, client):
        mock_db = AsyncMock()

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=TA_HEADERS
            )

        assert response.status_code == 403
        assert response.json()["detail"] == "Invalid role"
        mock_db.fetchrow.assert_not_awaited()
        mock_db.fetch.assert_not_awaited()

    def test_reports_missing_correct_answer_mapping(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [
            {"exam_question_id": 55, "question_number": 1, "question_text": "What is 1 + 1?",
             "question_type": "mc", "accepted_answers": None,
             "answer_option_id": 701, "option_label": "A", "option_text": "1", "is_correct": False},
            {"exam_question_id": 55, "question_number": 1, "question_text": "What is 1 + 1?",
             "question_type": "mc", "accepted_answers": None,
             "answer_option_id": 702, "option_label": "B", "option_text": "2", "is_correct": False},
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 200
        body = response.json()
        assert body["is_valid"] is False
        assert body["issue_count"] == 1
        assert body["questions"][0]["is_valid"] is False
        assert "No correct answer" in body["issues"][0]["issue"]

    def test_missing_exam_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 404

    def test_other_instructor_gets_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=OTHER_INSTRUCTOR_HEADERS
            )

        assert response.status_code == 404


class TestManuallyGradedAnswerKey:
    """Answer key for short answer / fill in the blank questions.

    They map no lettered option and no correct answer, so the two "nothing is
    mapped" checks would flag every one of them as needing review. The key for
    these is the set of accepted answers instead.
    """

    def _short_answer_row(self, accepted_answers):
        return {
            "exam_question_id": 55,
            "question_number": 1,
            "question_text": "Name the process plants use to make sugar.",
            "question_type": "short_answer",
            "accepted_answers": accepted_answers,
            "answer_option_id": None,
            "option_label": None,
            "option_text": None,
            "is_correct": None,
        }

    def test_reports_no_issues_and_exposes_accepted_answers(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [
            self._short_answer_row(
                '[{"blank_key": null, "option_text": "photosynthesis"},'
                ' {"blank_key": null, "option_text": "Photosynthesis"}]'
            )
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 200
        body = response.json()
        assert body["is_valid"] is True
        assert body["issue_count"] == 0
        question = body["questions"][0]
        assert question["graded_manually"] is True
        assert question["correct_labels"] == []
        assert question["accepted_answers"] == [
            {"blank_key": None, "answers": ["photosynthesis", "Photosynthesis"]}
        ]

    def test_flags_a_manual_question_with_no_accepted_answer(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [self._short_answer_row(None)]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 200
        body = response.json()
        assert body["is_valid"] is False
        assert body["issue_count"] == 1
        assert "No accepted answer" in body["issues"][0]["issue"]

    def test_groups_fill_in_the_blank_answers_by_blank(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [
            {
                "exam_question_id": 56,
                "question_number": 1,
                "question_text": "Water freezes at (a) and boils at (b).",
                "question_type": "cloze",
                "accepted_answers": (
                    '[{"blank_key": "a", "option_text": "0C"},'
                    ' {"blank_key": "a", "option_text": "zero"},'
                    ' {"blank_key": "b", "option_text": "100C"}]'
                ),
                "answer_option_id": None,
                "option_label": None,
                "option_text": None,
                "is_correct": None,
            }
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/original/answer-key", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 200
        assert response.json()["questions"][0]["accepted_answers"] == [
            {"blank_key": "a", "answers": ["0C", "zero"]},
            {"blank_key": "b", "answers": ["100C"]},
        ]

class TestManuallyGradedPreview:
    """A hand-graded question has to survive into the previewed paper.

    Its only answer_option rows are hidden accepted answers, so the preview
    queries used to inner-join it away entirely -- the question simply was not
    on the paper the instructor was shown, while the exported PDF (fixed
    separately) did include it.
    """

    def _manual_row(self, question_type="short_answer", blank_keys=None):
        return {
            "exam_question_id": 60,
            "question_number": 1,
            "question_text": "Explain photosynthesis.",
            "question_type": question_type,
            "blank_keys": blank_keys,
            "answer_option_id": None,
            "option_label": None,
            "option_text": None,
        }

    def test_original_preview_keeps_a_short_answer_question(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [self._manual_row()]

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/original", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200, response.text
        questions = response.json()["questions"]
        assert len(questions) == 1
        assert questions[0]["question_text"] == "Explain photosynthesis."
        assert questions[0]["question_type"] == "short_answer"
        assert questions[0]["answer_options"] == []
        assert questions[0]["blank_keys"] == []

    def test_original_preview_reports_the_blanks_to_label(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _exam_row_side_effect(2)
        mock_db.fetch.return_value = [
            self._manual_row(question_type="cloze", blank_keys=["a", "b"])
        ]

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/original", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200, response.text
        # The preview draws one write-in line per blank, the same way the
        # exported paper does, so both label them identically.
        assert response.json()["questions"][0]["blank_keys"] == ["a", "b"]

    def test_variant_preview_keeps_a_hand_graded_question(self, client):
        mock_db = _mock_transaction(AsyncMock())
        mock_db.fetchrow.side_effect = self._variant_side_effect()
        mock_db.fetch.side_effect = [
            [self._manual_row(question_type="cloze", blank_keys=["a"])],
            _variant_rows_for_version_map(),
        ]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exams/10/variants/1", headers=INSTRUCTOR_HEADERS
            )

        assert response.status_code == 200, response.text
        questions = response.json()["questions"]
        assert len(questions) == 1
        assert questions[0]["answer_options"] == []
        assert questions[0]["blank_keys"] == ["a"]

    def _variant_side_effect(self):
        async def side(query, *args):
            if "FROM exam" in query and (
                "created_by_user_id" in query or "user_can_access_course" in query
            ):
                return {**READY_EXAM, "created_by_user_id": 2, "course_id": 1}
            if "FROM exam_variant" in query and "variant_id" in query:
                return {
                    "variant_id": 1,
                    "exam_id": 10,
                    "variant_label": "1",
                    "status": "generated",
                    "generated_at": datetime(2026, 6, 25, 12, 0, 0),
                }
            return None

        return side

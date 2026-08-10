"""
Tests for student variant assignment API (Feature 5 / Feature 13 — Issue #278).

Endpoints under test:
    GET    /api/v1/exams/{exam_id}/variant-assignments
    PUT    /api/v1/exams/{exam_id}/variant-assignments/{student_id}
    DELETE /api/v1/exams/{exam_id}/variant-assignments/{student_id}
"""

import os
from contextlib import asynccontextmanager, contextmanager
from unittest.mock import AsyncMock, MagicMock

import pytest
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.variant_assignments import router as variant_assignments_router

load_dotenv()

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

_app = FastAPI()
_app.include_router(variant_assignments_router, prefix="/api/v1")

OWNED_EXAM = {
    "exam_id": 10,
    "offering_id": 2,
    "created_by_user_id": 2,
    "status": "ready",
    "offering_status": "active",
    "course_status": "active",
}

ASSIGNMENT_ROW = {
    "assignment_id": 1,
    "exam_id": 10,
    "student_id": 5,
    "anonymous_id": "STU-666666666666666666666666",
    "student_number": "12345678",
    "first_name": "Ada",
    "last_name": "Lovelace",
    "variant_id": 3,
    "variant_label": "1",
    "assigned_at": "2026-06-18T12:00:00",
}

VARIANT_ROW = {
    "variant_id": 3,
    "variant_label": "1",
    "generated_at": "2026-06-18T11:00:00",
    "generation_id": 1,
}


def make_instructor_token(user_id: int = 2) -> str:
    return jwt.encode({"sub": str(user_id), "role": "instructor"}, SECRET_KEY, algorithm="HS256")


INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(2)}"}
OTHER_INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(99)}"}


@asynccontextmanager
async def fake_transaction():
    yield


def make_mock_db():
    db = AsyncMock()
    db.transaction = MagicMock(side_effect=fake_transaction)

    async def fetch_side(query, *args):
        # list assignments + enrich call both use db.fetch
        if "FROM exam_variant" in query:
            return [VARIANT_ROW]
        if "FROM student_variant_assignment" in query:
            return [ASSIGNMENT_ROW]
        return []

    db.fetch.side_effect = fetch_side
    return db


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = _app.dependency_overrides.get(get_db)
    _app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            _app.dependency_overrides[get_db] = prev
        else:
            _app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def client():
    with TestClient(_app, raise_server_exceptions=False) as c:
        yield c


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(make_mock_db()):
        yield


def _owner_side_effect(owner_id=2, has_result=False):
    async def side(query, *args):
        if "FROM student_exam_result" in query:
            return (
                {"student_exam_result_id": 77}
                if has_result
                else None
            )

        if "FROM exam_variant" in query:
            return {"variant_id": args[0] if args else 3}

        if "FROM exam e" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
            requested_user_id = args[1]

            if requested_user_id != owner_id:
                return None

            return {**OWNED_EXAM, "created_by_user_id": owner_id}

        if "FROM offering_roster" in query:
            return {"offering_roster_id": 1}

        if "INSERT INTO student_variant_assignment" in query:
            return {"assignment_id": 1}

        if "FROM student_variant_assignment" in query:
            return ASSIGNMENT_ROW

        return None

    return side


class TestListVariantAssignments:
    def test_instructor_lists_assignments(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variant-assignments", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert len(body) == 1
        assert body[0]["variant_label"] == "1"
        assert body[0]["student_number"] == "12345678"
        assert body[0]["version_number"] == 1

    def test_other_instructor_returns_404(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.get("/api/v1/exams/10/variant-assignments", headers=OTHER_INSTRUCTOR_HEADERS)

        assert response.status_code == 404

    def test_exam_not_found(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.get("/api/v1/exams/999/variant-assignments", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 404


class TestUpsertVariantAssignment:
    def test_assigns_variant_to_roster_student(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.put(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_id": 3},
            )

        assert response.status_code == 200
        body = response.json()
        assert body["student_id"] == 5
        assert body["variant_id"] == 3

        queries = [call.args[0] for call in mock_db.fetchrow.await_args_list]
        lock_index = next(
            index for index, query in enumerate(queries) if "FOR UPDATE" in query
        )
        insert_index = next(
            index
            for index, query in enumerate(queries)
            if "INSERT INTO student_variant_assignment" in query
        )
        assert lock_index < insert_index

    def test_rejects_student_not_on_roster(self, client):
        async def side(query, *args):
            if "FROM exam_variant" in query:
                return {"variant_id": 3}
            if "FROM exam" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
                return OWNED_EXAM
            if "FROM offering_roster" in query:
                return None
            return None

        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = side

        with db_override(mock_db):
            response = client.put(
                "/api/v1/exams/10/variant-assignments/99",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_id": 3},
            )

        assert response.status_code == 404
        assert "roster" in response.json()["detail"].lower()

    def test_rejects_variant_not_for_exam(self, client):
        async def side(query, *args):
            if "FROM exam_variant" in query:
                return None
            if "FROM exam" in query and ("created_by_user_id" in query or "user_can_access_course" in query):
                return OWNED_EXAM
            if "FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            return None

        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = side

        with db_override(mock_db):
            response = client.put(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_id": 999},
            )

        assert response.status_code == 404
        assert "variant" in response.json()["detail"].lower()

    def test_rejects_invalid_variant_id(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.put(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_id": 0},
            )

        assert response.status_code == 422


class TestDeleteVariantAssignment:
    def test_deletes_assignment(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.execute.return_value = "DELETE 1"

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 204

    def test_delete_not_found(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.execute.return_value = "DELETE 0"

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404


class TestVariantAssignmentLifecycle:
    def test_cannot_reassign_after_result_upload(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(
            2,
            has_result=True,
        )

        with db_override(mock_db):
            response = client.put(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_id": 3},
            )

        assert response.status_code == 409
        assert "after results are uploaded" in response.json()["detail"]

    def test_cannot_delete_assignment_after_result_upload(self, client):
        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = _owner_side_effect(
            2,
            has_result=True,
        )

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409

    def test_cannot_assign_under_archived_offering(self, client):
        async def side(query, *args):
            if "FROM exam e" in query:
                return {
                    **OWNED_EXAM,
                    "offering_status": "archived",
                }
            return None

        mock_db = make_mock_db()
        mock_db.fetchrow.side_effect = side

        with db_override(mock_db):
            response = client.put(
                "/api/v1/exams/10/variant-assignments/5",
                headers=INSTRUCTOR_HEADERS,
                json={"variant_id": 3},
            )

        assert response.status_code == 409
        assert "archived course offering" in response.json()["detail"]


def test_variant_assignment_schema_accepts_scrubbed_student_history():
    from app.schemas.variant_assignments import VariantAssignmentResponse

    item = VariantAssignmentResponse.model_validate(
        {
            "assignment_id": 1,
            "exam_id": 10,
            "student_id": 5,
            "anonymous_id": "STU-666666666666666666666666",
            "student_number": None,
            "first_name": None,
            "last_name": None,
            "variant_id": 3,
            "variant_label": "1",
            "version_number": 1,
            "assigned_at": "2026-06-18T12:00:00",
        }
    )

    assert item.anonymous_id == "STU-666666666666666666666666"
    assert item.student_number is None

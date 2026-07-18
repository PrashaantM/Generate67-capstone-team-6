"""
Tests for question-bank-to-course-offering assignment endpoints.

Endpoints under test:
    GET    /api/v1/offerings/{id}/banks
    POST   /api/v1/offerings/{id}/banks
    DELETE /api/v1/offerings/{id}/banks/{bank_id}
"""

import os
from contextlib import contextmanager
from unittest.mock import AsyncMock

import pytest
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.offering_banks import router as offering_banks_router

load_dotenv()

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

test_app = FastAPI()
test_app.include_router(offering_banks_router, prefix="/api/v1")

OFFERING_ROW = {
    "offering_id": 10,
    "course_id": 1,
    "offering_status": "active",
    "course_status": "active",
    "created_by_user_id": 2,
}

BANK_ROW = {
    "offering_question_bank_id": 1,
    "offering_id": 10,
    "bank_id": 5,
    "bank_name": "Midterm Bank",
    "description": None,
    "status": "active",
    "difficulty": None,
    "topics": None,
    "learning_outcomes": None,
    "assigned_at": "2026-06-18T12:00:00",
    "question_count": 3,
}


def make_instructor_token(user_id: int = 2) -> str:
    return jwt.encode({"sub": str(user_id), "role": "instructor"}, SECRET_KEY, algorithm="HS256")


def make_admin_token(user_id: int = 1) -> str:
    return jwt.encode({"sub": str(user_id), "role": "admin"}, SECRET_KEY, algorithm="HS256")


INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(2)}"}
OTHER_INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(99)}"}
ADMIN_HEADERS = {"Authorization": f"Bearer {make_admin_token()}"}


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = test_app.dependency_overrides.get(get_db)
    test_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            test_app.dependency_overrides[get_db] = prev
        else:
            test_app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def client():
    with TestClient(test_app, raise_server_exceptions=False) as c:
        yield c


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(AsyncMock()):
        yield


def _owner_side_effect(owner_id=2):
    async def side(query, *args):
        if "FROM course_offering" in query:
            requested_user_id = args[1] if len(args) > 1 else None
            if requested_user_id != owner_id:
                return None
            return {**OFFERING_ROW, "created_by_user_id": owner_id}
        return None

    return side


class TestListOfferingBanks:
    def test_instructor_lists_assigned_banks(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.fetch.return_value = [BANK_ROW]

        with db_override(mock_db):
            response = client.get("/api/v1/offerings/10/banks", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert len(body) == 1
        assert body[0]["bank_name"] == "Midterm Bank"

    def test_other_instructor_gets_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.get("/api/v1/offerings/10/banks", headers=OTHER_INSTRUCTOR_HEADERS)

        assert response.status_code == 404

    def test_admin_cannot_access(self, client):
        response = client.get("/api/v1/offerings/10/banks", headers=ADMIN_HEADERS)
        assert response.status_code == 403

    def test_unauthenticated_returns_403(self, client):
        response = client.get("/api/v1/offerings/10/banks")
        assert response.status_code == 403


class TestAssignOfferingBank:
    _DEFAULT_BANK = {"bank_id": 5, "course_id": 1, "status": "active"}

    def _make_fetchrow_side(self, bank=_DEFAULT_BANK, existing_assignment=None, owner_id=2):
        async def side(query, *args):
            if "FROM course_offering" in query:
                requested_user_id = args[1] if len(args) > 1 else None
                if requested_user_id != owner_id:
                    return None
                return {**OFFERING_ROW, "created_by_user_id": owner_id}
            if "FROM question_bank" in query and "offering_question_bank" not in query:
                return bank
            if "FROM offering_question_bank" in query and "GROUP BY" not in query:
                return existing_assignment
            if "GROUP BY" in query:
                return BANK_ROW
            return None

        return side

    def test_assign_new_bank_returns_201(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._make_fetchrow_side()

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/banks",
                json={"bank_id": 5},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 201
        assert response.json()["bank_id"] == 5

    def test_assign_duplicate_returns_409(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._make_fetchrow_side(
            existing_assignment={"offering_question_bank_id": 1}
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/banks",
                json={"bank_id": 5},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "already assigned" in response.json()["detail"]

    def test_assign_archived_bank_returns_409(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._make_fetchrow_side(
            bank={"bank_id": 5, "course_id": 1, "status": "archived"}
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/banks",
                json={"bank_id": 5},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "Archived" in response.json()["detail"]

    def test_assign_bank_from_different_course_returns_400(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._make_fetchrow_side(
            bank={"bank_id": 5, "course_id": 999, "status": "active"}
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/banks",
                json={"bank_id": 5},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 400
        assert "does not belong" in response.json()["detail"]

    def test_assign_missing_bank_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = self._make_fetchrow_side(bank=None)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/banks",
                json={"bank_id": 5},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_assign_rejects_archived_offering(self, client):
        mock_db = AsyncMock()

        async def side(query, *args):
            if "FROM course_offering" in query:
                return {**OFFERING_ROW, "offering_status": "archived"}
            return None

        mock_db.fetchrow.side_effect = side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/banks",
                json={"bank_id": 5},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409

    def test_other_instructor_assign_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/banks",
                json={"bank_id": 5},
                headers=OTHER_INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_unauthenticated_returns_403(self, client):
        response = client.post("/api/v1/offerings/10/banks", json={"bank_id": 5})
        assert response.status_code == 403


class TestRemoveOfferingBank:
    def test_remove_bank_returns_204(self, client):
        mock_db = AsyncMock()

        async def side(query, *args):
            if "FROM course_offering" in query:
                requested_user_id = args[1] if len(args) > 1 else None
                if requested_user_id != 2:
                    return None
                return {**OFFERING_ROW, "created_by_user_id": 2}
            if "DELETE FROM offering_question_bank" in query:
                return {"offering_question_bank_id": 1}
            return None

        mock_db.fetchrow.side_effect = side

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/banks/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 204

    def test_remove_missing_assignment_returns_404(self, client):
        mock_db = AsyncMock()

        async def side(query, *args):
            if "FROM course_offering" in query:
                return {**OFFERING_ROW, "created_by_user_id": 2}
            if "DELETE FROM offering_question_bank" in query:
                return None
            return None

        mock_db.fetchrow.side_effect = side

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/banks/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_other_instructor_remove_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/banks/5",
                headers=OTHER_INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_unauthenticated_returns_403(self, client):
        response = client.delete("/api/v1/offerings/10/banks/5")
        assert response.status_code == 403

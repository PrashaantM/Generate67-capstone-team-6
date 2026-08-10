"""
Tests for roster management endpoints (Feature 5 — Issues #156, #157, #159, #161).

Endpoints under test:
    GET    /api/v1/offerings/{id}/roster
    POST   /api/v1/offerings/{id}/roster
    POST   /api/v1/offerings/{id}/roster/import
    PATCH  /api/v1/offerings/{id}/roster/{student_id}
    DELETE /api/v1/offerings/{id}/roster/{student_id}
"""

import os
from contextlib import asynccontextmanager, contextmanager
from unittest.mock import AsyncMock

import pytest
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.roster import router as roster_router

load_dotenv()

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

_app = FastAPI()
_app.include_router(roster_router, prefix="/api/v1")

ROSTER_ROW = {
    "offering_roster_id": 1,
    "offering_id": 10,
    "student_id": 5,
    "student_number": "12345678",
    "first_name": "Ada",
    "last_name": "Lovelace",
    "email": "ada@university.edu",
    "anonymous_id": "S000005",
    "enrolled_at": "2026-06-18T12:00:00",
}

NEW_STUDENT = {
    "student_number": "87654321",
    "first_name": "Grace",
    "last_name": "Hopper",
    "email": "grace@university.edu",
}


def make_instructor_token(user_id: int = 2) -> str:
    return jwt.encode({"sub": str(user_id), "role": "instructor"}, SECRET_KEY, algorithm="HS256")


def make_admin_token(user_id: int = 1) -> str:
    return jwt.encode({"sub": str(user_id), "role": "admin"}, SECRET_KEY, algorithm="HS256")


INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(2)}"}
OTHER_INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(99)}"}
ADMIN_HEADERS = {"Authorization": f"Bearer {make_admin_token()}"}


def _make_mock_db(**kwargs):
    db = AsyncMock()
    for method, value in kwargs.items():
        setattr(db, method, value)
    return db


def _install_privacy_roster_contract(mock_db):
    # Adapt legacy endpoint-test mocks to the current roster service contract.
    # Production behavior is unchanged: add/update own transactions, offering
    # rows are locked before student rows, identity lookups use FOR UPDATE,
    # and pii_scrubbed_at is selected to block re-identification.
    if isinstance(mock_db.transaction, AsyncMock):
        mock_db.transaction = lambda: _fake_transaction()

    original_fetchrow = mock_db.fetchrow.side_effect
    if original_fetchrow is None or not callable(original_fetchrow):
        return

    async def privacy_fetchrow_side_effect(query, *args):
        normalized = " ".join(str(query).split())

        if normalized == (
            "SELECT offering_id FROM course_offering "
            "WHERE offering_id = $1 FOR UPDATE"
        ):
            return {"offering_id": args[0]}

        if (
            "SELECT student_number, pii_scrubbed_at" in normalized
            and "WHERE lower(email) = lower($1)" in normalized
            and "FOR UPDATE" in normalized
        ):
            result = await original_fetchrow(query, *args)
            if isinstance(result, dict):
                result = dict(result)
                result.setdefault("pii_scrubbed_at", None)
            return result

        if (
            "SELECT student_id, email, pii_scrubbed_at" in normalized
            and "WHERE student_number = $1" in normalized
            and "FOR UPDATE" in normalized
        ):
            result = await original_fetchrow(
                "SELECT student_id, email FROM student WHERE student_number = $1",
                *args,
            )
            if isinstance(result, dict):
                result = dict(result)
                result.setdefault("pii_scrubbed_at", None)
            return result

        if (
            "SELECT student_number, first_name, last_name, email, pii_scrubbed_at"
            in normalized
            and "FROM student WHERE student_id = $1 FOR UPDATE" in normalized
        ):
            result = await original_fetchrow(
                "SELECT student_number, first_name, last_name, email "
                "FROM student WHERE student_id = $1",
                *args,
            )
            if isinstance(result, dict):
                result = dict(result)
                result.setdefault("pii_scrubbed_at", None)
            return result

        return await original_fetchrow(query, *args)

    mock_db.fetchrow.side_effect = privacy_fetchrow_side_effect


@contextmanager
def db_override(mock_db):
    _install_privacy_roster_contract(mock_db)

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
    with db_override(_make_mock_db()):
        yield


def _owner_side_effect(owner_id=2):
    async def side(query, *args):
        if "created_by_user_id" in query:
            requested_user_id = args[1] if len(args) > 1 else None

            if requested_user_id != owner_id:
                return None

            return {
                "offering_id": args[0],
                "course_id": 1,
                "offering_status": "active",
                "course_status": "active",
                "created_by_user_id": owner_id,
            }

        return None

    return side


class TestListRoster:
    def test_instructor_lists_own_roster(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        mock_db.fetch.return_value = [ROSTER_ROW]

        with db_override(mock_db):
            response = client.get("/api/v1/offerings/10/roster", headers=INSTRUCTOR_HEADERS)

        assert response.status_code == 200
        body = response.json()
        assert len(body) == 1
        assert body[0]["student_number"] == "12345678"

    def test_other_instructor_gets_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.get("/api/v1/offerings/10/roster", headers=OTHER_INSTRUCTOR_HEADERS)

        assert response.status_code == 404

    def test_admin_cannot_access_roster(self, client):
        response = client.get("/api/v1/offerings/10/roster", headers=ADMIN_HEADERS)
        assert response.status_code == 403

    def test_unauthenticated_returns_403(self, client):
        response = client.get("/api/v1/offerings/10/roster")
        assert response.status_code == 403

class TestAddRosterEntry:
    def test_add_new_student_returns_201(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "FROM student WHERE student_number" in query:
                return None
            if "INSERT INTO student" in query:
                return {"student_id": 7}
            if "offering_roster_id FROM offering_roster" in query:
                return None
            if "FROM offering_roster r" in query:
                return {
                    **ROSTER_ROW,
                    "student_id": 7,
                    "student_number": NEW_STUDENT["student_number"],
                    "first_name": NEW_STUDENT["first_name"],
                    "last_name": NEW_STUDENT["last_name"],
                    "email": NEW_STUDENT["email"],
                }
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 201
        assert response.json()["email"] == NEW_STUDENT["email"]

    def test_add_rejects_archived_course(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                return {"created_by_user_id": 2, "course_status": "archived"}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert response.json()["detail"] == "Archived courses cannot be modified"

    def test_reuses_existing_student_by_number(self, client):
        mock_db = AsyncMock()
        calls = []

        async def fetchrow_side(query, *args):
            calls.append(query)
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": NEW_STUDENT["email"]}
            if "offering_roster_id FROM offering_roster" in query:
                return None
            if "FROM offering_roster r" in query:
                return ROSTER_ROW
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 201
        assert not any("INSERT INTO student" in q for q in calls)

    def test_missing_required_field_returns_422(self, client):
        response = client.post(
            "/api/v1/offerings/10/roster",
            json={"student_number": "111"},
            headers=INSTRUCTOR_HEADERS,
        )
        assert response.status_code == 422

    def test_add_rejects_non_8_digit_student_number(self, client):
        response = client.post(
            "/api/v1/offerings/10/roster",
            json={**NEW_STUDENT, "student_number": "123"},
            headers=INSTRUCTOR_HEADERS,
        )
        assert response.status_code == 422

    def test_add_rejects_email_used_by_different_student(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "lower(email)" in query:
                return {"student_number": "11111111"}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409

    def test_add_rejects_existing_student_number_with_different_email(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "lower(email)" in query:
                return None
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": "original@university.edu"}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "different email" in response.json()["detail"]

    def test_add_allows_existing_student_number_with_same_email_when_not_enrolled(
        self, client
    ):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "lower(email)" in query:
                return {"student_number": NEW_STUDENT["student_number"]}
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": NEW_STUDENT["email"]}
            if "offering_roster_id FROM offering_roster" in query:
                return None
            if "FROM offering_roster r" in query:
                return ROSTER_ROW
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 201

    def test_duplicate_roster_entry_returns_409(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": NEW_STUDENT["email"]}
            if "offering_roster_id FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409

    def test_other_instructor_add_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster",
                json=NEW_STUDENT,
                headers=OTHER_INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

class TestUpdateRosterEntry:
    def test_update_student_returns_200(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "NOT user_can_access_course" in query:
                return None
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "offering_roster_id FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            if "student_number, first_name, last_name, email FROM student" in query:
                return {
                    "student_number": "12345678",
                    "first_name": "Ada",
                    "last_name": "Lovelace",
                    "email": "ada@university.edu",
                }
            if "student_number = $1 AND student_id !=" in query:
                return None
            if "lower(email) = lower($1) AND student_id !=" in query:
                return None
            if "FROM offering_roster r" in query:
                return {**ROSTER_ROW, "email": "ada.updated@university.edu"}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={"email": "ada.updated@university.edu"},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 200
        assert response.json()["email"] == "ada.updated@university.edu"

    def test_update_rejects_archived_course(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                return {"created_by_user_id": 2, "course_status": "archived"}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={"email": "ada.updated@university.edu"},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert response.json()["detail"] == "Archived courses cannot be modified"

    def test_update_missing_student_returns_404(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "offering_roster_id FROM offering_roster" in query:
                return None
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={"email": "ada.updated@university.edu"},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_update_rejects_email_used_by_different_student(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "NOT user_can_access_course" in query:
                return None
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "offering_roster_id FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            if "student_number, first_name, last_name, email FROM student" in query:
                return {
                    "student_number": "12345678",
                    "first_name": "Ada",
                    "last_name": "Lovelace",
                    "email": "ada@university.edu",
                }
            if "lower(email) = lower($1) AND student_id !=" in query:
                return {"student_id": 99}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={"email": "grace@university.edu"},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "different student" in response.json()["detail"]

    def test_update_rejects_student_number_used_by_different_student(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "NOT user_can_access_course" in query:
                return None
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "offering_roster_id FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            if "student_number, first_name, last_name, email FROM student" in query:
                return {
                    "student_number": "12345678",
                    "first_name": "Ada",
                    "last_name": "Lovelace",
                    "email": "ada@university.edu",
                }
            if "student_number = $1 AND student_id !=" in query:
                return {"student_id": 99}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={"student_number": "87654321"},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "different student" in response.json()["detail"]

    def test_update_rejects_non_8_digit_student_number(self, client):
        response = client.patch(
            "/api/v1/offerings/10/roster/5",
            json={"student_number": "123"},
            headers=INSTRUCTOR_HEADERS,
        )
        assert response.status_code == 422

    def test_update_no_fields_returns_400(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 400

    def test_other_instructor_update_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={"first_name": "Grace"},
                headers=OTHER_INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_update_rejects_student_shared_with_other_instructor_offering(self, client):
        """
        Ada is enrolled on offering 10 (owned by instructor 2, the caller) and
        also on offering 20 (owned by instructor 99). Because the `student`
        row is shared globally, instructor 2 must not be able to edit Ada's
        identity fields here, since that edit would also change what
        instructor 99 sees on offering 20's roster.
        """
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "NOT user_can_access_course" in query:
                # Ada (student_id=5) is also enrolled on offering 20, owned
                # by a different instructor (99), so instructor 2 (the
                # caller) must be blocked from editing her shared fields.
                return {"?column?": 1}
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "offering_roster_id FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.patch(
                "/api/v1/offerings/10/roster/5",
                json={"first_name": "Grace"},
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "cannot access" in response.json()["detail"]


class TestRemoveRosterEntry:
    def test_remove_student_returns_204(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "student_variant_assignment" in query:
                return None
            if "student_exam_result" in query:
                return None
            if "DELETE FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/roster/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 204

    def test_remove_rejects_archived_course(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                return {"created_by_user_id": 2, "course_status": "archived"}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/roster/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert response.json()["detail"] == "Archived courses cannot be modified"

    def test_remove_missing_student_returns_404(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "student_variant_assignment" in query:
                return None
            if "student_exam_result" in query:
                return None
            if "DELETE FROM offering_roster" in query:
                return None
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/roster/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_other_instructor_remove_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/roster/5",
                headers=OTHER_INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 404

    def test_remove_student_with_variant_assignment_returns_409(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "student_variant_assignment" in query:
                return {"?column?": 1}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/roster/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "variant assignments" in response.json()["detail"]

    def test_remove_student_with_uploaded_results_returns_409(self, client):
        mock_db = AsyncMock()

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "student_variant_assignment" in query:
                return None
            if "student_exam_result" in query:
                return {"?column?": 1}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.delete(
                "/api/v1/offerings/10/roster/5",
                headers=INSTRUCTOR_HEADERS,
            )

        assert response.status_code == 409
        assert "uploaded results" in response.json()["detail"]

def _csv_bytes(content: str) -> bytes:
    return content.encode("utf-8")


@asynccontextmanager
async def _fake_transaction():
    yield


def _install_transaction_mock(mock_db):
    mock_db.transaction = lambda: _fake_transaction()


VALID_CSV = _csv_bytes(
    "student_number,first_name,last_name,email\n"
    "12345678,Ada,Lovelace,ada@university.edu\n"
    "87654321,Grace,Hopper,grace@university.edu\n"
)


class TestImportRosterCsv:
    def test_import_valid_csv_returns_201_with_count(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)
        student_ids = iter([10, 11])

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "FROM student WHERE student_number" in query:
                return None
            if "INSERT INTO student" in query:
                return {"student_id": next(student_ids)}
            return None

        async def fetch_side(query, *args):
            if "lower(email) = ANY" in query:
                return []
            if "student_number = ANY" in query:
                return []
            if "INSERT INTO student" in query:
                return [
                    {"student_id": 10, "student_number": "12345678"},
                    {"student_id": 11, "student_number": "87654321"},
                ]
            if "offering_roster" in query:
                return []
            return []

        mock_db.fetchrow.side_effect = fetchrow_side
        mock_db.fetch.side_effect = fetch_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 2
        assert body["errors"] == []

    def test_import_blocks_reenrollment_when_roster_contains_scrubbed_identity(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None
                if requested_user_id != 2:
                    return None
                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "pii_scrubbed_at IS NOT NULL" in query:
                return {"student_id": 77}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 409
        assert "PII has been scrubbed" in response.json()["detail"]
        assert "duplicate" in response.json()["detail"].lower()
        mock_db.execute.assert_not_awaited()

    def test_import_rejects_archived_course(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                return {"created_by_user_id": 2, "course_status": "archived"}
            return None

        mock_db.fetchrow.side_effect = fetchrow_side

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 409
        assert response.json()["detail"] == "Archived courses cannot be modified"

    def test_import_rejects_missing_column_header(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        bad_csv = _csv_bytes("student_number,first_name,last_name\n111,A,B\n")

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        body = response.json()
        assert set(body) == {"detail"}
        assert body["detail"]["added"] == 0
        assert isinstance(body["detail"]["errors"], list)
        assert body["detail"]["errors"]
        assert set(body["detail"]["errors"][0]) == {"row", "message"}
        assert body["detail"]["errors"][0]["row"] == 1
        assert isinstance(body["detail"]["errors"][0]["message"], str)

    def test_import_rejects_empty_file(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", b"", "text/csv")},
            )

        assert response.status_code == 400

    def test_import_rejects_invalid_utf8(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        bad_bytes = (
            b"student_number,first_name,last_name,email\n"
            b"\xff\xfe00,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", bad_bytes, "text/csv")},
            )

        assert response.status_code == 400
        body = response.json()["detail"]
        assert body["added"] == 0
        assert body["errors"][0]["row"] == 1
        assert "UTF-8" in body["errors"][0]["message"]

    def test_import_rejects_invalid_email_row(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        bad_csv = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,not-an-email\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["detail"]["errors"]
        assert any("email" in err["message"].lower() for err in errors)

    def test_import_rejects_blank_required_field(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        bad_csv = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400

    def test_import_rejects_duplicate_student_number_in_file(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        bad_csv = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
            "12345678,Grace,Hopper,grace@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400

    def test_import_rejects_duplicate_email_in_file(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        bad_csv = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
            "87654321,Grace,Hopper,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["detail"]["errors"]
        assert any("email" in err["message"].lower() for err in errors)

    def test_import_rejects_non_8_digit_student_number(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)
        bad_csv = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "123,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["detail"]["errors"]
        assert any("8-digit" in err["message"] for err in errors)

    def test_import_rejects_email_used_by_different_student(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "lower(email)" in query:
                return {"student_number": "99999999"}
            return None

        async def fetch_side(query, *args):
            if "lower(email) = ANY" in query:
                return [
                    {
                        "student_id": 42,
                        "student_number": "99999999",
                        "email": "ada@university.edu",
                    }
                ]
            if "offering_roster" in query:
                return []
            return []

        mock_db.fetchrow.side_effect = fetchrow_side
        mock_db.fetch.side_effect = fetch_side
        csv_one = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", csv_one, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["detail"]["errors"]
        assert any("email" in err["message"].lower() for err in errors)

    def test_import_rejects_existing_student_number_with_different_email(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "lower(email)" in query:
                return None
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": "original@university.edu"}
            return None

        async def fetch_side(query, *args):
            if "lower(email) = ANY" in query:
                return [
                    {
                        "student_id": 5,
                        "student_number": "12345678",
                        "email": "original@university.edu",
                    }
                ]
            if "offering_roster" in query:
                return []
            return []

        mock_db.fetchrow.side_effect = fetchrow_side
        mock_db.fetch.side_effect = fetch_side
        csv_one = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", csv_one, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["detail"]["errors"]
        assert any("different email" in err["message"] for err in errors)

    def test_import_allows_existing_student_number_with_same_email_when_not_enrolled(
        self, client
    ):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "lower(email)" in query:
                return {"student_number": "12345678"}
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": "ada@university.edu"}
            if "offering_roster_id FROM offering_roster" in query:
                return None
            return None

        async def fetch_side(query, *args):
            if "lower(email) = ANY" in query:
                return [
                    {
                        "student_id": 5,
                        "student_number": "12345678",
                        "email": "ada@university.edu",
                    }
                ]
            if "offering_roster" in query:
                return []
            if "student_number = ANY" in query:
                return [{"student_id": 5, "student_number": "12345678"}]
            return []

        mock_db.fetchrow.side_effect = fetchrow_side
        mock_db.fetch.side_effect = fetch_side
        csv_one = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", csv_one, "text/csv")},
            )

        assert response.status_code == 201
        assert response.json()["added"] == 1

    def test_import_rejects_already_enrolled_student(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": "ada@university.edu"}
            if "offering_roster_id FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            return None

        async def fetch_side(query, *args):
            if "lower(email) = ANY" in query:
                return [
                    {
                        "student_id": 5,
                        "student_number": "12345678",
                        "email": "ada@university.edu",
                    }
                ]
            if "offering_roster" in query:
                return [{"student_id": 5}]
            return []

        mock_db.fetchrow.side_effect = fetchrow_side
        mock_db.fetch.side_effect = fetch_side
        csv_one = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", csv_one, "text/csv")},
            )

        assert response.status_code == 400

    def test_import_enrollment_error_preserves_csv_row_number(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)

        async def fetchrow_side(query, *args):
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": "ada@university.edu"}
            if "offering_roster_id FROM offering_roster" in query:
                return {"offering_roster_id": 1}
            return None

        async def fetch_side(query, *args):
            if "lower(email) = ANY" in query:
                return [
                    {
                        "student_id": 5,
                        "student_number": "12345678",
                        "email": "ada@university.edu",
                    }
                ]
            if "offering_roster" in query:
                return [{"student_id": 5}]
            return []

        mock_db.fetchrow.side_effect = fetchrow_side
        mock_db.fetch.side_effect = fetch_side
        csv_with_blank_line = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            ",,,\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", csv_with_blank_line, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["detail"]["errors"]
        assert errors[0]["row"] == 3
        assert "already on this roster" in errors[0]["message"]

    def test_import_reuses_existing_student_by_number(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)
        calls = []

        async def fetchrow_side(query, *args):
            calls.append(query)
            if "created_by_user_id" in query:
                requested_user_id = args[1] if len(args) > 1 else None

                if requested_user_id != 2:
                    return None

                return {
                    "offering_id": args[0],
                    "course_id": 1,
                    "offering_status": "active",
                    "course_status": "active",
                    "created_by_user_id": 2,
                }
            if "FROM student WHERE student_number" in query:
                return {"student_id": 5, "email": "ada@university.edu"}
            if "offering_roster_id FROM offering_roster" in query:
                return None
            return None

        async def fetch_side(query, *args):
            calls.append(query)
            if "lower(email) = ANY" in query:
                return [
                    {
                        "student_id": 5,
                        "student_number": "12345678",
                        "email": "ada@university.edu",
                    }
                ]
            if "offering_roster" in query:
                return []
            if "student_number = ANY" in query:
                return [{"student_id": 5, "student_number": "12345678"}]
            return []

        mock_db.fetchrow.side_effect = fetchrow_side
        mock_db.fetch.side_effect = fetch_side
        csv_one = _csv_bytes(
            "student_number,first_name,last_name,email\n"
            "12345678,Ada,Lovelace,ada@university.edu\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", csv_one, "text/csv")},
            )

        assert response.status_code == 201
        assert response.json()["added"] == 1
        assert not any("INSERT INTO student" in q for q in calls)

    def test_import_other_instructor_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.side_effect = _owner_side_effect(2)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/offerings/10/roster/import",
                headers=OTHER_INSTRUCTOR_HEADERS,
                files={"file": ("roster.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 404

    def test_import_unauthenticated_returns_403(self, client):
        response = client.post(
            "/api/v1/offerings/10/roster/import",
            files={"file": ("roster.csv", VALID_CSV, "text/csv")},
        )
        assert response.status_code == 403


def test_import_rejects_unsupported_file_extension(client):
    mock_db = AsyncMock()
    mock_db.fetchrow.side_effect = _owner_side_effect(2)

    with db_override(mock_db):
        response = client.post(
            "/api/v1/offerings/10/roster/import",
            headers=INSTRUCTOR_HEADERS,
            files={
                "file": (
                    "roster.txt",
                    VALID_CSV,
                    "text/plain",
                )
            },
        )

    assert response.status_code == 400
    body = response.json()["detail"]
    assert body["added"] == 0
    assert "Unsupported import format" in body["errors"][0]["message"]


def test_import_rejects_duplicate_normalized_headers(client):
    mock_db = AsyncMock()
    mock_db.fetchrow.side_effect = _owner_side_effect(2)
    duplicate_header_csv = _csv_bytes(
        "student_number,first_name,last_name,email, EMAIL \n"
        "12345678,Ada,Lovelace,ada@university.edu,other@university.edu\n"
    )

    with db_override(mock_db):
        response = client.post(
            "/api/v1/offerings/10/roster/import",
            headers=INSTRUCTOR_HEADERS,
            files={
                "file": (
                    "roster.csv",
                    duplicate_header_csv,
                    "text/csv",
                )
            },
        )

    assert response.status_code == 400
    errors = response.json()["detail"]["errors"]
    assert "Duplicate column header" in errors[0]["message"]


def test_import_reports_missing_column_not_duplicate_for_blank_headers(client):
    mock_db = AsyncMock()
    mock_db.fetchrow.side_effect = _owner_side_effect(2)
    blank_header_csv = _csv_bytes(
        "student_number,first_name,last_name,,\n"
        "12345678,Ada,Lovelace,ada@university.edu,other@university.edu\n"
    )

    with db_override(mock_db):
        response = client.post(
            "/api/v1/offerings/10/roster/import",
            headers=INSTRUCTOR_HEADERS,
            files={
                "file": (
                    "roster.csv",
                    blank_header_csv,
                    "text/csv",
                )
            },
        )

    assert response.status_code == 400
    errors = response.json()["detail"]["errors"]
    assert "Missing required column(s): email" in errors[0]["message"]
    assert not any("Duplicate" in error["message"] for error in errors)


def test_import_rejects_row_with_extra_values(client):
    mock_db = AsyncMock()
    mock_db.fetchrow.side_effect = _owner_side_effect(2)
    extra_value_csv = _csv_bytes(
        "student_number,first_name,last_name,email\n"
        "12345678,Ada,Lovelace,ada@university.edu,unexpected\n"
    )

    with db_override(mock_db):
        response = client.post(
            "/api/v1/offerings/10/roster/import",
            headers=INSTRUCTOR_HEADERS,
            files={
                "file": (
                    "roster.csv",
                    extra_value_csv,
                    "text/csv",
                )
            },
        )

    assert response.status_code == 400
    errors = response.json()["detail"]["errors"]
    assert "more values" in errors[0]["message"]


def test_import_validation_and_writes_share_one_transaction(client):
    mock_db = AsyncMock()
    transaction_entries = 0
    transaction_exits = 0

    @asynccontextmanager
    async def tracked_transaction():
        nonlocal transaction_entries, transaction_exits
        transaction_entries += 1
        try:
            yield
        finally:
            transaction_exits += 1

    mock_db.transaction = tracked_transaction
    student_ids = iter([10, 11])

    async def fetchrow_side(query, *args):
        if "created_by_user_id" in query:
            return {
                "offering_id": args[0],
                "course_id": 1,
                "offering_status": "active",
                "course_status": "active",
                "created_by_user_id": 2,
            }
        if "lower(email)" in query:
            return None
        if "FROM student WHERE student_number" in query:
            return None
        if "INSERT INTO student" in query:
            return {"student_id": next(student_ids)}
        return None

    async def fetch_side(query, *args):
        if "lower(email) = ANY" in query:
            return []
        if "student_number = ANY" in query:
            return []
        if "INSERT INTO student" in query:
            return [
                {"student_id": 10, "student_number": "12345678"},
                {"student_id": 11, "student_number": "87654321"},
            ]
        if "offering_roster" in query:
            return []
        return []

    mock_db.fetchrow.side_effect = fetchrow_side
    mock_db.fetch.side_effect = fetch_side

    with db_override(mock_db):
        response = client.post(
            "/api/v1/offerings/10/roster/import",
            headers=INSTRUCTOR_HEADERS,
            files={"file": ("roster.csv", VALID_CSV, "text/csv")},
        )

    assert response.status_code == 201
    assert transaction_entries == 1
    assert transaction_exits == 1

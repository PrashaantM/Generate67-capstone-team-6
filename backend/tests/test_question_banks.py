import random
from contextlib import asynccontextmanager

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.question_banks import router


@asynccontextmanager
async def _fake_transaction():
    yield


async def _fake_fetchval(self, query, *args):
    """Support bank_access helpers that call asyncpg's fetchval."""
    compact = " ".join(query.split())
    if "SELECT created_by_user_id FROM question_bank" in compact:
        return getattr(self, "_bank_owner_id", 1)
    if "SELECT permission FROM question_bank_share" in compact:
        return getattr(self, "_share_permission", None)
    if "SELECT course_id FROM question_bank" in compact:
        return getattr(self, "_bank_course_id", 1)
    # Do not fall through to fetchrow — those handlers expect different arg shapes.
    return None


# Mimics asyncpg connection. fetchrow() dispatches on query content since
# verify_course_owner adds a Course lookup before every operation.
class QuestionBankFakePool:
    def __init__(self):
        self.fetchrow_queries = []
        self.execute_calls = []

    def transaction(self):
        return _fake_transaction()

    fetchval = _fake_fetchval

    async def fetchrow(self, query, *args):
        self.fetchrow_queries.append(query)
        if "FROM course_offering" in query:
            return {"offering_id": args[0], "status": "active"}
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }
        if "LOWER(TRIM(bank_name))" in query:
            return None
        if "INSERT" in query:
            course_id, user_id, bank_name, description, status = args
            return {
                "bank_id": 1,
                "course_id": course_id,
                "created_by_user_id": user_id,
                "bank_name": bank_name,
                "description": description,
                "status": status,
                "difficulty": None,
                "topics": None,
                "learning_outcomes": None,
            }
        if (
            "SELECT bank_id, bank_name, status" in query
            and "FROM question_bank" in query
        ):
            return {
                "bank_id": args[0],
                "bank_name": "Bank Name1",
                "status": "active",
            }

        if "UPDATE question_bank" in query and "SET status = 'archived'" in query:
            return {
                "bank_id": args[0],
                "bank_name": "Bank Name1",
                "status": "archived",
            }

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None

    async def fetch(self, _query, *args):
        course_id, user_id = args[0], args[1]
        return [
            {
                "bank_id": 1,
                "course_id": course_id,
                "created_by_user_id": user_id,
                "bank_name": "Bank Name1",
                "description": "This is the test bank name",
                "status": "active",
                "difficulty": "easy",
                "topics": ["calculus", "algebra"],
                "learning_outcomes": ["lo1"],
            }
        ]

    async def execute(self, query, *args):
        self.execute_calls.append((query, args))
        return "INSERT 1"


app = FastAPI()
fake_pool = QuestionBankFakePool()
app.dependency_overrides[get_db] = lambda: fake_pool
app.include_router(router, prefix="/api/v1")
# "sub" is the JWT subject claim; the route casts it to int as the user_id.
app.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

client = TestClient(app)


# Test for create_question_bank
@pytest.mark.parametrize(
    "bank_name",
    [
        "a",  # min valid length (1)
        "".join(
            random.choices("abcdefghijklmnopqrstuvwxyz", k=100)
        ),  # max valid length (100); generated once at collection time
    ],
)
def test_create_question_bank_valid(bank_name):
    create_payload = {
        "course_id": 1,
        "bank_name": bank_name,
        "description": "This is the test question bank.",
    }
    response = client.post("/api/v1/banks", json=create_payload)

    assert response.status_code == 201

    data = response.json()
    for column in [
        "bank_id",
        "course_id",
        "created_by_user_id",
        "bank_name",
        "status",
        "description",
    ]:
        assert column in data
    assert data["course_id"] == 1
    assert data["bank_name"] == bank_name
    assert data["status"] == "active"
    assert data["description"] == "This is the test question bank."


@pytest.mark.parametrize(
    "bank_name",
    [
        "",  # below min length
        "".join(
            random.choices("abcdefghijklmnopqrstuvwxyz", k=201)
        ),  # exceeds max length (200)
    ],
)
def test_create_question_bank_invalid_bank_name(bank_name):
    invalid_payload = {"course_id": 1, "bank_name": bank_name}
    response = client.post("/api/v1/banks", json=invalid_payload)
    assert response.status_code == 422


def test_create_question_bank_no_course_id():
    no_course_payload = {"bank_name": "TestBank1"}
    response = client.post("/api/v1/banks", json=no_course_payload)
    assert response.status_code == 422


def test_create_question_bank_invalid_course_id():
    invalid_course_payload = {"course_id": "1ag", "bank_name": "TestBank1"}
    response = client.post("/api/v1/banks", json=invalid_course_payload)
    assert response.status_code == 422


@pytest.mark.parametrize("status", ["", "invalid"])
def test_create_question_bank_invalid_status(status):
    status_payload = {"course_id": 1, "bank_name": "TestBank1", "status": status}
    response = client.post("/api/v1/banks", json=status_payload)
    assert response.status_code == 422


class QuestionBankFakePoolArchivedCourse:
    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1], "status": "archived"}
        return None

    async def execute(self, _query, *_args):
        return "INSERT 1"


def test_create_question_bank_rejects_archived_course():
    app.dependency_overrides[get_db] = lambda: QuestionBankFakePoolArchivedCourse()
    try:
        response = client.post(
            "/api/v1/banks",
            json={"course_id": 1, "bank_name": "TestBank1"},
        )
    finally:
        app.dependency_overrides[get_db] = lambda: fake_pool

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Question banks cannot be modified under an archived course"
    )


def test_create_question_bank_with_offering_id_assigns_bank():
    fresh_pool = QuestionBankFakePool()
    app.dependency_overrides[get_db] = lambda: fresh_pool
    try:
        response = client.post(
            "/api/v1/banks",
            json={"course_id": 1, "bank_name": "AssignedBank", "offering_id": 10},
        )
    finally:
        app.dependency_overrides[get_db] = lambda: fake_pool

    assert response.status_code == 201
    assert any(
        "INSERT INTO offering_question_bank" in query
        for query, _args in fresh_pool.execute_calls
    )


def test_create_question_bank_with_archived_status_and_offering_returns_409():
    response = client.post(
        "/api/v1/banks",
        json={
            "course_id": 1,
            "bank_name": "ArchivedAssignedBank",
            "offering_id": 10,
            "status": "archived",
        },
    )
    assert response.status_code == 409
    assert "Archived question banks cannot be assigned" in response.json()["detail"]


class QuestionBankFakePoolArchivedOffering:
    async def fetchrow(self, query, *args):
        if "FROM course_offering" in query:
            return {"offering_id": args[0], "status": "archived"}
        if "FROM course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1], "status": "active"}
        if "LOWER(TRIM(bank_name))" in query:
            return None
        return None

    def transaction(self):
        return _fake_transaction()

    async def execute(self, *_args):
        return "INSERT 1"


def test_create_question_bank_rejects_archived_offering():
    app.dependency_overrides[get_db] = lambda: QuestionBankFakePoolArchivedOffering()
    try:
        response = client.post(
            "/api/v1/banks",
            json={"course_id": 1, "bank_name": "TestBank2", "offering_id": 10},
        )
    finally:
        app.dependency_overrides[get_db] = lambda: fake_pool

    assert response.status_code == 409


class QuestionBankFakePoolMissingOffering:
    async def fetchrow(self, query, *args):
        if "FROM course_offering" in query:
            return None
        if "FROM course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1], "status": "active"}
        if "LOWER(TRIM(bank_name))" in query:
            return None
        return None

    def transaction(self):
        return _fake_transaction()

    async def execute(self, *_args):
        return "INSERT 1"


def test_create_question_bank_rejects_offering_from_different_course():
    app.dependency_overrides[get_db] = lambda: QuestionBankFakePoolMissingOffering()
    try:
        response = client.post(
            "/api/v1/banks",
            json={"course_id": 1, "bank_name": "TestBank3", "offering_id": 10},
        )
    finally:
        app.dependency_overrides[get_db] = lambda: fake_pool

    assert response.status_code == 404


# Test for list question_banks
def test_list_question_banks_valid():
    course_id = 1
    response = client.get(f"/api/v1/banks/{course_id}")
    assert response.status_code == 200
    data = response.json()
    for item in data:
        for col in [
            "bank_id",
            "course_id",
            "created_by_user_id",
            "bank_name",
            "status",
            "difficulty",
            "topics",
            "learning_outcomes",
        ]:
            assert col in item


def test_list_question_banks_invalid_course_id():
    course_id = "abc"
    response = client.get(f"/api/v1/banks/{course_id}")
    assert response.status_code == 422


class QuestionBankFakePoolEmpty:
    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }

    async def fetch(self, _query, *args):
        return []


emptyapp = FastAPI()
empty_pool = QuestionBankFakePoolEmpty()
emptyapp.dependency_overrides[get_db] = lambda: empty_pool
emptyapp.include_router(router, prefix="/api/v1")
# "sub" is the JWT subject claim; the route casts it to int as the user_id.
emptyapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

emptyclient = TestClient(emptyapp)


def test_list_question_banks_valid_empty():
    course_id = 1
    response = emptyclient.get(f"/api/v1/banks/{course_id}")
    assert response.status_code == 200
    data = response.json()
    assert not data


class QuestionBankFakePoolUpdate:
    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }
        if "LOWER(TRIM(bank_name))" in query:
            return None
        if "FOR UPDATE" in query:
            # Pre-update snapshot fetched by update_question_bank for history diffing.
            return {
                "bank_name": "Existing Name",
                "description": None,
                "status": "active",
            }
        if 'FROM "user"' in query:
            return {"email": "actor@example.com"}
        bank_name, description, status, bank_id, user_id, course_id = args
        return {
            "bank_id": bank_id,
            "course_id": course_id,
            "created_by_user_id": user_id,
            "bank_name": bank_name if bank_name is not None else "Existing Name",
            "description": description,
            "status": status if status is not None else "active",
            "difficulty": None,
            "topics": None,
            "learning_outcomes": None,
        }

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None

    async def execute(self, query, *args):
        # audit_log and question_bank_history writes use execute after
        # successful bank updates.
        return "INSERT 1"


updateapp = FastAPI()
update_pool = QuestionBankFakePoolUpdate()
updateapp.dependency_overrides[get_db] = lambda: update_pool
updateapp.include_router(router, prefix="/api/v1")
# "sub" is the JWT subject claim; the route casts it to int as the user_id.
updateapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

updateclient = TestClient(updateapp)


class QuestionBankFakePoolDuplicateName:
    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }
        if "LOWER(TRIM(bank_name))" in query:
            return {"bank_id": 99}
        return None

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None


duplicate_name_app = FastAPI()
duplicate_name_pool = QuestionBankFakePoolDuplicateName()
duplicate_name_app.dependency_overrides[get_db] = lambda: duplicate_name_pool
duplicate_name_app.include_router(router, prefix="/api/v1")
duplicate_name_app.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

duplicate_name_client = TestClient(duplicate_name_app)


def test_create_question_bank_rejects_duplicate_bank_name():
    response = duplicate_name_client.post(
        "/api/v1/banks",
        json={
            "course_id": 1,
            "bank_name": "Bank Name1",
            "description": "Duplicate bank",
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "A question bank with this name already exists for this course"


def test_update_question_bank_rejects_duplicate_bank_name():
    response = duplicate_name_client.patch(
        "/api/v1/banks/1?course_id=1",
        json={
            "bank_name": "Bank Name1",
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "A question bank with this name already exists for this course"


# Test for update question_bank
@pytest.mark.parametrize("status", ["active", "archived", None])
@pytest.mark.parametrize("bank_name", ["UpdateBank1", None])
@pytest.mark.parametrize("description", ["This is update description", None])
def test_update_question_bank_valid(bank_name, status, description):
    if bank_name is None and status is None and description is None:
        pytest.skip("all-None payload is rejected by schema validator (at_least_one_field)")
    bank_id = 1
    update_payload = {
        "bank_name": bank_name,
        "status": status,
        "description": description,
    }
    response = updateclient.patch(f"/api/v1/banks/{bank_id}?course_id=1", json=update_payload)
    assert response.status_code == 200


@pytest.mark.parametrize(
    "bank_name",
    [
        "",  # below min length
        "".join(random.choices("abcdefghijklmnopqrstuvwxyz", k=201)),  # exceeds max length (200)
    ],
)
def test_update_question_bank_invalid_bank_name(bank_name):
    bank_id = 1
    response = updateclient.patch(
        f"/api/v1/banks/{bank_id}?course_id=1", json={"bank_name": bank_name}
    )
    assert response.status_code == 422


@pytest.mark.parametrize("status", ["", "invalid"])
def test_update_question_bank_invalid_status(status):
    bank_id = 1
    response = updateclient.patch(f"/api/v1/banks/{bank_id}?course_id=1", json={"status": status})
    assert response.status_code == 422


def test_update_question_bank_invalid_bank_id():
    response = updateclient.patch("/api/v1/banks/abc?course_id=1", json={"bank_name": "Updated"})
    assert response.status_code == 422


# Test for delete_question_bank
def test_delete_question_bank_valid():
    bank_id = 1
    response = client.delete(f"/api/v1/banks/{bank_id}?course_id=1")
    assert response.status_code == 204


def test_delete_question_bank_archives_instead_of_deleting():
    fake_pool.fetchrow_queries.clear()

    response = client.delete("/api/v1/banks/1?course_id=1")

    assert response.status_code == 204
    assert any(
        "UPDATE question_bank" in query
        and "SET status = 'archived'" in query
        and "status <> 'archived'" in query
        and "RETURNING bank_id, bank_name, status" in query
        for query in fake_pool.fetchrow_queries
    )
    assert all(
        "DELETE FROM question_bank" not in query
        for query in fake_pool.fetchrow_queries
    )


def test_delete_question_bank_invalid_bank_id():
    response = client.delete("/api/v1/banks/abc?course_id=1")
    assert response.status_code == 422

# Test for update_question_bank_status
class QuestionBankFakePoolStatusUpdate:
    def __init__(self):
        self.last_query = None
        self.last_args = None

    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "UPDATE question_bank" in query:
            self.last_query = query
            self.last_args = args
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }
        if "FOR UPDATE" in query:
            # Pre-update snapshot fetched by update_question_bank_status for
            # history diffing: args = (bank_id, course_id).
            return {"bank_name": "Bank Name1", "status": "active"}
        if 'FROM "user"' in query:
            return {"email": "actor@example.com"}
        return {
            "bank_id": args[1],
            "status": args[0],
        }

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None

    async def execute(self, _query, *_args):
        return "INSERT 1"

status_updateapp = FastAPI()
status_update_pool = QuestionBankFakePoolStatusUpdate()
status_updateapp.dependency_overrides[get_db] = lambda: status_update_pool
status_updateapp.include_router(router, prefix="/api/v1")
status_updateapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}
update_status_client = TestClient(status_updateapp)

@pytest.mark.parametrize("status", [
    "active",
    "archived"
])
def test_update_question_bank_status_valid(status):
    bank_id = 1
    course_id = 1
    response = update_status_client.patch(
        f"/api/v1/banks/{bank_id}/status?course_id={course_id}", json={"status": status}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["bank_id"] == 1 and data["status"] == status

class QuestionBankFakePoolStatusUpdateInvalidCourseOwner:
    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return None
        return {
            "bank_id": args[1],
            "status": args[0],
        }

invalid_status_updateapp = FastAPI()
invalid_status_update_pool = QuestionBankFakePoolStatusUpdateInvalidCourseOwner()
invalid_status_updateapp.dependency_overrides[get_db] = lambda: invalid_status_update_pool
invalid_status_updateapp.include_router(router, prefix="/api/v1")
invalid_status_updateapp.dependency_overrides[require_instructor] = (
    lambda: {"sub": 1, "role": "instructor"}
)
invalid_update_status_client = TestClient(invalid_status_updateapp)

def test_update_question_bank_status_missing_or_unowned_course_returns_404():
    bank_id = 1
    course_id = 1
    response = invalid_update_status_client.patch(
        f"/api/v1/banks/{bank_id}/status?course_id={course_id}", json={"status": "archived"}
    )
    assert response.status_code == 404

def test_update_question_bank_status_invalid_course_id():
    response = update_status_client.patch(
        "/api/v1/banks/1/status?course_id=abc", json={"status": "archived"}
    )
    assert response.status_code == 422

class QuestionBankFakePoolStatusUpdateInvalidBankOwner:
    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }
        return None

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None

invalid_bank_owner_app = FastAPI()
invalid_bank_owner_pool = QuestionBankFakePoolStatusUpdateInvalidBankOwner()
invalid_bank_owner_app.dependency_overrides[get_db] = lambda: invalid_bank_owner_pool
invalid_bank_owner_app.include_router(router, prefix="/api/v1")
invalid_bank_owner_app.dependency_overrides[require_instructor] = (
    lambda: {"sub": 1, "role": "instructor"}
)
invalid_bank_owner_client = TestClient(invalid_bank_owner_app)

def test_update_question_bank_status_invalid_bank_owner():
    bank_id = 1
    course_id = 1
    response = invalid_bank_owner_client.patch(
        f"/api/v1/banks/{bank_id}/status?course_id={course_id}",
        json={"status": "archived"},
    )
    assert response.status_code == 404

def test_update_question_bank_status_invalid_bank_id():
    response = update_status_client.patch(
        '/api/v1/banks/"abc"/status?course_id=1', json={"status": "archived"}
    )
    assert response.status_code == 422

def test_update_question_bank_status_invalid_status():
    response = update_status_client.patch(
        "/api/v1/banks/1/status?course_id=1", json={"status": "teststatus"}
    )
    assert response.status_code == 422

class QuestionBankFakePoolCrossCourse:
    # Course ownership passes (instructor really owns the supplied course),
    # but the bank's WHERE (... AND course_id = $n) finds no row because the
    # bank belongs to a different course. Mirrors the real SQL returning None.
    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }
        # UPDATE: args = (bank_name, description, status, bank_id, user_id, course_id)
        # DELETE: args = (bank_id, user_id, course_id)
        return None

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None


crosscourseapp = FastAPI()
crosscourse_pool = QuestionBankFakePoolCrossCourse()
crosscourseapp.dependency_overrides[get_db] = lambda: crosscourse_pool
crosscourseapp.include_router(router, prefix="/api/v1")
crosscourseapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

crosscourseclient = TestClient(crosscourseapp)

def test_update_question_bank_cross_course_forbidden():
    # Instructor owns course 1, but bank 99 belongs to course 2.
    # Calling with course_id=1 must NOT update bank 99 -> 404.
    bank_id = 99
    response = crosscourseclient.patch(
        f"/api/v1/banks/{bank_id}?course_id=1", json={"bank_name": "Hijack"}
    )
    assert response.status_code == 404

def test_update_question_bank_not_found():
    # Bank does not exist (or not owned) -> fetchrow returns None -> 404.
    bank_id = 12345
    response = crosscourseclient.patch(
        f"/api/v1/banks/{bank_id}?course_id=1", json={"bank_name": "X"}
    )
    assert response.status_code == 404

def test_delete_question_bank_not_found():
    # Bank does not exist (or not owned) -> 404.
    bank_id = 12345
    response = crosscourseclient.delete(f"/api/v1/banks/{bank_id}?course_id=1")
    assert response.status_code == 404

class QuestionBankFakePoolNoCourse:
    # Instructor does NOT own the supplied course.
    # Ownership-filtered lookup returns None -> returns 404 before any write.
    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return None
        return None


nocourseapp = FastAPI()
nocourse_pool = QuestionBankFakePoolNoCourse()
nocourseapp.dependency_overrides[get_db] = lambda: nocourse_pool
nocourseapp.include_router(router, prefix="/api/v1")
nocourseapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

nocourseclient = TestClient(nocourseapp)


def test_create_question_bank_missing_or_unowned_course_returns_404():
    # Instructor does not own course 999 -> ownership lookup -> 404.
    create_payload = {"course_id": 999, "bank_name": "TestBank1"}
    response = nocourseclient.post("/api/v1/banks", json=create_payload)
    assert response.status_code == 404

def test_update_question_bank_status_valid_query():
    bank_id = 1
    course_id = 1
    response = update_status_client.patch(
        f"/api/v1/banks/{bank_id}/status?course_id={course_id}", json={"status": "archived"}
    )
    assert response.status_code == 200
    # Verify the UPDATE query constrains the WHERE clause on bank_id,
    # created_by_user_id, and course_id (not just that those words appear
    # anywhere in the SQL, e.g. in the RETURNING clause).
    query = status_update_pool.last_query
    assert query is not None
    normalized_query = " ".join(query.split())
    assert "WHERE bank_id = $2 AND course_id = $3" in normalized_query
    assert status_update_pool.last_args == ("archived", bank_id, 1, course_id)
    data = response.json()
    assert data["bank_id"] == 1 and data["status"] == "archived"


# Tests for stats fields on create and filter params on list

def test_create_question_bank_includes_stats_fields():
    create_payload = {"course_id": 1, "bank_name": "StatsBank"}
    response = client.post("/api/v1/banks", json=create_payload)
    assert response.status_code == 201
    data = response.json()
    assert data["difficulty"] is None
    assert data["topics"] is None
    assert data["learning_outcomes"] is None


@pytest.mark.parametrize("status", ["active", "archived"])
def test_list_question_banks_filter_by_status_valid(status):
    course_id = 1
    response = client.get(f"/api/v1/banks/{course_id}?status={status}")
    assert response.status_code == 200


@pytest.mark.parametrize("difficulty", ["easy", "medium", "hard"])
def test_list_question_banks_filter_by_difficulty_valid(difficulty):
    course_id = 1
    response = client.get(f"/api/v1/banks/{course_id}?difficulty={difficulty}")
    assert response.status_code == 200


def test_list_question_banks_filter_by_topic_valid():
    course_id = 1
    response = client.get(f"/api/v1/banks/{course_id}?topic=calculus")
    assert response.status_code == 200


def test_list_question_banks_filter_by_learning_outcome_valid():
    course_id = 1
    response = client.get(f"/api/v1/banks/{course_id}?learning_outcome=lo1")
    assert response.status_code == 200


def test_list_question_banks_filter_by_all_params():
    course_id = 1
    response = client.get(
        f"/api/v1/banks/{course_id}?status=active&difficulty=easy&topic=calculus&learning_outcome=lo1"
    )
    assert response.status_code == 200


@pytest.mark.parametrize("difficulty", ["", "invalid", "EASY"])
def test_list_question_banks_filter_by_difficulty_invalid(difficulty):
    course_id = 1
    response = client.get(f"/api/v1/banks/{course_id}?difficulty={difficulty}")
    assert response.status_code == 422


@pytest.mark.parametrize("status", ["", "invalid", "ACTIVE"])
def test_list_question_banks_filter_by_status_invalid(status):
    course_id = 1
    response = client.get(f"/api/v1/banks/{course_id}?status={status}")
    assert response.status_code == 422


# Fake pool with multiple banks that mirrors the real WHERE clause, so tests
# below prove filtering actually excludes non-matching banks (not just that
# the endpoint accepts the query params).
class QuestionBankFakePoolFilter:
    BANKS = [
        {
            "bank_id": 1,
            "course_id": 1,
            "created_by_user_id": 1,
            "bank_name": "Bank1",
            "description": None,
            "status": "active",
            "difficulty": "easy",
            "topics": ["calculus"],
            "learning_outcomes": ["lo1"],
        },
        {
            "bank_id": 2,
            "course_id": 1,
            "created_by_user_id": 1,
            "bank_name": "Bank2",
            "description": None,
            "status": "archived",
            "difficulty": "medium",
            "topics": ["algebra"],
            "learning_outcomes": ["lo2"],
        },
        {
            "bank_id": 3,
            "course_id": 1,
            "created_by_user_id": 1,
            "bank_name": "Bank3",
            "description": None,
            "status": "active",
            "difficulty": "hard",
            "topics": ["calculus", "algebra"],
            "learning_outcomes": ["lo1", "lo2"],
        },
    ]

    async def fetchrow(self, query, *args):
        if "FROM course" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None

    async def fetch(self, _query, *args):
        _course_id, _user_id, status, difficulty, topic, learning_outcome, *_rest = args
        return [
            bank.copy()
            for bank in self.BANKS
            if (status is None or bank["status"] == status)
            and (difficulty is None or bank["difficulty"] == difficulty)
            and (topic is None or topic in bank["topics"])
            and (learning_outcome is None or learning_outcome in bank["learning_outcomes"])
        ]


filterapp = FastAPI()
filter_pool = QuestionBankFakePoolFilter()
filterapp.dependency_overrides[get_db] = lambda: filter_pool
filterapp.include_router(router, prefix="/api/v1")
filterapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}
filterclient = TestClient(filterapp)


def test_list_question_banks_filter_by_status_returns_only_matching():
    response = filterclient.get("/api/v1/banks/1?status=archived")
    assert response.status_code == 200
    data = response.json()
    assert [bank["bank_id"] for bank in data] == [2]


def test_list_question_banks_filter_by_difficulty_returns_only_matching():
    response = filterclient.get("/api/v1/banks/1?difficulty=hard")
    assert response.status_code == 200
    data = response.json()
    assert [bank["bank_id"] for bank in data] == [3]


def test_list_question_banks_filter_by_topic_returns_only_matching():
    response = filterclient.get("/api/v1/banks/1?topic=algebra")
    assert response.status_code == 200
    data = response.json()
    assert {bank["bank_id"] for bank in data} == {2, 3}


def test_list_question_banks_filter_by_learning_outcome_returns_only_matching():
    response = filterclient.get("/api/v1/banks/1?learning_outcome=lo2")
    assert response.status_code == 200
    data = response.json()
    assert {bank["bank_id"] for bank in data} == {2, 3}


def test_list_question_banks_combined_filters_exclude_non_matching():
    response = filterclient.get(
        "/api/v1/banks/1?status=active&difficulty=hard&topic=calculus&learning_outcome=lo1"
    )
    assert response.status_code == 200
    data = response.json()
    # Bank 1 is active/calculus/lo1 but easy, not hard -> excluded.
    # Bank 2 is archived -> excluded.
    # Only bank 3 matches every filter.
    assert [bank["bank_id"] for bank in data] == [3]

class QuestionBankAlreadyArchivedPool:
    def __init__(self):
        self.audit_writes = 0

    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "from course" in query.lower():
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "status": "active",
            }

        if "SELECT bank_id, status" in query:
            return {
                "bank_id": args[0],
                "status": "archived",
            }

        return None

    async def fetchval(self, query, *args):
        if "created_by_user_id FROM question_bank" in query:
            return 1
        if "user_can_access_course" in query:
            return True
        return None

    async def execute(self, query, *_args):
        if "INSERT INTO audit_log" in query:
            self.audit_writes += 1
        return "INSERT 1"



# bank_access.py uses fetchval; attach a shared stub to every pool fake.
for _name, _obj in list(globals().items()):
    if isinstance(_obj, type) and _name.endswith(('Pool', 'Course', 'Offering', 'Empty', 'Update', 'Name', 'Owner', 'Filter')):
        if not hasattr(_obj, 'fetchval'):
            _obj.fetchval = _fake_fetchval
# Also catch explicitly named fakes that do not end with Pool
for _cls in (
    QuestionBankFakePoolArchivedCourse,
    QuestionBankFakePoolArchivedOffering,
    QuestionBankFakePoolMissingOffering,
    QuestionBankFakePoolEmpty,
    QuestionBankFakePoolUpdate,
    QuestionBankFakePoolDuplicateName,
    QuestionBankFakePoolStatusUpdate,
    QuestionBankFakePoolStatusUpdateInvalidCourseOwner,
    QuestionBankFakePoolStatusUpdateInvalidBankOwner,
    QuestionBankFakePoolCrossCourse,
    QuestionBankFakePoolNoCourse,
    QuestionBankFakePoolFilter,
    QuestionBankAlreadyArchivedPool,
):
    if not hasattr(_cls, 'fetchval'):
        _cls.fetchval = _fake_fetchval

already_archived_app = FastAPI()
already_archived_pool = QuestionBankAlreadyArchivedPool()
already_archived_app.dependency_overrides[get_db] = (
    lambda: already_archived_pool
)
already_archived_app.include_router(router, prefix="/api/v1")
already_archived_app.dependency_overrides[require_instructor] = (
    lambda: {"sub": 1, "role": "instructor"}
)
already_archived_client = TestClient(already_archived_app)


def test_delete_question_bank_rejects_already_archived_bank():
    response = already_archived_client.delete(
        "/api/v1/banks/1?course_id=1"
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Question bank is already archived"
    assert already_archived_pool.audit_writes == 0

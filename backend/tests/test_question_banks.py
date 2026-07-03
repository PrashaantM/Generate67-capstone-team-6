import random

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_instructor, get_current_user
from app.database import get_db
from app.routers.question_banks import router


# Mimics asyncpg connection. fetchrow() dispatches on query content since
# verify_course_owner adds a Course lookup before every operation.
class QuestionBankFakePool:
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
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
        if "DELETE" in query:
            return {"bank_id": args[0]}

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
            random.choices("abcdefghijklmnopqrstuvwxyz", k=200)
        ),  # max valid length (200); generated once at collection time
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
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}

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
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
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


updateapp = FastAPI()
update_pool = QuestionBankFakePoolUpdate()
updateapp.dependency_overrides[get_db] = lambda: update_pool
updateapp.include_router(router, prefix="/api/v1")
# "sub" is the JWT subject claim; the route casts it to int as the user_id.
updateapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

updateclient = TestClient(updateapp)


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


def test_delete_question_bank_invalid_bank_id():
    response = client.delete("/api/v1/banks/abc?course_id=1")
    assert response.status_code == 422

# Test for archive_question_bank
class QuestionBankFakePoolStatusUpdate:
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
        return{
            "bank_id":args[1],
            "status":args[0]
        }

status_updateapp = FastAPI()
status_update_pool = QuestionBankFakePoolStatusUpdate()
status_updateapp.dependency_overrides[get_db] = lambda : status_update_pool
status_updateapp.include_router(router, prefix="/api/v1")
status_updateapp.dependency_overrides[require_instructor] = lambda : {"sub": 1, "role": "instructor"}
update_status_client = TestClient(status_updateapp)

@pytest.mark.parametrize("status", [
    "active",
    "archived"
])
def test_archive_question_bank_valid(status):
    bank_id = 1
    course_id = 1
    response = update_status_client.patch(f"/api/v1/banks/{bank_id}/archive?course_id={course_id}", json={"status":status})
    assert response.status_code == 200
    data = response.json()
    assert data["bank_id"] == 1 and data["status"] == status

class QuestionBankFakePoolStatusUpdateInvalidCourseOwner:
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return None
        return{
            "bank_id":args[1],
            "status":args[0]
        }

invalid_status_updateapp = FastAPI()
invalid_status_update_pool = QuestionBankFakePoolStatusUpdateInvalidCourseOwner()
invalid_status_updateapp.dependency_overrides[get_db] = lambda : invalid_status_update_pool
invalid_status_updateapp.include_router(router, prefix="/api/v1")
invalid_status_updateapp.dependency_overrides[require_instructor] = lambda : {"sub": 1, "role": "instructor"}
invalid_update_status_client = TestClient(invalid_status_updateapp)

def test_archive_question_bank_invalid_course_owner():
    bank_id = 1
    course_id = 1
    response = invalid_update_status_client.patch(f"/api/v1/banks/{bank_id}/archive?course_id={course_id}", json={"status":"archived"})
    assert response.status_code == 403

def test_archive_question_bank_invalid_course_id():
    response = update_status_client.patch('/api/v1/banks/1/archive?course_id=abc', json={"status":"archived"})
    assert response.status_code == 422 

class QuestionBankFakePoolStatusUpdateInvalidBankOwner:
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
        return None

invalid_bank_owner_app = FastAPI()
invalid_bank_owner_pool = QuestionBankFakePoolStatusUpdateInvalidBankOwner()
invalid_bank_owner_app.dependency_overrides[get_db] = lambda : invalid_bank_owner_pool
invalid_bank_owner_app.include_router(router, prefix="/api/v1")
invalid_bank_owner_app.dependency_overrides[require_instructor] = lambda : {"sub": 1, "role": "instructor"}
invalid_bank_owner_client = TestClient(invalid_bank_owner_app)

def test_archive_question_bank_invalid_bank_owner():
    bank_id = 1
    course_id = 1
    response = invalid_bank_owner_client.patch(
        f"/api/v1/banks/{bank_id}/archive?course_id={course_id}",
        json={"status": "archived"},
    )
    assert response.status_code == 404


def test_archive_question_bank_invalid_bank_id():
    response = update_status_client.patch('/api/v1/banks/"abc"/archive?course_id=1', json={"status":"archived"})
    assert response.status_code == 422 

def test_archive_question_bank_invalid_status():
    response = update_status_client.patch('/api/v1/banks/1/archive?course_id=1', json={"status":"teststatus"})
    assert response.status_code == 422

# Test for update_question_bank_status
class QuestionBankFakePoolStatusUpdate:
    def __init__(self):
        self.last_query = None
        self.last_args = None

    async def fetchrow(self, query, *args):
        self.last_query = query
        self.last_args = args
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
        return {
            "bank_id": args[1],
            "status": args[0],
        }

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
        if "FROM Course" in query:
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

def test_update_question_bank_status_invalid_course_owner():
    bank_id = 1
    course_id = 1
    response = invalid_update_status_client.patch(
        f"/api/v1/banks/{bank_id}/status?course_id={course_id}", json={"status": "archived"}
    )
    assert response.status_code == 403

def test_update_question_bank_status_invalid_course_id():
    response = update_status_client.patch(
        "/api/v1/banks/1/status?course_id=abc", json={"status": "archived"}
    )
    assert response.status_code == 422

class QuestionBankFakePoolStatusUpdateInvalidBankOwner:
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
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

# Test for update_question_bank_status
class QuestionBankFakePoolStatusUpdate:
    def __init__(self):
        self.last_query = None
        self.last_args = None

    async def fetchrow(self, query, *args):
        self.last_query = query
        self.last_args = args
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
        return {
            "bank_id": args[1],
            "status": args[0],
        }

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
        if "FROM Course" in query:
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

def test_update_question_bank_status_invalid_course_owner():
    bank_id = 1
    course_id = 1
    response = invalid_update_status_client.patch(
        f"/api/v1/banks/{bank_id}/status?course_id={course_id}", json={"status": "archived"}
    )
    assert response.status_code == 403

def test_update_question_bank_status_invalid_course_id():
    response = update_status_client.patch(
        "/api/v1/banks/1/status?course_id=abc", json={"status": "archived"}
    )
    assert response.status_code == 422

class QuestionBankFakePoolStatusUpdateInvalidBankOwner:
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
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
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1]}
        # UPDATE: args = (bank_name, description, status, bank_id, user_id, course_id)
        # DELETE: args = (bank_id, user_id, course_id)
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
    # verify_course_owner's lookup returns None -> raises 403 before any write.
    async def fetchrow(self, query, *args):
        if "FROM Course" in query:
            return None
        return None


nocourseapp = FastAPI()
nocourse_pool = QuestionBankFakePoolNoCourse()
nocourseapp.dependency_overrides[get_db] = lambda: nocourse_pool
nocourseapp.include_router(router, prefix="/api/v1")
nocourseapp.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}

nocourseclient = TestClient(nocourseapp)


def test_create_question_bank_unauthorized_course():
    # Instructor does not own course 999 -> verify_course_owner -> 403.
    create_payload = {"course_id": 999, "bank_name": "TestBank1"}
    response = nocourseclient.post("/api/v1/banks", json=create_payload)
    assert response.status_code == 403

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
    assert "WHERE bank_id = $2 AND created_by_user_id = $3 AND course_id = $4" in normalized_query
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

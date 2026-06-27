import random

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import get_current_user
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
            }
        if "DELETE" in query:
            return {"bank_id": args[0]}

    async def fetch(self, _query, course_id, user_id):
        return [
            {
                "bank_id": 1,
                "course_id": course_id,
                "created_by_user_id": user_id,
                "bank_name": "Bank Name1",
                "description": "This is the test bank name",
                "status": "active",
            }
        ]


app = FastAPI()
fake_pool = QuestionBankFakePool()
app.dependency_overrides[get_db] = lambda: fake_pool
app.include_router(router, prefix="/api/v1")
# "sub" is the JWT subject claim; the route casts it to int as the user_id.
app.dependency_overrides[get_current_user] = lambda: {"sub": 1, "role": "instructor"}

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

    async def fetch(self, _query, _course_id, _user_id):
        return []


emptyapp = FastAPI()
empty_pool = QuestionBankFakePoolEmpty()
emptyapp.dependency_overrides[get_db] = lambda: empty_pool
emptyapp.include_router(router, prefix="/api/v1")
# "sub" is the JWT subject claim; the route casts it to int as the user_id.
emptyapp.dependency_overrides[get_current_user] = lambda: {"sub": 1, "role": "instructor"}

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
        bank_name, description, status, bank_id, user_id = args
        return {
            "bank_id": bank_id,
            "course_id": 1,
            "created_by_user_id": user_id,
            "bank_name": bank_name if bank_name is not None else "Existing Name",
            "description": description,
            "status": status if status is not None else "active",
        }


updateapp = FastAPI()
update_pool = QuestionBankFakePoolUpdate()
updateapp.dependency_overrides[get_db] = lambda: update_pool
updateapp.include_router(router, prefix="/api/v1")
# "sub" is the JWT subject claim; the route casts it to int as the user_id.
updateapp.dependency_overrides[get_current_user] = lambda: {"sub": 1, "role": "instructor"}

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

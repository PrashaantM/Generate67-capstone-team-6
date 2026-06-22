import os

# Docker Compose may set DATABASE_URL/JWT_SECRET_KEY to an empty string.
# app.database reads DATABASE_URL at import time, so set safe dummy values first.
if not os.environ.get("DATABASE_URL"):
    os.environ["DATABASE_URL"] = "postgresql://test:test@localhost:5432/test"

if not os.environ.get("JWT_SECRET_KEY"):
    os.environ["JWT_SECRET_KEY"] = "test-secret-key"

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.questions import router as questions_router
SECRET_KEY = os.environ["JWT_SECRET_KEY"]


def make_instructor_token(user_id: int = 1) -> str:
    return jwt.encode(
        {"sub": str(user_id), "role": "instructor"},
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers(user_id: int = 1) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_instructor_token(user_id)}"}


class FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, traceback):
        return False


class FakeQuestionDB:
    """
    Minimal DB fake for POST /banks/{bank_id}/questions.

    It simulates:
    - ownership check on question_bank
    - question insert
    - question_bank_question link insert
    - answer_option inserts
    """

    def __init__(self, bank_exists: bool = True):
        self.bank_exists = bank_exists
        self.created_options = []

    def transaction(self):
        return FakeTransaction()

    async def fetchrow(self, query, *args):
        if "FROM question_bank" in query:
            if not self.bank_exists:
                return None
            return {"bank_id": args[0]}

        if "INSERT INTO question" in query:
            return {
                "question_id": 10,
                "question_text": args[0],
                "difficulty": args[1],
                "topic": args[2],
                "learning_outcome": args[3],
                "status": args[4],
            }

        if "INSERT INTO answer_option" in query:
            option_row = {
                "answer_option_id": len(self.created_options) + 1,
                "option_text": args[1],
                "default_label": args[2],
                "is_correct": args[3],
            }
            self.created_options.append(option_row)
            return option_row

        return None

    async def execute(self, query, *args):
        return "INSERT 0 1"


def build_test_client(mock_db: FakeQuestionDB) -> TestClient:
    test_app = FastAPI()
    test_app.include_router(questions_router, prefix="/api/v1")

    async def override_get_db():
        yield mock_db

    test_app.dependency_overrides[get_db] = override_get_db

    return TestClient(test_app, raise_server_exceptions=False)


VALID_PAYLOAD = {
    "question_text": "What is 2 + 2?",
    "difficulty": "easy",
    "topic": "Arithmetic",
    "learning_outcome": "Basic addition",
    "status": "active",
    "answer_options": [
        {"option_text": "3"},
        {"option_text": "4"},
        {"option_text": "5"},
        {"option_text": "6"},
    ],
    "correct_option_indices": [1],
}


def test_create_question_returns_created_question_with_answer_options():
    client = build_test_client(FakeQuestionDB())

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 201

    body = response.json()

    assert body["question_id"] == 10
    assert body["bank_id"] == 1
    assert body["question_text"] == "What is 2 + 2?"
    assert body["difficulty"] == "easy"
    assert body["topic"] == "Arithmetic"
    assert body["learning_outcome"] == "Basic addition"
    assert body["status"] == "active"

    assert len(body["answer_options"]) == 4
    assert body["answer_options"][0]["default_label"] == "A"
    assert body["answer_options"][1]["default_label"] == "B"
    assert body["answer_options"][1]["is_correct"] is True
    assert body["answer_options"][0]["is_correct"] is False


def test_create_question_allows_multiple_correct_answers():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "correct_option_indices": [1, 2],
    }

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )

    assert response.status_code == 201

    body = response.json()
    assert body["answer_options"][1]["is_correct"] is True
    assert body["answer_options"][2]["is_correct"] is True


def test_create_question_rejects_missing_question_text():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "question_text": "",
    }

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )

    assert response.status_code == 422


def test_create_question_rejects_missing_answer_options():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "answer_options": [],
    }

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )

    assert response.status_code == 422


def test_create_question_rejects_no_correct_answer():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "correct_option_indices": [],
    }

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )

    assert response.status_code == 422


def test_create_question_rejects_invalid_correct_answer_index():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "correct_option_indices": [99],
    }

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )

    assert response.status_code == 422


def test_create_question_returns_404_when_bank_not_found_or_not_owned():
    client = build_test_client(FakeQuestionDB(bank_exists=False))

    response = client.post(
        "/api/v1/banks/999/questions",
        headers=auth_headers(),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question bank not found"


def test_create_question_requires_instructor_authentication():
    client = build_test_client(FakeQuestionDB())

    response = client.post(
        "/api/v1/banks/1/questions",
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 403


def test_create_question_rejects_blank_question_text():
    client = build_test_client(FakeQuestionDB())
    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json={**VALID_PAYLOAD, "question_text": "   "},
    )
    assert response.status_code == 422


def test_create_question_rejects_blank_option_text():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "answer_options": [
            {"option_text": "   "},
            {"option_text": "4"},
        ],
    }
    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )
    assert response.status_code == 422


def test_create_question_rejects_duplicate_correct_indices():
    client = build_test_client(FakeQuestionDB())
    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json={**VALID_PAYLOAD, "correct_option_indices": [0, 0]},
    )
    assert response.status_code == 422


def test_create_question_rejects_invalid_difficulty():
    client = build_test_client(FakeQuestionDB())

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json={**VALID_PAYLOAD, "difficulty": "extreme"},
    )

    assert response.status_code == 422

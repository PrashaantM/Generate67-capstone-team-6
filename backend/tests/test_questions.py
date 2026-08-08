import os

# Docker Compose may set DATABASE_URL/JWT_SECRET_KEY to an empty string.
# app.database reads DATABASE_URL at import time, so set safe dummy values first.
if not os.environ.get("DATABASE_URL"):
    os.environ["DATABASE_URL"] = "postgresql://test:test@localhost:5432/test"

if not os.environ.get("JWT_SECRET_KEY"):
    os.environ["JWT_SECRET_KEY"] = "test-secret-key"

import pytest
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

    def __init__(self, bank_exists: bool = True, course_archived: bool = False):
        self.bank_exists = bank_exists
        self.course_archived = course_archived
        self.created_options = []
        self.recalculate_stats_calls = []

    def transaction(self):
        return FakeTransaction()

    async def fetchrow(self, query, *args):
        if "FROM question_bank" in query:
            if not self.bank_exists:
                return None
            return {
                "bank_id": args[0],
                "bank_status": "active",
                "course_status": "archived" if self.course_archived else "active",
                "course_id": 1,
            }

        if "INSERT INTO question (" in query:
            return {
                "question_id": 10,
                "question_text": args[0],
                "difficulty": args[1],
                "topic": args[2],
                "learning_outcome": args[3],
                "status": args[4],
                "question_type": args[5] if len(args) > 5 else "mc",
                "general_feedback_correct": args[6] if len(args) > 6 else None,
                "general_feedback_incorrect": args[7] if len(args) > 7 else None,
                "points": args[8] if len(args) > 8 else None,
            }

        if "INSERT INTO answer_option" in query:
            # MC/MA/TF branch: (question_id, option_text, default_label,
            # is_correct, feedback) -- is_displayed/blank_key are SQL
            # literals (TRUE/NULL) for this branch, not placeholders.
            option_row = {
                "answer_option_id": len(self.created_options) + 1,
                "option_text": args[1],
                "default_label": args[2],
                "is_correct": args[3],
                "is_displayed": True,
                "blank_key": None,
                "feedback": args[4] if len(args) > 4 else None,
            }
            self.created_options.append(option_row)
            return option_row

        return None

    async def fetchval(self, query, *args):
        if "user_can_access_course" in query:
            return True
        return None

    async def execute(self, query, *args):
        if "UPDATE question_bank" in query and "SET" in query:
            self.recalculate_stats_calls.append(args[0])
        return "INSERT 0 1"


class FakeQuestionEditDB:
    """Stateful database fake for question update and archive endpoints."""

    def __init__(
        self,
        question_exists: bool = True,
        question_used: bool = False,
        course_archived: bool = False,
    ):
        self.question_exists = question_exists
        self.question_used = question_used
        self.course_status = "archived" if course_archived else "active"
        self.archived = False
        self.options_deleted = False
        self.recalculate_stats_calls = []
        self.question = {
            "question_id": 10,
            "question_text": "What is 2 + 2?",
            "difficulty": "easy",
            "topic": "Arithmetic",
            "learning_outcome": "Basic addition",
            "status": "active",
            "question_type": "mc",
            "course_status": "archived" if course_archived else "active",
            "course_id": 1,
        }
        self.options = [
            {
                "answer_option_id": 1,
                "option_text": "3",
                "default_label": "A",
                "is_correct": False,
                "is_displayed": True,
                "blank_key": None,
            },
            {
                "answer_option_id": 2,
                "option_text": "4",
                "default_label": "B",
                "is_correct": True,
                "is_displayed": True,
                "blank_key": None,
            },
        ]

    def transaction(self):
        return FakeTransaction()

    async def fetchrow(self, query, *args):
        if "FROM question q" in query:
            if not self.question_exists:
                return None

            return {
                **self.question,
                "bank_status": getattr(self, "bank_status", "active"),
                "course_status": getattr(self, "course_status", "active"),
            }

        if "UPDATE question" in query:
            fields = query.split("SET ", 1)[1].split("WHERE", 1)[0].split(",")

            for field, value in zip(fields, args[1:]):
                field_name = field.strip().split(" = ", 1)[0]
                self.question[field_name] = value

            return self.question.copy()

        return None

    async def fetchval(self, query, *args):
        if "user_can_access_course" in query:
            return True
        if "FROM exam_question" in query:
            return self.question_used
        return None

    async def fetch(self, query, *args):
        if "FROM answer_option" in query:
            return [option.copy() for option in self.options]
        return []

    async def execute(self, query, *args):
        if "DELETE FROM answer_option" in query:
            self.options_deleted = True
            self.options = []
            return "DELETE 2"

        if "INSERT INTO answer_option" in query:
            # MC/MA/TF branch: (question_id, option_text, default_label,
            # is_correct, feedback) -- is_displayed/blank_key are SQL
            # literals (TRUE/NULL) for this branch, not placeholders.
            self.options.append(
                {
                    "answer_option_id": len(self.options) + 1,
                    "option_text": args[1],
                    "default_label": args[2],
                    "is_correct": args[3],
                    "is_displayed": True,
                    "blank_key": None,
                    "feedback": args[4] if len(args) > 4 else None,
                }
            )
            return "INSERT 0 1"

        if "SET status = 'archived'" in query:
            self.question["status"] = "archived"
            self.archived = True
            return "UPDATE 1"

        if "UPDATE question_bank" in query and "SET" in query:
            self.recalculate_stats_calls.append(args[0])
            return "UPDATE 1"

        return "UPDATE 1"


class FakeQuestionListDB:
    """Database fake for listing questions in an owned bank."""

    def __init__(self, bank_exists: bool = True, questions=None):
        self.bank_exists = bank_exists
        self.questions = questions if questions is not None else [
            {
                "question_id": 10,
                "question_text": "What is 2 + 2?",
                "difficulty": "easy",
                "topic": "Arithmetic",
                "learning_outcome": "Basic addition",
                "status": "active",
                "question_type": "mc",
            },
            {
                "question_id": 11,
                "question_text": "Archived question",
                "difficulty": "medium",
                "topic": "Arithmetic",
                "learning_outcome": None,
                "status": "archived",
                "question_type": "mc",
            },
        ]
        self.options = {
            10: [
                {
                    "answer_option_id": 1,
                    "option_text": "3",
                    "default_label": "A",
                    "is_correct": False,
                    "is_displayed": True,
                    "blank_key": None,
                },
                {
                    "answer_option_id": 2,
                    "option_text": "4",
                    "default_label": "B",
                    "is_correct": True,
                    "is_displayed": True,
                    "blank_key": None,
                },
            ],
        }

    async def fetchrow(self, query, *args):
        if "FROM question_bank" in query:
            if not self.bank_exists:
                return None
            return {
                "bank_id": args[0],
                "course_id": 1,
                "bank_status": "active",
                "course_status": "active",
                "course_id": 1,
            }

        return None

    async def fetchval(self, query, *args):
        if "user_can_access_course" in query:
            return True
        return None

    async def fetch(self, query, *args):
        if "FROM question q" in query:
            return [
                question.copy()
                for question in self.questions
                if question["status"] != "archived"
            ]

        if "FROM answer_option" in query:
            # Batched: args[0] is the list of question_ids from the page
            # just fetched, not a single id -- return every matching
            # option across all of them, with question_id on each row so
            # the caller can group by it (mirrors the real UNNEST/ANY query).
            return [
                {**option, "question_id": question_id}
                for question_id in args[0]
                for option in self.options.get(question_id, [])
            ]

        return []


def build_test_client(mock_db) -> TestClient:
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


def test_create_question_allows_multiple_correct_answers_for_ma():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "question_type": "ma",
        "correct_option_indices": [1, 2],
    }

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )

    assert response.status_code == 201

    body = response.json()
    assert body["question_type"] == "ma"
    assert body["answer_options"][1]["is_correct"] is True
    assert body["answer_options"][2]["is_correct"] is True


def test_create_question_rejects_multiple_correct_answers_for_mc():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "question_type": "mc",
        "correct_option_indices": [1, 2],
    }

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == (
        "Value error, MC questions require exactly one correct answer"
    )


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
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "question_text"
    assert error["type"] == "string_too_short"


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
    assert response.json()["detail"][0]["msg"] == (
        "Value error, MC/MA/TF questions require at least 2 answer_options"
    )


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
    assert response.json()["detail"][0]["msg"] == (
        "Value error, MC/MA/TF questions require correct_option_indices"
    )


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
    assert response.json()["detail"][0]["msg"] == (
        "Value error, correct_option_indices contains invalid option index"
    )


def test_create_question_returns_404_when_bank_not_found_or_not_owned():
    client = build_test_client(FakeQuestionDB(bank_exists=False))

    response = client.post(
        "/api/v1/banks/999/questions",
        headers=auth_headers(),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question bank not found"


def test_create_question_rejects_archived_course():
    client = build_test_client(FakeQuestionDB(course_archived=True))

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Questions cannot be created under an archived course"
    )


def test_create_question_requires_instructor_authentication():
    client = build_test_client(FakeQuestionDB())

    response = client.post(
        "/api/v1/banks/1/questions",
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authenticated"


def test_create_question_rejects_blank_question_text():
    client = build_test_client(FakeQuestionDB())
    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json={**VALID_PAYLOAD, "question_text": "   "},
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == (
        "Value error, question_text must not be blank"
    )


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
    assert response.json()["detail"][0]["msg"] == (
        "Value error, option_text must not be blank"
    )


def test_create_question_rejects_duplicate_correct_indices():
    client = build_test_client(FakeQuestionDB())
    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json={**VALID_PAYLOAD, "correct_option_indices": [0, 0]},
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == (
        "Value error, correct_option_indices must not contain duplicates"
    )


def test_create_question_rejects_duplicate_answer_option_text():
    client = build_test_client(FakeQuestionDB())
    payload = {
        **VALID_PAYLOAD,
        "answer_options": [
            {"option_text": "Paris"},
            {"option_text": "paris"},
        ],
        "correct_option_indices": [0],
    }
    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=payload,
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == (
        "Value error, Answer options must not contain duplicate text"
    )


def test_create_question_rejects_invalid_difficulty():
    client = build_test_client(FakeQuestionDB())

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json={**VALID_PAYLOAD, "difficulty": "extreme"},
    )

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "difficulty"
    assert error["type"] == "literal_error"


def test_update_question_updates_text_and_metadata():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "question_text": "What is 3 + 3?",
            "difficulty": "medium",
            "topic": "Addition",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["question_text"] == "What is 3 + 3?"
    assert body["difficulty"] == "medium"
    assert body["topic"] == "Addition"
    assert len(body["answer_options"]) == 2


def test_update_question_rejects_archived_course():
    client = build_test_client(FakeQuestionEditDB(course_archived=True))

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"question_text": "What is 3 + 3?"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Questions cannot be modified under an archived course"
    )


def test_archive_question_rejects_archived_course():
    client = build_test_client(FakeQuestionEditDB(course_archived=True))

    response = client.delete(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
    )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Questions cannot be modified under an archived course"
    )


def test_update_question_replaces_options_when_unused():
    mock_db = FakeQuestionEditDB()
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "answer_options": [
                {"option_text": "5"},
                {"option_text": "6"},
                {"option_text": "7"},
            ],
            "correct_option_indices": [1],
        },
    )

    assert response.status_code == 200
    assert mock_db.options_deleted is True

    options = response.json()["answer_options"]
    assert len(options) == 3
    assert options[0]["default_label"] == "A"
    assert options[1]["default_label"] == "B"
    assert options[1]["is_correct"] is True


def test_update_question_rejects_duplicate_answer_option_text():
    mock_db = FakeQuestionEditDB()
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "answer_options": [
                {"option_text": "Paris"},
                {"option_text": "paris"},
            ],
            "correct_option_indices": [0],
        },
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Answer options must not contain duplicate text"


def test_update_question_rejects_option_changes_when_used():
    mock_db = FakeQuestionEditDB(question_used=True)
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "answer_options": [
                {"option_text": "5"},
                {"option_text": "6"},
            ],
            "correct_option_indices": [1],
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Question text and answer options cannot be changed "
        "after a question is used in an exam"
    )
    assert mock_db.options_deleted is False


def test_update_question_rejects_text_changes_when_used():
    mock_db = FakeQuestionEditDB(question_used=True)
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"question_text": "Changed historical question"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Question text and answer options cannot be changed "
        "after a question is used in an exam"
    )
    assert mock_db.question["question_text"] == "What is 2 + 2?"


def test_update_question_rejects_changes_when_archived():
    mock_db = FakeQuestionEditDB()
    mock_db.question["status"] = "archived"
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"status": "active", "topic": "Reactivated"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived questions cannot be modified"
    assert mock_db.question["status"] == "archived"
    assert mock_db.question["topic"] == "Arithmetic"


def test_update_question_returns_404_when_missing_or_not_owned():
    client = build_test_client(FakeQuestionEditDB(question_exists=False))

    response = client.patch(
        "/api/v1/banks/1/questions/999",
        headers=auth_headers(),
        json={"topic": "Algebra"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question not found"


def test_update_question_rejects_empty_payload():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "No fields to update"


def test_update_question_requires_options_and_answers_together():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "answer_options": [
                {"option_text": "5"},
                {"option_text": "6"},
            ]
        },
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == (
        "Value error, answer_options and correct_option_indices must be updated together"
    )


def test_archive_question_updates_status_without_deleting():
    mock_db = FakeQuestionEditDB()
    client = build_test_client(mock_db)

    response = client.delete(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
    )

    assert response.status_code == 204
    assert mock_db.archived is True
    assert mock_db.question["status"] == "archived"


def test_archive_question_returns_404_when_missing_or_not_owned():
    mock_db = FakeQuestionEditDB(question_exists=False)
    client = build_test_client(mock_db)

    response = client.delete(
        "/api/v1/banks/1/questions/999",
        headers=auth_headers(),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question not found"
    assert mock_db.archived is False


def test_question_routes_reject_invalid_question_id():
    client = build_test_client(FakeQuestionEditDB())

    update_response = client.patch(
        "/api/v1/banks/1/questions/not-a-number",
        headers=auth_headers(),
        json={"topic": "Algebra"},
    )
    archive_response = client.delete(
        "/api/v1/banks/1/questions/not-a-number",
        headers=auth_headers(),
    )

    assert update_response.status_code == 422
    assert update_response.json()["detail"][0]["loc"] == ["path", "question_id"]
    assert archive_response.status_code == 422
    assert archive_response.json()["detail"][0]["loc"] == ["path", "question_id"]


def test_update_question_requires_authentication():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        json={"topic": "Algebra"},
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authenticated"


def test_archive_question_requires_authentication():
    client = build_test_client(FakeQuestionEditDB())

    response = client.delete("/api/v1/banks/1/questions/10")

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authenticated"


def test_used_question_allows_metadata_update():
    client = build_test_client(FakeQuestionEditDB(question_used=True))

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"topic": "Algebra"},
    )

    assert response.status_code == 200
    assert response.json()["topic"] == "Algebra"


def test_update_question_rejects_null_question_text():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"question_text": None},
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == "Value error, question_text must not be null"


def test_update_question_rejects_null_difficulty():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"difficulty": None},
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == "Value error, difficulty must not be null"


def test_update_question_rejects_null_option_replacement():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "answer_options": None,
            "correct_option_indices": None,
        },
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == (
        "Value error, answer_options and correct_option_indices must not be null"
    )


def test_update_question_rejects_invalid_and_duplicate_indices():
    client = build_test_client(FakeQuestionEditDB())
    options = [{"option_text": "5"}, {"option_text": "6"}]

    invalid_response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "answer_options": options,
            "correct_option_indices": [5],
        },
    )
    duplicate_response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={
            "answer_options": options,
            "correct_option_indices": [0, 0],
        },
    )

    assert invalid_response.status_code == 422
    assert invalid_response.json()["detail"][0]["msg"] == (
        "Value error, correct_option_indices contains invalid option index"
    )
    assert duplicate_response.status_code == 422
    assert duplicate_response.json()["detail"][0]["msg"] == (
        "Value error, correct_option_indices must not contain duplicates"
    )


def test_archive_question_is_idempotent():
    mock_db = FakeQuestionEditDB()
    mock_db.question["status"] = "archived"
    client = build_test_client(mock_db)

    response = client.delete(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
    )

    assert response.status_code == 204
    assert mock_db.question["status"] == "archived"


def test_list_questions_returns_owned_bank_questions_with_options():
    client = build_test_client(FakeQuestionListDB())

    response = client.get(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
    )

    assert response.status_code == 200

    body = response.json()
    assert len(body) == 1
    assert body[0]["question_id"] == 10
    assert body[0]["bank_id"] == 1
    assert body[0]["topic"] == "Arithmetic"
    assert len(body[0]["answer_options"]) == 2
    assert body[0]["answer_options"][1]["is_correct"] is True


def test_list_questions_excludes_archived_questions():
    client = build_test_client(FakeQuestionListDB())

    response = client.get(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
    )

    assert response.status_code == 200
    assert all(
        question["status"] != "archived"
        for question in response.json()
    )


def test_list_questions_returns_empty_list_for_empty_bank():
    client = build_test_client(FakeQuestionListDB(questions=[]))

    response = client.get(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_list_questions_returns_404_when_bank_missing_or_not_owned():
    client = build_test_client(
        FakeQuestionListDB(bank_exists=False)
    )

    response = client.get(
        "/api/v1/banks/999/questions",
        headers=auth_headers(),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question bank not found"


def test_list_questions_requires_authentication():
    client = build_test_client(FakeQuestionListDB())

    response = client.get("/api/v1/banks/1/questions")

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authenticated"


def test_update_question_updates_status():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"status": "draft"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "draft"


def test_update_question_rejects_invalid_status():
    client = build_test_client(FakeQuestionEditDB())

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"status": "deleted"},
    )

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "status"
    assert error["type"] == "literal_error"


def test_create_question_triggers_stats_recalculation():
    mock_db = FakeQuestionDB()
    client = build_test_client(mock_db)

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 201
    assert mock_db.recalculate_stats_calls == [1]


def test_update_question_metadata_triggers_stats_recalculation():
    mock_db = FakeQuestionEditDB()
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"difficulty": "medium", "topic": "Addition", "learning_outcome": "Adding"},
    )

    assert response.status_code == 200
    assert mock_db.recalculate_stats_calls == [1]


def test_update_question_status_only_triggers_stats_recalculation():
    mock_db = FakeQuestionEditDB()
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"status": "draft"},
    )

    assert response.status_code == 200
    assert mock_db.recalculate_stats_calls == [1]


def test_update_question_status_to_archived_triggers_stats_recalculation():
    mock_db = FakeQuestionEditDB()
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"status": "archived"},
    )

    assert response.status_code == 200
    assert mock_db.recalculate_stats_calls == [1]


def test_archive_question_triggers_stats_recalculation():
    mock_db = FakeQuestionEditDB()
    client = build_test_client(mock_db)

    response = client.delete(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
    )

    assert response.status_code == 204
    assert mock_db.recalculate_stats_calls == [1]


def test_update_question_rejects_archived_parent_bank():
    mock_db = FakeQuestionEditDB()
    mock_db.bank_status = "archived"
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
        json={"topic": "Blocked"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived question banks are read-only"


def test_archive_question_rejects_archived_parent_course():
    mock_db = FakeQuestionEditDB()
    mock_db.course_status = "archived"
    client = build_test_client(mock_db)

    response = client.delete(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(),
    )

    assert response.status_code == 409
    assert "archived course" in response.json()["detail"]


# --- UR2.27: question CRUD gated by can_edit_bank for a shared bank -------
#
# These simulate a caller who is neither the bank's course-member/owner nor
# its creator, and has only a question_bank_share row -- can_edit_bank must
# fall through to that share's permission level.


class FakeSharePermissionDB:
    """Fake DB for a caller whose only access to bank_id is a
    question_bank_share row (no course membership, not the bank creator)."""

    def __init__(self, share_permission=None, course_access=False, bank_owner_id=1):
        self.share_permission = share_permission
        self.course_access = course_access
        self.bank_owner_id = bank_owner_id
        self.question_status = "active"
        self.tags = []

    def transaction(self):
        return FakeTransaction()

    async def fetchrow(self, query, *args):
        if "FROM question q" in query and "question_bank_question" in query:
            # _get_owned_question (update / archive / tag endpoints)
            return {
                "question_id": 10,
                "question_text": "Existing question",
                "difficulty": "easy",
                "topic": "Arithmetic",
                "learning_outcome": "Basic addition",
                "status": self.question_status,
                "bank_status": "active",
                "course_status": "active",
                "course_id": 1,
            }

        if "FROM question_bank qb" in query and "JOIN course c" in query:
            # _get_active_owned_bank (create_question)
            return {
                "bank_id": args[0],
                "bank_status": "active",
                "course_status": "active",
                "course_id": 1,
            }

        if "INSERT INTO question_tag" in query:
            tag = args[1]
            if tag in self.tags:
                return None
            self.tags.append(tag)
            return {"question_tag_id": len(self.tags)}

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
            return {
                "answer_option_id": 1,
                "option_text": args[1],
                "default_label": args[2],
                "is_correct": args[3],
            }

        if "UPDATE question" in query:
            return {
                "question_id": 10,
                "question_text": "Updated by share holder",
                "difficulty": "easy",
                "topic": "Arithmetic",
                "learning_outcome": "Basic addition",
                "status": self.question_status,
            }

        return None

    async def fetchval(self, query, *args):
        if "user_can_access_course" in query:
            return self.course_access
        if "created_by_user_id FROM question_bank" in query:
            return self.bank_owner_id
        if "permission FROM question_bank_share" in query:
            return self.share_permission
        return None

    async def fetch(self, query, *args):
        if "FROM answer_option" in query:
            return [
                {"answer_option_id": 1, "option_text": "3", "default_label": "A", "is_correct": False},
                {"answer_option_id": 2, "option_text": "4", "default_label": "B", "is_correct": True},
            ]
        if "FROM question_tag" in query:
            return [{"tag": tag} for tag in sorted(self.tags)]
        return []

    async def execute(self, query, *args):
        if "SET status = 'archived'" in query:
            self.question_status = "archived"
        return "OK"


@pytest.mark.parametrize("permission", ["edit"])
def test_edit_or_manage_share_holder_can_create_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(user_id=2),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 201


@pytest.mark.parametrize("permission", ["edit"])
def test_edit_or_manage_share_holder_can_update_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(user_id=2),
        json={"question_text": "Updated by share holder"},
    )

    assert response.status_code == 200


@pytest.mark.parametrize("permission", ["edit"])
def test_edit_or_manage_share_holder_can_archive_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.delete(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(user_id=2),
    )

    assert response.status_code == 204


@pytest.mark.parametrize("permission", ["edit"])
def test_edit_or_manage_share_holder_can_tag_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.post(
        "/api/v1/banks/1/questions/10/tags",
        headers=auth_headers(user_id=2),
        json={"tag": "review"},
    )

    assert response.status_code == 201
    assert "review" in response.json()


@pytest.mark.parametrize("permission", ["view"])
def test_view_or_copy_share_holder_cannot_create_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.post(
        "/api/v1/banks/1/questions",
        headers=auth_headers(user_id=2),
        json=VALID_PAYLOAD,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question bank not found"


@pytest.mark.parametrize("permission", ["view"])
def test_view_or_copy_share_holder_cannot_update_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(user_id=2),
        json={"question_text": "Should be denied"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question not found"


@pytest.mark.parametrize("permission", ["view"])
def test_view_or_copy_share_holder_cannot_archive_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.delete(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(user_id=2),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question not found"


@pytest.mark.parametrize("permission", ["view"])
def test_view_or_copy_share_holder_cannot_tag_question(permission):
    mock_db = FakeSharePermissionDB(share_permission=permission)
    client = build_test_client(mock_db)

    response = client.post(
        "/api/v1/banks/1/questions/10/tags",
        headers=auth_headers(user_id=2),
        json={"tag": "review"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question not found"


def test_share_holder_with_no_permission_row_is_denied():
    mock_db = FakeSharePermissionDB(share_permission=None)
    client = build_test_client(mock_db)

    response = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(user_id=2),
        json={"question_text": "Should be denied"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question not found"


def test_edit_access_is_revoked_immediately_on_the_same_db_state():
    """Simulates revocation: the same caller loses access the moment their
    question_bank_share row's permission no longer resolves to edit/manage."""
    mock_db = FakeSharePermissionDB(share_permission="edit")
    client = build_test_client(mock_db)

    granted = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(user_id=2),
        json={"question_text": "While shared"},
    )
    assert granted.status_code == 200

    mock_db.share_permission = None

    revoked = client.patch(
        "/api/v1/banks/1/questions/10",
        headers=auth_headers(user_id=2),
        json={"question_text": "After revocation"},
    )
    assert revoked.status_code == 404
    assert revoked.json()["detail"] == "Question not found"

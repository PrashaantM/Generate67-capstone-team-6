import os

if not os.environ.get("DATABASE_URL"):
    os.environ["DATABASE_URL"] = "postgresql://test:test@localhost:5432/test"

if not os.environ.get("JWT_SECRET_KEY"):
    os.environ["JWT_SECRET_KEY"] = "test-secret-key"

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.exam_questions import router as exam_questions_router


SECRET_KEY = os.environ["JWT_SECRET_KEY"]


def make_token(user_id: int = 1, role: str = "instructor") -> str:
    return jwt.encode(
        {"sub": str(user_id), "role": role},
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers(user_id: int = 1, role: str = "instructor") -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user_id, role)}"}


class FakeAvailableQuestionsDB:
    def __init__(
        self,
        *,
        exam_exists: bool = True,
        exam_owner_id: int = 1,
        rows=None,
    ):
        self.exam_exists = exam_exists
        self.exam_owner_id = exam_owner_id
        self.rows = rows if rows is not None else [
            {
                "question_id": 12,
                "bank_id": 3,
                "bank_name": "COSC 121 Midterm Bank",
                "question_text": "What is a loop?",
                "difficulty": "easy",
                "topic": "loops",
                "learning_outcome": "Understand iteration",
                "status": "active",
                "option_count": 4,
            }
        ]
        self.fetch_queries = []
        self.fetch_args = []

    async def fetchrow(self, query, *args):
        if "FROM exam" in query:
            if not self.exam_exists:
                return None

            return {
                "exam_id": args[0],
                "created_by_user_id": self.exam_owner_id,
            }

        return None

    async def fetch(self, query, *args):
        self.fetch_queries.append(query)
        self.fetch_args.append(args)

        if "JOIN course_offering" in query:
            return [row.copy() for row in self.rows]

        return []


def build_test_client(mock_db) -> TestClient:
    test_app = FastAPI()
    test_app.include_router(exam_questions_router, prefix="/api/v1")

    async def override_get_db():
        yield mock_db

    test_app.dependency_overrides[get_db] = override_get_db

    return TestClient(test_app, raise_server_exceptions=False)


def test_instructor_can_list_available_questions_for_owned_exam():
    client = build_test_client(FakeAvailableQuestionsDB())

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200

    body = response.json()

    assert body == [
        {
            "question_id": 12,
            "bank_id": 3,
            "bank_name": "COSC 121 Midterm Bank",
            "question_text": "What is a loop?",
            "difficulty": "easy",
            "topic": "loops",
            "learning_outcome": "Understand iteration",
            "status": "active",
            "option_count": 4,
        }
    ]


def test_available_questions_returns_empty_list_when_none_exist():
    client = build_test_client(FakeAvailableQuestionsDB(rows=[]))

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_available_questions_response_contains_frontend_metadata():
    client = build_test_client(FakeAvailableQuestionsDB())

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200

    question = response.json()[0]

    assert question["question_id"] == 12
    assert question["bank_id"] == 3
    assert question["bank_name"] == "COSC 121 Midterm Bank"
    assert question["question_text"] == "What is a loop?"
    assert question["difficulty"] == "easy"
    assert question["topic"] == "loops"
    assert question["learning_outcome"] == "Understand iteration"
    assert question["status"] == "active"
    assert question["option_count"] == 4


def test_available_questions_returns_404_when_exam_not_found():
    client = build_test_client(FakeAvailableQuestionsDB(exam_exists=False))

    response = client.get(
        "/api/v1/exams/999/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_instructor_cannot_access_another_instructors_exam():
    client = build_test_client(FakeAvailableQuestionsDB(exam_owner_id=2))

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Resource not found"


def test_unauthenticated_user_cannot_access_available_questions():
    client = build_test_client(FakeAvailableQuestionsDB())

    response = client.get("/api/v1/exams/1/available-questions")

    assert response.status_code == 403


def test_admin_cannot_access_available_questions():
    client = build_test_client(FakeAvailableQuestionsDB())

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1, role="admin"),
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Invalid role"


def test_non_instructor_cannot_access_available_questions():
    client = build_test_client(FakeAvailableQuestionsDB())

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1, role="student"),
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Invalid role"


def test_available_questions_query_is_limited_to_exam_course():
    db = FakeAvailableQuestionsDB()
    client = build_test_client(db)

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200

    query = db.fetch_queries[0]

    assert "JOIN course_offering co" in query
    assert "ON co.offering_id = e.offering_id" in query
    assert "JOIN question_bank qb" in query
    assert "ON qb.course_id = co.course_id" in query


def test_available_questions_query_excludes_archived_questions_and_banks():
    db = FakeAvailableQuestionsDB()
    client = build_test_client(db)

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200

    query = db.fetch_queries[0]

    assert "qb.status = 'active'" in query
    assert "q.status = 'active'" in query


def test_available_questions_query_is_limited_to_owned_exam_and_banks():
    db = FakeAvailableQuestionsDB()
    client = build_test_client(db)

    response = client.get(
        "/api/v1/exams/1/available-questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200

    query = db.fetch_queries[0]
    args = db.fetch_args[0]

    assert "e.exam_id = $1" in query
    assert "e.created_by_user_id = $2" in query
    assert "qb.created_by_user_id = $2" in query
    assert args == (1, 1)

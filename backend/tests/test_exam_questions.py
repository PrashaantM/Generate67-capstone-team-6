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
                "usage_count": 2,
            }
        ]
        self.fetch_queries = []
        self.fetch_args = []

    async def fetchrow(self, query, *args):
        if (
            "FROM exam e" in query
            and "user_can_access_course(c.course_id" in query
            and "exam_question" not in query
        ):
            if not self.exam_exists:
                return None
            if len(args) > 1 and int(args[1]) != int(self.exam_owner_id):
                return None

            return {
                "exam_id": args[0],
                "offering_id": 1,
                "created_by_user_id": self.exam_owner_id,
                "status": "draft",
                "course_id": 1,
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
            "question_type": "mc",
            "option_count": 4,
            "usage_count": 2,
            "points": None,
            "labels": [],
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
    assert question["usage_count"] == 2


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
    assert response.json()["detail"] == "Exam not found"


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
    assert "user_can_access_course(co.course_id, $2)" in query
    assert "user_can_access_course(qb.course_id, $2)" in query
    assert args == (1, 1)


class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, traceback):
        return False


class FakeExamQuestionMutationDB:
    def transaction(self):
        return _FakeTransaction()

    def __init__(
        self,
        *,
        exam_exists: bool = True,
        exam_owner_id: int = 1,
        exam_status: str = "draft",
        eligible_question_ids=None,
        existing_exam_questions=None,
        delete_returns_row: bool = True,
        question_points=None,
        question_blank_counts=None,
    ):
        self.exam_exists = exam_exists
        self.exam_owner_id = exam_owner_id
        self.exam_status = exam_status
        self.eligible_question_ids = (
            set(eligible_question_ids)
            if eligible_question_ids is not None
            else {12, 18}
        )
        # Maps question_id -> points, for bulk-add's marks fallback when a
        # question payload omits marks. Defaults to no points set (None),
        # matching a question that was never imported with a Points: value.
        self.question_points = question_points or {}
        # Maps question_id -> number of blanks, for the same fallback. Every
        # type other than fill in the blank reports 0, which is the default.
        self.question_blank_counts = question_blank_counts or {}
        self.exam_questions = (
            list(existing_exam_questions)
            if existing_exam_questions is not None
            else []
        )
        self.delete_returns_row = delete_returns_row
        self.next_exam_question_id = 100
        self.fetch_queries = []
        self.fetch_args = []
        self.fetchrow_queries = []
        self.fetchrow_args = []

    async def execute(self, query, *args):
        # audit_log writes use execute; mutation fakes only need a no-op.
        return "INSERT 0 1"

    def _attached_response_row(self, row):
        question_id = row["question_id"]
        metadata = {
            12: {
                "question_text": "What is a loop?",
                "difficulty": "easy",
                "topic": "loops",
                "learning_outcome": "Understand iteration",
                "status": "active",
                "bank_id": 3,
                "bank_name": "COSC 121 Midterm Bank",
            },
            18: {
                "question_text": "What is recursion?",
                "difficulty": "medium",
                "topic": "recursion",
                "learning_outcome": "Understand recursive functions",
                "status": "active",
                "bank_id": 4,
                "bank_name": "COSC 121 Final Bank",
            },
        }.get(
            question_id,
            {
                "question_text": f"Question {question_id}",
                "difficulty": "easy",
                "topic": "general",
                "learning_outcome": "General outcome",
                "status": "active",
                "bank_id": 3,
                "bank_name": "COSC 121 Midterm Bank",
            },
        )

        return {
            "exam_question_id": row["exam_question_id"],
            "exam_id": row["exam_id"],
            "question_id": question_id,
            "question_number": row["question_number"],
            "marks": float(row["marks"]),
            "is_mandatory": bool(row.get("is_mandatory", False)),
            "is_excluded": bool(row.get("is_excluded", False)),
            "is_user_excluded": bool(row.get("is_user_excluded", False)),
            "grading_mode": row.get("grading_mode", "all_or_nothing"),
            "answer_options": row.get("answer_options", []),
            **metadata,
        }

    async def fetchrow(self, query, *args):
        self.fetchrow_queries.append(query)
        self.fetchrow_args.append(args)

        if "DELETE FROM exam_question" in query:
            if not self.delete_returns_row:
                return None

            exam_id = args[0]
            exam_question_id = args[1]
            for index, row in enumerate(self.exam_questions):
                if (
                    row["exam_id"] == exam_id
                    and row["exam_question_id"] == exam_question_id
                ):
                    self.exam_questions.pop(index)
                    return {"exam_question_id": exam_question_id}

            return None

        if "SELECT exam_question_id" in query and "question_number = $2" in query:
            exam_id = args[0]
            question_number = args[1]
            exam_question_id = args[2]

            for row in self.exam_questions:
                if (
                    row["exam_id"] == exam_id
                    and row["question_number"] == question_number
                    and row["exam_question_id"] != exam_question_id
                ):
                    return {"exam_question_id": row["exam_question_id"]}

            return None

        if "UPDATE exam_question eq" in query and "SET" in query:
            exam_id = args[0]
            exam_question_id = args[1]
            question_number = args[3]
            marks = args[4]
            is_mandatory = args[5] if len(args) > 5 else None
            is_excluded = args[6] if len(args) > 6 else None
            grading_mode = args[7] if len(args) > 7 else None
            is_user_excluded = args[8] if len(args) > 8 else None

            for row in self.exam_questions:
                if (
                    row["exam_id"] == exam_id
                    and row["exam_question_id"] == exam_question_id
                ):
                    if question_number is not None:
                        row["question_number"] = question_number
                    if marks is not None:
                        row["marks"] = marks
                    if is_mandatory is not None:
                        row["is_mandatory"] = is_mandatory
                    if is_excluded is not None:
                        row["is_excluded"] = is_excluded
                    if grading_mode is not None:
                        row["grading_mode"] = grading_mode
                    if is_user_excluded is not None:
                        row["is_user_excluded"] = is_user_excluded
                    return {"exam_question_id": exam_question_id}

            return None

        if "INSERT INTO exam_question" in query:
            row = {
                "exam_question_id": self.next_exam_question_id,
                "exam_id": args[0],
                "question_id": args[1],
                "question_number": args[2],
                "marks": args[3],
                "is_mandatory": args[4] if len(args) > 4 else False,
            }
            self.next_exam_question_id += 1
            self.exam_questions.append(row)
            return {"exam_question_id": row["exam_question_id"]}

        if (
            "FROM exam e" in query
            and "user_can_access_course(c.course_id" in query
            and "exam_question" not in query
            and "exam_question_pool" not in query
        ):
            if not self.exam_exists:
                return None
            if len(args) > 1 and int(args[1]) != int(self.exam_owner_id):
                return None

            return {
                "exam_id": args[0],
                "offering_id": 7,
                "created_by_user_id": self.exam_owner_id,
                "status": self.exam_status,
                "course_id": 1,
            }

        return None

    async def fetch(self, query, *args):
        self.fetch_queries.append(query)
        self.fetch_args.append(args)

        if "COUNT(ao.answer_option_id)" in query:
            return []

        if "AS blank_count" in query:
            requested_question_ids = set(args[1])
            return [
                {
                    "question_id": question_id,
                    "points": self.question_points.get(question_id),
                    "difficulty": "easy",
                    "blank_count": self.question_blank_counts.get(question_id, 0),
                }
                for question_id in sorted(
                    requested_question_ids & self.eligible_question_ids
                )
            ]

        if "SELECT question_id, question_number" in query:
            requested_question_ids = set(args[1])
            requested_question_numbers = set(args[2])

            return [
                {
                    "question_id": row["question_id"],
                    "question_number": row["question_number"],
                }
                for row in self.exam_questions
                if row["exam_id"] == args[0]
                and (
                    row["question_id"] in requested_question_ids
                    or row["question_number"] in requested_question_numbers
                )
            ]

        if "SELECT eq.exam_question_id" in query and "eq.exam_question_id = ANY" in query:
            exam_id = args[0]
            exam_question_ids = set(args[2])

            return [
                {"exam_question_id": row["exam_question_id"]}
                for row in self.exam_questions
                if row["exam_id"] == exam_id
                and row["exam_question_id"] in exam_question_ids
            ]

        if "SELECT exam_question_id" in query and "question_number = ANY" in query:
            exam_id = args[0]
            question_numbers = set(args[1])
            exam_question_ids = set(args[2])

            return [
                {"exam_question_id": row["exam_question_id"]}
                for row in self.exam_questions
                if row["exam_id"] == exam_id
                and row["question_number"] in question_numbers
                and row["exam_question_id"] not in exam_question_ids
            ]

        if "UPDATE exam_question eq" in query and "SET question_number = -eq.exam_question_id" in query:
            exam_id = args[0]
            exam_question_ids = set(args[-1])

            for row in self.exam_questions:
                if (
                    row["exam_id"] == exam_id
                    and row["exam_question_id"] in exam_question_ids
                ):
                    row["question_number"] = -row["exam_question_id"]

            return [
                {"exam_question_id": exam_question_id}
                for exam_question_id in exam_question_ids
            ]

        if "UPDATE exam_question eq" in query and "CASE eq.exam_question_id" in query:
            import re

            exam_id = args[0]
            updates = {}

            for exam_question_id_index, question_number_index in re.findall(
                r"WHEN \$(\d+) THEN \$(\d+)",
                query,
            ):
                exam_question_id = args[int(exam_question_id_index) - 1]
                question_number = args[int(question_number_index) - 1]
                updates[exam_question_id] = question_number

            for row in self.exam_questions:
                if (
                    row["exam_id"] == exam_id
                    and row["exam_question_id"] in updates
                ):
                    row["question_number"] = updates[row["exam_question_id"]]

            return [
                {"exam_question_id": exam_question_id}
                for exam_question_id in updates
            ]

        if "SELECT DISTINCT ON (eq.exam_question_id)" in query:
            exam_id = args[0]
            exam_question_ids = None

            # _fetch_exam_question_rows passes either [exam_id] or
            # [exam_id, exam_question_ids:list]. A bare int here matches the
            # asyncpg failure mode of ANY($2::int[]) receiving a scalar.
            if len(args) >= 2:
                if not isinstance(args[1], (list, tuple)):
                    raise TypeError(
                        "exam_question_ids must be a list for ANY($2::int[]); "
                        f"got {type(args[1]).__name__}"
                    )
                exam_question_ids = set(args[1])

            rows = []
            for row in self.exam_questions:
                if row["exam_id"] != exam_id:
                    continue

                if (
                    exam_question_ids is not None
                    and row["exam_question_id"] not in exam_question_ids
                ):
                    continue

                rows.append(self._attached_response_row(row))

            return sorted(rows, key=lambda row: row["question_number"])

        return []


def test_instructor_can_list_questions_attached_to_owned_exam():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.get(
        "/api/v1/exams/5/questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200
    assert response.json() == [
        {
            "exam_question_id": 10,
            "exam_id": 5,
            "question_id": 12,
            "question_number": 1,
            "marks": 2.0,
            "is_mandatory": False,
            "is_excluded": False,
            "is_user_excluded": False,
            "grading_mode": "all_or_nothing",
            "question_text": "What is a loop?",
            "difficulty": "easy",
            "topic": "loops",
            "learning_outcome": "Understand iteration",
            "status": "active",
            "question_type": "mc",
            "blank_keys": [],
            "bank_id": 3,
            "bank_name": "COSC 121 Midterm Bank",
            "answer_options": [],
            "labels": [],
        }
    ]
    attached_query = next(
        query
        for query in db.fetch_queries
        if "SELECT DISTINCT ON (eq.exam_question_id)" in query
    )
    assert "WHERE qbq.question_id = q.question_id" in attached_query


def test_empty_exam_returns_empty_attached_question_list():
    client = build_test_client(FakeExamQuestionMutationDB(existing_exam_questions=[]))

    response = client.get(
        "/api/v1/exams/5/questions",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_instructor_can_bulk_add_valid_questions_to_draft_exam():
    db = FakeExamQuestionMutationDB(eligible_question_ids={12, 18})
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1, "marks": 2},
                {"question_id": 18, "question_number": 2, "marks": 3},
            ]
        },
    )

    assert response.status_code == 201

    body = response.json()
    assert [row["question_id"] for row in body] == [12, 18]
    assert [row["question_number"] for row in body] == [1, 2]
    assert [row["marks"] for row in body] == [2.0, 3.0]
    assert body[0]["bank_name"] == "COSC 121 Midterm Bank"
    assert body[1]["bank_name"] == "COSC 121 Final Bank"


def test_bulk_add_falls_back_to_question_points_when_marks_omitted():
    db = FakeExamQuestionMutationDB(
        eligible_question_ids={12, 18}, question_points={12: 5}
    )
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1},
                {"question_id": 18, "question_number": 2, "marks": 3},
            ]
        },
    )

    assert response.status_code == 201
    body = response.json()
    # Question 12 has no explicit marks but has points=5 -- that wins over
    # the difficulty default. Question 18 has an explicit marks=3, which is
    # used as-is regardless of its (unset) points.
    assert [row["marks"] for row in body] == [5.0, 3.0]


def test_bulk_add_falls_back_to_difficulty_default_when_no_marks_or_points():
    db = FakeExamQuestionMutationDB(eligible_question_ids={12, 18})
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1},
            ]
        },
    )

    assert response.status_code == 201
    body = response.json()
    # No marks and no points -- falls all the way back to the difficulty
    # default (the fake always reports "easy" -> 1).
    assert body[0]["marks"] == 1.0


def test_bulk_add_scales_difficulty_default_by_cloze_blank_count():
    db = FakeExamQuestionMutationDB(
        eligible_question_ids={12, 18},
        question_points={18: 5},
        question_blank_counts={12: 4, 18: 4},
    )
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1},
                {"question_id": 18, "question_number": 2},
            ]
        },
    )

    assert response.status_code == 201
    body = response.json()
    # Question 12 is a four-blank cloze with nothing set, so the "easy" -> 1
    # default is scaled to 4. Question 18 has the same four blanks but carries
    # points=5, which is a total the instructor already chose and is left at 5
    # rather than being multiplied into 20.
    assert [row["marks"] for row in body] == [4.0, 5.0]


def test_cannot_add_question_from_another_course_bank():
    db = FakeExamQuestionMutationDB(eligible_question_ids={12})
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 99, "question_number": 1, "marks": 2},
            ]
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "One or more questions are not eligible for this exam"


def test_cannot_add_archived_question():
    db = FakeExamQuestionMutationDB(eligible_question_ids=set())
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1, "marks": 2},
            ]
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "One or more questions are not eligible for this exam"


def test_cannot_add_duplicate_questions_in_same_payload():
    client = build_test_client(FakeExamQuestionMutationDB())

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1, "marks": 2},
                {"question_id": 12, "question_number": 2, "marks": 3},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Duplicate question_id values are not allowed"


def test_cannot_use_duplicate_question_numbers_in_same_payload():
    client = build_test_client(FakeExamQuestionMutationDB())

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1, "marks": 2},
                {"question_id": 18, "question_number": 1, "marks": 3},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Duplicate question_number values are not allowed"


def test_cannot_add_question_already_attached_to_exam():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 2, "marks": 3},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "One or more questions are already attached to this exam"


def test_cannot_use_question_number_already_used_in_exam():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 18, "question_number": 1, "marks": 3},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "One or more question numbers are already used in this exam"


def test_cannot_use_zero_or_negative_marks():
    client = build_test_client(FakeExamQuestionMutationDB())

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1, "marks": 0},
            ]
        },
    )

    assert response.status_code == 422




def test_bulk_add_can_mark_question_as_mandatory():
    db = FakeExamQuestionMutationDB(eligible_question_ids={12})
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {
                    "question_id": 12,
                    "question_number": 1,
                    "marks": 2,
                    "is_mandatory": True,
                },
            ]
        },
    )

    assert response.status_code == 201
    assert response.json()[0]["is_mandatory"] is True
    assert db.exam_questions[0]["is_mandatory"] is True


def test_instructor_can_update_exam_question_mandatory_status():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
                "is_mandatory": False,
                "is_excluded": False,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"is_mandatory": True},
    )

    assert response.status_code == 200
    assert response.json()["exam_question_id"] == 10
    assert response.json()["is_mandatory"] is True
    assert response.json()["marks"] == 2.0
    assert response.json()["question_number"] == 1
    assert db.exam_questions[0]["is_mandatory"] is True


def test_user_exclusion_forces_excluded_and_clears_mandatory():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
                "is_mandatory": True,
                "is_excluded": False,
                "is_user_excluded": False,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"is_user_excluded": True},
    )

    assert response.status_code == 200
    assert response.json()["is_user_excluded"] is True
    assert response.json()["is_excluded"] is True
    assert response.json()["is_mandatory"] is False
    assert db.exam_questions[0]["is_user_excluded"] is True
    assert db.exam_questions[0]["is_excluded"] is True
    assert db.exam_questions[0]["is_mandatory"] is False


def test_instructor_can_update_marks_number_and_mandatory_status():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
                "is_mandatory": False,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"question_number": 3, "marks": 5, "is_mandatory": True},
    )

    assert response.status_code == 200
    assert response.json()["question_number"] == 3
    assert response.json()["marks"] == 5.0
    assert response.json()["is_mandatory"] is True


def test_cannot_modify_another_instructors_exam():
    client = build_test_client(FakeExamQuestionMutationDB(exam_owner_id=2))

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1, "marks": 2},
            ]
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_cannot_bulk_add_to_non_draft_exam():
    client = build_test_client(FakeExamQuestionMutationDB(exam_status="ready"))

    response = client.post(
        "/api/v1/exams/5/questions/bulk",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"question_id": 12, "question_number": 1, "marks": 2},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_instructor_can_update_exam_question_marks():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"marks": 4},
    )

    assert response.status_code == 200
    assert response.json()["exam_question_id"] == 10
    assert response.json()["marks"] == 4.0
    assert response.json()["question_number"] == 1
    assert db.exam_questions[0]["marks"] == 4


def test_instructor_can_update_exam_question_number():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"question_number": 3},
    )

    assert response.status_code == 200
    assert response.json()["exam_question_id"] == 10
    assert response.json()["question_number"] == 3
    assert response.json()["marks"] == 2.0
    assert db.exam_questions[0]["question_number"] == 3


def test_instructor_can_update_exam_question_marks_and_number():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"question_number": 4, "marks": 5},
    )

    assert response.status_code == 200
    assert response.json()["question_number"] == 4
    assert response.json()["marks"] == 5.0


def test_cannot_update_exam_question_with_empty_payload():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={},
    )

    assert response.status_code == 422
    assert response.json()["detail"] == (
        "At least one of question_number, marks, is_mandatory, is_excluded, "
        "is_user_excluded, or grading_mode is required"
    )


def test_cannot_update_exam_question_to_duplicate_number():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            },
            {
                "exam_question_id": 11,
                "exam_id": 5,
                "question_id": 18,
                "question_number": 2,
                "marks": 3,
            },
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"question_number": 2},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Question number is already used in this exam"


def test_update_exam_question_returns_404_when_not_found():
    client = build_test_client(
        FakeExamQuestionMutationDB(existing_exam_questions=[])
    )

    response = client.patch(
        "/api/v1/exams/5/questions/999",
        headers=auth_headers(user_id=1),
        json={"marks": 4},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam question not found"


def test_cannot_update_exam_question_on_non_draft_exam():
    client = build_test_client(
        FakeExamQuestionMutationDB(
            exam_status="ready",
            existing_exam_questions=[
                {
                    "exam_question_id": 10,
                    "exam_id": 5,
                    "question_id": 12,
                    "question_number": 1,
                    "marks": 2,
                }
            ],
        )
    )

    response = client.patch(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
        json={"marks": 4},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_instructor_can_reorder_exam_questions():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            },
            {
                "exam_question_id": 11,
                "exam_id": 5,
                "question_id": 18,
                "question_number": 2,
                "marks": 3,
            },
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/reorder",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"exam_question_id": 10, "question_number": 2},
                {"exam_question_id": 11, "question_number": 1},
            ]
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert [row["exam_question_id"] for row in body] == [11, 10]
    assert [row["question_number"] for row in body] == [1, 2]

    # Response fetch must not pass a scalar (e.g. instructor_id) as the
    # optional exam_question_ids list — that breaks asyncpg ANY($2::int[]).
    response_fetch_args = [
        args
        for query, args in zip(db.fetch_queries, db.fetch_args)
        if "SELECT DISTINCT ON (eq.exam_question_id)" in query
    ]
    assert response_fetch_args, "expected reorder to refetch exam questions"
    assert len(response_fetch_args[-1]) == 1
    assert response_fetch_args[-1][0] == 5


def test_cannot_reorder_with_duplicate_exam_question_ids():
    client = build_test_client(FakeExamQuestionMutationDB())

    response = client.patch(
        "/api/v1/exams/5/questions/reorder",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"exam_question_id": 10, "question_number": 1},
                {"exam_question_id": 10, "question_number": 2},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Duplicate exam_question_id values are not allowed"


def test_cannot_reorder_with_duplicate_question_numbers():
    client = build_test_client(FakeExamQuestionMutationDB())

    response = client.patch(
        "/api/v1/exams/5/questions/reorder",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"exam_question_id": 10, "question_number": 1},
                {"exam_question_id": 11, "question_number": 1},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Duplicate question_number values are not allowed"


def test_reorder_returns_404_when_exam_question_missing():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/reorder",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"exam_question_id": 10, "question_number": 2},
                {"exam_question_id": 999, "question_number": 1},
            ]
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "One or more exam questions were not found"


def test_cannot_reorder_to_number_used_outside_payload():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            },
            {
                "exam_question_id": 11,
                "exam_id": 5,
                "question_id": 18,
                "question_number": 2,
                "marks": 3,
            },
        ]
    )
    client = build_test_client(db)

    response = client.patch(
        "/api/v1/exams/5/questions/reorder",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"exam_question_id": 10, "question_number": 2},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "One or more question numbers are already used in this exam"


def test_cannot_reorder_non_draft_exam():
    client = build_test_client(
        FakeExamQuestionMutationDB(
            exam_status="ready",
            existing_exam_questions=[
                {
                    "exam_question_id": 10,
                    "exam_id": 5,
                    "question_id": 12,
                    "question_number": 1,
                    "marks": 2,
                }
            ],
        )
    )

    response = client.patch(
        "/api/v1/exams/5/questions/reorder",
        headers=auth_headers(user_id=1),
        json={
            "questions": [
                {"exam_question_id": 10, "question_number": 2},
            ]
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_instructor_can_remove_attached_question_from_draft_exam():
    db = FakeExamQuestionMutationDB(
        existing_exam_questions=[
            {
                "exam_question_id": 10,
                "exam_id": 5,
                "question_id": 12,
                "question_number": 1,
                "marks": 2,
            }
        ]
    )
    client = build_test_client(db)

    response = client.delete(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 204
    assert db.exam_questions == []


def test_cannot_remove_another_instructors_exam_question():
    client = build_test_client(FakeExamQuestionMutationDB(exam_owner_id=2))

    response = client.delete(
        "/api/v1/exams/5/questions/10",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_remove_returns_404_when_exam_question_not_found():
    client = build_test_client(FakeExamQuestionMutationDB(delete_returns_row=False))

    response = client.delete(
        "/api/v1/exams/5/questions/999",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam question not found"


class FakeExamConstructionConfigDB:
    def __init__(
        self,
        *,
        exam_exists: bool = True,
        exam_owner_id: int = 1,
        exam_status: str = "draft",
        config=None,
    ):
        self.exam_exists = exam_exists
        self.exam_owner_id = exam_owner_id
        self.exam_status = exam_status
        self.config = config
        self.fetchrow_queries = []
        self.fetchrow_args = []
        self.execute_queries = []
        self.execute_args = []

    async def fetchrow(self, query, *args):
        self.fetchrow_queries.append(query)
        self.fetchrow_args.append(args)

        if "FROM exam_construction_config" in query:
            return self.config

        if "INSERT INTO exam_construction_config" in query:
            self.config = {
                "exam_id": args[0],
                "number_of_versions": args[1],
                "questions_per_exam": args[2],
                "shuffle_questions": args[3],
                "shuffle_answers": args[4],
                "shuffle_strategy": args[5],
                "randomization_seed": args[6],
                "difficulty_distribution": args[7],
                "updated_at": "2026-07-05T10:00:00",
            }
            return self.config

        if (
            "FROM exam e" in query
            and "user_can_access_course(c.course_id" in query
            and "exam_question" not in query
            and "exam_question_pool" not in query
        ):
            if not self.exam_exists:
                return None
            if len(args) > 1 and int(args[1]) != int(self.exam_owner_id):
                return None

            return {
                "exam_id": args[0],
                "offering_id": 7,
                "created_by_user_id": self.exam_owner_id,
                "status": self.exam_status,
                "course_id": 1,
            }

        return None

    async def execute(self, query, *args):
        self.execute_queries.append(query)
        self.execute_args.append(args)
        return "INSERT 0 1"

    async def fetch(self, query, *args):
        return []


def test_get_exam_construction_config_returns_default_when_missing():
    client = build_test_client(FakeExamConstructionConfigDB())

    response = client.get(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200

    body = response.json()
    assert body["exam_id"] == 5
    assert body["number_of_versions"] == 1
    assert body["questions_per_exam"] == 0
    assert body["shuffle_questions"] is True
    assert body["shuffle_answers"] is True
    assert body["difficulty_distribution"] == {}
    assert "updated_at" in body


def test_get_exam_construction_config_returns_saved_config():
    db = FakeExamConstructionConfigDB(
        config={
            "exam_id": 5,
            "number_of_versions": 3,
            "questions_per_exam": 20,
            "shuffle_questions": True,
            "shuffle_answers": False,
            "difficulty_distribution": {"easy": 5, "medium": 10, "hard": 5},
            "updated_at": "2026-07-05T10:00:00",
        }
    )
    client = build_test_client(db)

    response = client.get(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200
    assert response.json()["number_of_versions"] == 3
    assert response.json()["questions_per_exam"] == 20
    assert response.json()["shuffle_answers"] is False
    assert response.json()["difficulty_distribution"] == {
        "easy": 5,
        "medium": 10,
        "hard": 5,
    }


def test_instructor_can_save_exam_construction_config():
    db = FakeExamConstructionConfigDB()
    client = build_test_client(db)

    response = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {"easy": 3, "medium": 5, "hard": 2},
        },
    )

    assert response.status_code == 200

    body = response.json()
    assert body["exam_id"] == 5
    assert body["number_of_versions"] == 2
    assert body["questions_per_exam"] == 10
    assert body["shuffle_questions"] is True
    assert body["shuffle_answers"] is True
    assert body["difficulty_distribution"] == {
        "easy": 3,
        "medium": 5,
        "hard": 2,
    }


def test_cannot_save_config_for_another_instructors_exam():
    client = build_test_client(FakeExamConstructionConfigDB(exam_owner_id=2))

    response = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_saving_config_with_only_a_new_randomization_seed_does_not_log_history():
    # The frontend regenerates the seed on every parameter save (not a
    # user-set value), so a seed-only change shouldn't create a
    # "parameter changed" history entry -- it would just add noise to
    # every single save regardless of what the instructor actually edited.
    db = FakeExamConstructionConfigDB(
        config={
            "exam_id": 5,
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "shuffle_strategy": "both",
            "randomization_seed": "aaaa1111aaaa1111",
            "difficulty_distribution": {},
            "updated_at": "2026-07-05T10:00:00",
        }
    )
    client = build_test_client(db)

    response = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "randomization_seed": "bbbb2222bbbb2222",
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 200
    history_writes = [
        query for query in db.execute_queries
        if "INSERT INTO exam_parameter_change_log" in query
    ]
    assert history_writes == []


def test_saving_config_with_only_a_new_randomization_seed_still_writes_audit_log():
    # Keeping the seed out of Parameter History must not take the general
    # audit trail with it. The save really did write a new configuration, and
    # audit_log records that a write happened, which is a different question
    # from what the instructor sees in Parameter History.
    db = FakeExamConstructionConfigDB(
        config={
            "exam_id": 5,
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "shuffle_strategy": "both",
            "randomization_seed": "aaaa1111aaaa1111",
            "difficulty_distribution": {},
            "updated_at": "2026-07-05T10:00:00",
        }
    )
    client = build_test_client(db)

    response = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "randomization_seed": "bbbb2222bbbb2222",
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 200
    audit_writes = [
        query for query in db.execute_queries if "INSERT INTO audit_log" in query
    ]
    assert len(audit_writes) == 1


def test_saving_config_with_nothing_changed_writes_no_audit_log():
    """The audit gate is a diff, not an unconditional write on every PUT."""
    db = FakeExamConstructionConfigDB(
        config={
            "exam_id": 5,
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "shuffle_strategy": "both",
            "randomization_seed": "aaaa1111aaaa1111",
            "difficulty_distribution": {},
            "updated_at": "2026-07-05T10:00:00",
        }
    )
    client = build_test_client(db)

    response = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "randomization_seed": "aaaa1111aaaa1111",
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 200
    assert [q for q in db.execute_queries if "INSERT INTO audit_log" in q] == []
    assert [
        q for q in db.execute_queries if "INSERT INTO exam_parameter_change_log" in q
    ] == []


def test_saving_config_with_a_real_change_still_logs_history_despite_seed_change():
    db = FakeExamConstructionConfigDB(
        config={
            "exam_id": 5,
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "shuffle_strategy": "both",
            "randomization_seed": "aaaa1111aaaa1111",
            "difficulty_distribution": {},
            "updated_at": "2026-07-05T10:00:00",
        }
    )
    client = build_test_client(db)

    response = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 3,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "randomization_seed": "bbbb2222bbbb2222",
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 200
    history_writes = [
        args for query, args in zip(db.execute_queries, db.execute_args)
        if "INSERT INTO exam_parameter_change_log" in query
    ]
    assert len(history_writes) == 1
    assert history_writes[0][2] == "number_of_versions"


def test_cannot_save_config_for_non_draft_exam():
    client = build_test_client(
        FakeExamConstructionConfigDB(exam_status="ready")
    )

    response = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_rejects_invalid_construction_config_values():
    client = build_test_client(FakeExamConstructionConfigDB())

    bad_versions = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 0,
            "questions_per_exam": 10,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {},
        },
    )

    bad_questions_per_exam = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 0,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {},
        },
    )

    bad_distribution_total = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 5,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {"easy": 3, "medium": 3},
        },
    )

    bad_distribution_key = client.put(
        "/api/v1/exams/5/construction-config",
        headers=auth_headers(user_id=1),
        json={
            "number_of_versions": 2,
            "questions_per_exam": 5,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {"extreme": 1},
        },
    )

    assert bad_versions.status_code == 422
    assert bad_questions_per_exam.status_code == 422
    assert bad_distribution_total.status_code == 422
    assert bad_distribution_key.status_code == 422


class FakeExamQuestionPoolDB:
    def __init__(
        self,
        *,
        exam_exists: bool = True,
        exam_owner_id: int = 1,
        exam_status: str = "draft",
        eligible_bank_ids=None,
        existing_pools=None,
        mandatory_conflict=None,
    ):
        self.exam_exists = exam_exists
        self.exam_owner_id = exam_owner_id
        self.exam_status = exam_status
        self.eligible_bank_ids = (
            set(eligible_bank_ids)
            if eligible_bank_ids is not None
            else {3, 4}
        )
        self.pools = list(existing_pools or [])
        self.mandatory_conflict = mandatory_conflict or {
            "easy": 0,
            "medium": 0,
            "hard": 0,
        }
        self.next_pool_id = 100
        self.fetchrow_queries = []
        self.fetchrow_args = []
        self.fetch_queries = []
        self.fetch_args = []

    async def execute(self, query, *args):
        # audit_log writes use execute; pool fakes only need a no-op.
        return "INSERT 0 1"

    async def fetchrow(self, query, *args):
        self.fetchrow_queries.append(query)
        self.fetchrow_args.append(args)

        if "COUNT(*) FILTER (WHERE q.difficulty" in query:
            return self.mandatory_conflict.copy()

        if "DELETE FROM exam_question_pool" in query:
            exam_id = args[0]
            pool_id = args[1]

            for index, pool in enumerate(self.pools):
                if pool["exam_id"] == exam_id and pool["pool_id"] == pool_id:
                    self.pools.pop(index)
                    return {"pool_id": pool_id, "excluded_question_count": 2}

            return None

        if "INSERT INTO exam_question_pool" in query:
            pool = {
                "pool_id": self.next_pool_id,
                "exam_id": args[0],
                "bank_id": args[1],
                "questions_to_draw": args[2],
                "difficulty_distribution": args[3],
                "created_at": "2026-07-05T10:00:00",
            }
            self.next_pool_id += 1
            self.pools.append(pool)
            return pool

        if "FROM exam_question_pool" in query and "WHERE exam_id" in query:
            exam_id = args[0]
            bank_id = args[1]

            for pool in self.pools:
                if pool["exam_id"] == exam_id and pool["bank_id"] == bank_id:
                    return {"pool_id": pool["pool_id"]}

            return None

        if "JOIN question_bank qb" in query and "qb.bank_id = $3" in query:
            bank_id = args[2]

            if bank_id not in self.eligible_bank_ids:
                return None

            return {
                "bank_id": bank_id,
                "bank_name": f"Bank {bank_id}",
            }

        if (
            "FROM exam e" in query
            and "user_can_access_course(c.course_id" in query
            and "exam_question" not in query
            and "exam_question_pool" not in query
        ):
            if not self.exam_exists:
                return None
            if len(args) > 1 and int(args[1]) != int(self.exam_owner_id):
                return None

            return {
                "exam_id": args[0],
                "offering_id": 7,
                "created_by_user_id": self.exam_owner_id,
                "status": self.exam_status,
                "course_id": 1,
            }

        return None

    async def fetch(self, query, *args):
        self.fetch_queries.append(query)
        self.fetch_args.append(args)

        if "FROM exam_question_pool p" in query:
            exam_id = args[0]
            return [
                {
                    **pool,
                    "bank_name": f"Bank {pool['bank_id']}",
                }
                for pool in self.pools
                if pool["exam_id"] == exam_id
            ]

        return []


def test_list_exam_question_pools_returns_existing_pools():
    db = FakeExamQuestionPoolDB(
        existing_pools=[
            {
                "pool_id": 10,
                "exam_id": 5,
                "bank_id": 3,
                "questions_to_draw": 8,
                "difficulty_distribution": {"easy": 3, "medium": 5},
                "created_at": "2026-07-05T10:00:00",
            }
        ]
    )
    client = build_test_client(db)

    response = client.get(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200
    assert response.json() == [
        {
            "pool_id": 10,
            "exam_id": 5,
            "bank_id": 3,
            "bank_name": "Bank 3",
            "questions_to_draw": 8,
            "difficulty_distribution": {"easy": 3, "medium": 5},
            "created_at": "2026-07-05T10:00:00",
        }
    ]


def test_empty_exam_question_pools_returns_empty_list():
    client = build_test_client(FakeExamQuestionPoolDB(existing_pools=[]))

    response = client.get(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_instructor_can_add_question_bank_pool_to_draft_exam():
    db = FakeExamQuestionPoolDB(eligible_bank_ids={3})
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "questions_to_draw": 10,
            "difficulty_distribution": {"easy": 3, "medium": 5, "hard": 2},
        },
    )

    assert response.status_code == 201

    body = response.json()
    assert body["exam_id"] == 5
    assert body["bank_id"] == 3
    assert body["bank_name"] == "Bank 3"
    assert body["questions_to_draw"] == 10
    assert body["difficulty_distribution"] == {
        "easy": 3,
        "medium": 5,
        "hard": 2,
    }


def test_add_question_bank_pool_allows_null_questions_to_draw():
    db = FakeExamQuestionPoolDB(eligible_bank_ids={3})
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 201
    assert response.json()["questions_to_draw"] is None


def test_cannot_add_duplicate_question_bank_pool():
    db = FakeExamQuestionPoolDB(
        existing_pools=[
            {
                "pool_id": 10,
                "exam_id": 5,
                "bank_id": 3,
                "questions_to_draw": 8,
                "difficulty_distribution": {},
                "created_at": "2026-07-05T10:00:00",
            }
        ]
    )
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "questions_to_draw": 10,
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Question bank is already linked to this exam"


def test_cannot_add_ineligible_question_bank_pool():
    client = build_test_client(FakeExamQuestionPoolDB(eligible_bank_ids={3}))

    response = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 99,
            "questions_to_draw": 10,
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Question bank is not eligible for this exam"


def test_cannot_add_question_pool_to_non_draft_exam():
    client = build_test_client(FakeExamQuestionPoolDB(exam_status="ready"))

    response = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "questions_to_draw": 10,
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_cannot_add_question_pool_to_another_instructors_exam():
    client = build_test_client(FakeExamQuestionPoolDB(exam_owner_id=2))

    response = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "questions_to_draw": 10,
            "difficulty_distribution": {},
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_rejects_invalid_question_pool_values():
    client = build_test_client(FakeExamQuestionPoolDB())

    bad_draw_count = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "questions_to_draw": 0,
            "difficulty_distribution": {},
        },
    )

    bad_distribution_key = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "questions_to_draw": 5,
            "difficulty_distribution": {"extreme": 1},
        },
    )

    bad_distribution_total = client.post(
        "/api/v1/exams/5/question-pools",
        headers=auth_headers(user_id=1),
        json={
            "bank_id": 3,
            "questions_to_draw": 5,
            "difficulty_distribution": {"easy": 3, "medium": 3},
        },
    )

    assert bad_draw_count.status_code == 422
    assert bad_distribution_key.status_code == 422
    assert bad_distribution_total.status_code == 422


def test_instructor_can_remove_question_bank_pool_from_draft_exam():
    db = FakeExamQuestionPoolDB(
        existing_pools=[
            {
                "pool_id": 10,
                "exam_id": 5,
                "bank_id": 3,
                "questions_to_draw": 8,
                "difficulty_distribution": {},
                "created_at": "2026-07-05T10:00:00",
            }
        ]
    )
    client = build_test_client(db)

    response = client.delete(
        "/api/v1/exams/5/question-pools/10",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 204
    assert db.pools == []
    unlink_query = next(
        query for query in db.fetchrow_queries
        if "DELETE FROM exam_question_pool" in query
    )
    assert "UPDATE exam_question" in unlink_query
    assert "SET is_excluded = TRUE" in unlink_query
    assert "other_pool.pool_id != $2" in unlink_query


def test_remove_question_bank_pool_requires_confirmation_for_mandatory_questions():
    db = FakeExamQuestionPoolDB(
        existing_pools=[
            {
                "pool_id": 10,
                "exam_id": 5,
                "bank_id": 3,
                "questions_to_draw": 8,
                "difficulty_distribution": {},
                "created_at": "2026-07-05T10:00:00",
            }
        ],
        mandatory_conflict={"easy": 1, "medium": 1, "hard": 0},
    )
    client = build_test_client(db)

    response = client.delete(
        "/api/v1/exams/5/question-pools/10",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 422
    assert response.json()["detail"]["conflict"] == {
        "easy": 1,
        "medium": 1,
        "hard": 0,
    }
    assert len(db.pools) == 1


def test_remove_question_bank_pool_excludes_mandatory_questions_after_confirmation():
    db = FakeExamQuestionPoolDB(
        existing_pools=[
            {
                "pool_id": 10,
                "exam_id": 5,
                "bank_id": 3,
                "questions_to_draw": 8,
                "difficulty_distribution": {},
                "created_at": "2026-07-05T10:00:00",
            }
        ],
        mandatory_conflict={"easy": 1, "medium": 0, "hard": 0},
    )
    client = build_test_client(db)

    response = client.delete(
        "/api/v1/exams/5/question-pools/10?confirm_mandatory_exclusion=true",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 204
    assert db.pools == []


def test_remove_question_bank_pool_returns_404_when_missing():
    client = build_test_client(FakeExamQuestionPoolDB(existing_pools=[]))

    response = client.delete(
        "/api/v1/exams/5/question-pools/999",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Question pool not found"


def test_cannot_remove_question_pool_from_non_draft_exam():
    client = build_test_client(FakeExamQuestionPoolDB(exam_status="ready"))

    response = client.delete(
        "/api/v1/exams/5/question-pools/10",
        headers=auth_headers(user_id=1),
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"

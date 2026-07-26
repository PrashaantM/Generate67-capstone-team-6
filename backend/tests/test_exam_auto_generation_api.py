"""API tests for parametric exam auto-generation endpoints (Issue 5.3)."""

import os
from decimal import Decimal
from unittest.mock import AsyncMock, patch

if not os.environ.get("DATABASE_URL"):
    os.environ["DATABASE_URL"] = "postgresql://test:test@localhost:5432/test"

if not os.environ.get("JWT_SECRET_KEY"):
    os.environ["JWT_SECRET_KEY"] = "test-secret-key"

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.database import get_db
from app.routers.exam_questions import router as exam_questions_router
from app.services.exam_auto_generation import (
    ExistingNonMandatoryQuestionsError,
    InsufficientQuestionsError,
    MandatoryProtectionError,
    QuestionSelection,
    ValidationResult,
)
from tests.test_exam_questions import auth_headers, build_test_client


class FakeAutoGenerationDB:
    def __init__(
        self,
        *,
        exam_exists: bool = True,
        exam_owner_id: int = 1,
        exam_status: str = "draft",
        construction_config: dict | None = None,
        pools: list[dict] | None = None,
        non_mandatory_count: int = 0,
        attached_questions: list[dict] | None = None,
    ):
        self.exam_exists = exam_exists
        self.exam_owner_id = exam_owner_id
        self.exam_status = exam_status
        self.construction_config = construction_config
        self.pools = pools or []
        self.non_mandatory_count = non_mandatory_count
        self.attached_questions = attached_questions or []
        self.execute_calls = []

    async def fetchrow(self, query, *args):
        if "FROM exam" in query and "exam_question" not in query:
            if not self.exam_exists:
                return None
            if "construction_config" in query:
                return self.construction_config
            if len(args) > 1 and int(args[1]) != int(self.exam_owner_id):
                return None
            return {
                "exam_id": args[0],
                "offering_id": 1,
                "created_by_user_id": self.exam_owner_id,
                "status": self.exam_status,
                "course_id": 1,
            }
        return None

    async def fetchval(self, query, *args):
        if "is_mandatory = FALSE" in query:
            return self.non_mandatory_count
        return 0

    async def fetch(self, query, *args):
        if "FROM exam_question_pool p" in query:
            return self.pools
        if "FROM exam_question eq" in query:
            return self.attached_questions
        return []

    async def execute(self, query, *args):
        self.execute_calls.append((query, args))


def _valid_validation() -> ValidationResult:
    return ValidationResult(
        is_valid=True,
        required={"easy": 2, "medium": 1, "hard": 0},
        available={"easy": 5, "medium": 4, "hard": 2},
        missing={"easy": 0, "medium": 0, "hard": 0},
    )


def _sample_selections() -> list[QuestionSelection]:
    return [
        QuestionSelection(
            question_id=10,
            difficulty="easy",
            marks=Decimal("1"),
            is_mandatory=False,
            question_text="Easy Q",
        ),
        QuestionSelection(
            question_id=11,
            difficulty="medium",
            marks=Decimal("2"),
            is_mandatory=False,
            question_text="Medium Q",
        ),
    ]


def test_pool_availability_returns_linked_pools_and_counts():
    db = FakeAutoGenerationDB(
        construction_config={
            "questions_per_exam": 3,
            "difficulty_distribution": {"easy": 2, "medium": 1, "hard": 0},
        },
        pools=[
            {
                "pool_id": 1,
                "bank_id": 3,
                "bank_name": "Midterm Bank",
                "questions_to_draw": 10,
            }
        ],
    )
    client = build_test_client(db)

    with patch(
        "app.routers.exam_questions.validate_question_pool",
        new=AsyncMock(return_value=_valid_validation()),
    ):
        response = client.get(
            "/api/v1/exams/5/pool-availability",
            headers=auth_headers(),
        )

    assert response.status_code == 200
    body = response.json()
    assert body["exam_id"] == 5
    assert body["is_valid"] is True
    assert body["linked_pools"] == [
        {
            "pool_id": 1,
            "bank_id": 3,
            "bank_name": "Midterm Bank",
            "questions_to_draw": 10,
        }
    ]
    assert body["available_by_difficulty"]["easy"] == 5


def test_preview_selection_returns_sample_without_attaching():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.validate_question_pool",
            new=AsyncMock(return_value=_valid_validation()),
        ),
        patch(
            "app.routers.exam_questions.select_questions_by_criteria",
            new=AsyncMock(return_value=_sample_selections()),
        ),
    ):
        response = client.post(
            "/api/v1/exams/5/preview-selection",
            headers=auth_headers(),
            json={"randomization_seed": "preview-seed"},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["is_valid"] is True
    assert body["total_questions"] == 2
    assert body["total_marks"] == 3.0
    assert len(body["sample_questions"]) == 2
    assert body["sample_questions"][0]["question_text"] == "Easy Q"


def test_preview_selection_returns_errors_when_invalid():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)
    invalid = ValidationResult(
        is_valid=False,
        errors=["At least one question pool must be linked to the exam."],
    )

    with patch(
        "app.routers.exam_questions.validate_question_pool",
        new=AsyncMock(return_value=invalid),
    ):
        response = client.post(
            "/api/v1/exams/5/preview-selection",
            headers=auth_headers(),
            json={},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["is_valid"] is False
    assert body["sample_questions"] == []


def test_auto_generate_attaches_questions_and_returns_summary():
    db = FakeAutoGenerationDB(
        attached_questions=[
            {
                "exam_question_id": 100,
                "exam_id": 5,
                "question_id": 10,
                "question_number": 1,
                "marks": 1.0,
                "is_mandatory": False,
                "question_text": "Easy Q",
                "difficulty": "easy",
                "topic": None,
                "learning_outcome": None,
                "status": "active",
                "bank_id": 3,
                "bank_name": "Midterm Bank",
            }
        ]
    )
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.auto_generate_exam_questions",
            new=AsyncMock(
                return_value={
                    "exam_id": 5,
                    "questions_added": 1,
                    "mandatory_questions": 0,
                    "difficulty_breakdown": {"easy": 1, "medium": 0, "hard": 0},
                    "total_questions": 1,
                    "total_marks": 1.0,
                    "selected_question_ids": [10],
                }
            ),
        ),
        patch(
            "app.routers.exam_questions.write_audit_log",
            new=AsyncMock(),
        ),
    ):
        response = client.post(
            "/api/v1/exams/5/auto-generate",
            headers=auth_headers(),
            json={"randomization_seed": 42},
        )

    assert response.status_code == 201
    body = response.json()
    assert body["questions_added"] == 1
    assert body["total_questions"] == 1
    assert body["questions"][0]["question_id"] == 10


def test_auto_generate_rejects_existing_non_mandatory_without_clear_flag():
    # The existence check now runs inside auto_generate_exam_questions's own
    # transaction (locked on the exam row) rather than in the router, so a
    # concurrent request can't slip past a stale pre-check. Exercised here
    # via the same service-raises-error pattern as the insufficient-
    # questions case above; the transaction/lock behavior itself is covered
    # by the integration tests.
    db = FakeAutoGenerationDB(non_mandatory_count=2)
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.auto_generate_exam_questions",
            new=AsyncMock(side_effect=ExistingNonMandatoryQuestionsError(2)),
        ),
        patch(
            "app.routers.exam_questions.write_audit_log",
            new=AsyncMock(),
        ),
    ):
        response = client.post(
            "/api/v1/exams/5/auto-generate",
            headers=auth_headers(),
            json={},
        )

    assert response.status_code == 400
    assert "non-mandatory" in response.json()["detail"]


def test_auto_generate_returns_422_when_insufficient_questions():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.auto_generate_exam_questions",
            new=AsyncMock(
                side_effect=InsufficientQuestionsError(
                    {"easy": 2, "medium": 0, "hard": 0},
                    {"easy": 1, "medium": 0, "hard": 0},
                )
            ),
        ),
        patch(
            "app.routers.exam_questions.write_audit_log",
            new=AsyncMock(),
        ),
    ):
        response = client.post(
            "/api/v1/exams/5/auto-generate",
            headers=auth_headers(),
            json={},
        )

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["required"]["easy"] == 2
    assert detail["available"]["easy"] == 1


def test_auto_generate_requires_draft_exam():
    db = FakeAutoGenerationDB(exam_status="finalized")
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/auto-generate",
        headers=auth_headers(),
        json={},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_unauthenticated_user_cannot_access_auto_generation_endpoints():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)

    assert client.get("/api/v1/exams/5/pool-availability").status_code == 403
    assert client.post("/api/v1/exams/5/preview-selection", json={}).status_code == 403
    assert client.post("/api/v1/exams/5/auto-generate", json={}).status_code == 403


def test_another_instructor_cannot_access_auto_generation_endpoints():
    db = FakeAutoGenerationDB(exam_owner_id=2)
    client = build_test_client(db)
    headers = auth_headers(user_id=1)

    assert client.get("/api/v1/exams/5/pool-availability", headers=headers).status_code == 404
    assert (
        client.post("/api/v1/exams/5/preview-selection", headers=headers, json={}).status_code
        == 404
    )
    assert (
        client.post("/api/v1/exams/5/auto-generate", headers=headers, json={}).status_code == 404
    )


def test_preview_selection_requires_draft_exam():
    db = FakeAutoGenerationDB(exam_status="finalized")
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/preview-selection",
        headers=auth_headers(),
        json={},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_auto_generate_writes_success_audit_log():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)
    audit_mock = AsyncMock()

    with (
        patch(
            "app.routers.exam_questions.auto_generate_exam_questions",
            new=AsyncMock(
                return_value={
                    "exam_id": 5,
                    "questions_added": 2,
                    "mandatory_questions": 0,
                    "difficulty_breakdown": {"easy": 2, "medium": 0, "hard": 0},
                    "total_questions": 2,
                    "total_marks": 2.0,
                    "selected_question_ids": [10, 11],
                }
            ),
        ),
        patch("app.routers.exam_questions.write_audit_log", new=audit_mock),
    ):
        response = client.post(
            "/api/v1/exams/5/auto-generate",
            headers=auth_headers(user_id=1),
            json={"randomization_seed": 42},
        )

    assert response.status_code == 201
    audit_mock.assert_awaited_once_with(
        db,
        action="exam.auto_generate",
        success=True,
        actor_user_id=1,
        target_type="exam",
        target_id=5,
        details="Added 2 question(s); total 2",
    )


def test_pool_availability_includes_capacity_by_difficulty():
    db = FakeAutoGenerationDB(
        construction_config={
            "questions_per_exam": 3,
            "difficulty_distribution": {"easy": 2, "medium": 1, "hard": 0},
        },
        pools=[
            {
                "pool_id": 1,
                "bank_id": 3,
                "bank_name": "Midterm Bank",
                "questions_to_draw": 10,
            }
        ],
    )
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.validate_question_pool",
            new=AsyncMock(return_value=_valid_validation()),
        ),
        patch(
            "app.routers.exam_questions.get_pool_capacity",
            new=AsyncMock(return_value={"easy": 7, "medium": 5, "hard": 2}),
        ),
    ):
        response = client.get(
            "/api/v1/exams/5/pool-availability",
            headers=auth_headers(),
        )

    assert response.status_code == 200
    assert response.json()["capacity_by_difficulty"] == {"easy": 7, "medium": 5, "hard": 2}


def _sample_reconciliation_preview() -> dict:
    return {
        "exam_id": 5,
        "current_questions_per_exam": 4,
        "target_questions_per_exam": 6,
        "added_by_difficulty": {"easy": 2, "medium": 0, "hard": 0},
        "removed_by_difficulty": {"easy": 0, "medium": 0, "hard": 0},
        "reincludable_excluded": [
            {
                "exam_question_id": 42,
                "question_id": 10,
                "difficulty": "easy",
                "marks": 1.0,
                "is_mandatory": False,
                "question_text": "Easy Q",
            }
        ],
        "shortfall": {"easy": 0, "medium": 0, "hard": 0},
        "has_shortfall": False,
        "mandatory_conflict": {"easy": 0, "medium": 0, "hard": 0},
        "has_mandatory_conflict": False,
        "available_by_difficulty": {"easy": 3, "medium": 2, "hard": 1},
    }


def _sample_reconciliation_apply_result() -> dict:
    return {
        "exam_id": 5,
        "new_config": {
            "exam_id": 5,
            "number_of_versions": 1,
            "questions_per_exam": 6,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "shuffle_strategy": "both",
            "randomization_seed": None,
            "difficulty_distribution": {"easy": 4, "medium": 1, "hard": 1},
            "updated_at": "2026-07-05T10:00:00",
        },
        "removed_mandatory_question_ids": [],
        "added_by_difficulty": {"easy": 2, "medium": 0, "hard": 0},
        "removed_by_difficulty": {"easy": 0, "medium": 0, "hard": 0},
        "reincluded_question_ids": [10],
        "inserted_question_ids": [],
    }


def test_reconcile_preview_returns_diff():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)

    with patch(
        "app.routers.exam_questions.preview_reconciliation",
        new=AsyncMock(return_value=_sample_reconciliation_preview()),
    ):
        response = client.post(
            "/api/v1/exams/5/questions/reconcile-preview",
            headers=auth_headers(),
            json={"questions_per_exam": 6, "difficulty_distribution": {"easy": 4, "medium": 1, "hard": 1}},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["has_shortfall"] is False
    assert body["reincludable_excluded"][0]["question_id"] == 10


def test_reconcile_preview_requires_draft_exam():
    db = FakeAutoGenerationDB(exam_status="finalized")
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/reconcile-preview",
        headers=auth_headers(),
        json={"questions_per_exam": 6, "difficulty_distribution": {}},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_reconcile_apply_returns_questions_and_config():
    db = FakeAutoGenerationDB(
        attached_questions=[
            {
                "exam_question_id": 100,
                "exam_id": 5,
                "question_id": 10,
                "question_number": 1,
                "marks": 1.0,
                "is_mandatory": False,
                "is_excluded": False,
                "question_text": "Easy Q",
                "difficulty": "easy",
                "topic": None,
                "learning_outcome": None,
                "status": "active",
                "bank_id": 3,
                "bank_name": "Midterm Bank",
            }
        ]
    )
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.apply_reconciliation",
            new=AsyncMock(return_value=_sample_reconciliation_apply_result()),
        ),
        patch("app.routers.exam_questions.write_audit_log", new=AsyncMock()),
    ):
        response = client.post(
            "/api/v1/exams/5/questions/reconcile-apply",
            headers=auth_headers(),
            json={
                "number_of_versions": 1,
                "questions_per_exam": 6,
                "difficulty_distribution": {"easy": 4, "medium": 1, "hard": 1},
                "reinclude_question_ids": [10],
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body["config"]["questions_per_exam"] == 6
    assert body["questions"][0]["question_id"] == 10
    assert body["removed_mandatory_question_ids"] == []


def test_reconcile_apply_returns_structured_shortfall_on_422():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.apply_reconciliation",
            new=AsyncMock(
                side_effect=InsufficientQuestionsError(
                    {"easy": 3, "medium": 0, "hard": 0},
                    {"easy": 1, "medium": 0, "hard": 0},
                )
            ),
        ),
        patch("app.routers.exam_questions.write_audit_log", new=AsyncMock()),
    ):
        response = client.post(
            "/api/v1/exams/5/questions/reconcile-apply",
            headers=auth_headers(),
            json={
                "number_of_versions": 1,
                "questions_per_exam": 10,
                "difficulty_distribution": {"easy": 8, "medium": 1, "hard": 1},
                "reinclude_question_ids": [],
            },
        )

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["required"]["easy"] == 3
    assert detail["available"]["easy"] == 1


def test_reconcile_apply_returns_structured_mandatory_conflict_on_422():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)

    with (
        patch(
            "app.routers.exam_questions.apply_reconciliation",
            new=AsyncMock(
                side_effect=MandatoryProtectionError({"easy": 1, "medium": 0, "hard": 0})
            ),
        ),
        patch("app.routers.exam_questions.write_audit_log", new=AsyncMock()),
    ):
        response = client.post(
            "/api/v1/exams/5/questions/reconcile-apply",
            headers=auth_headers(),
            json={
                "number_of_versions": 1,
                "questions_per_exam": 1,
                "difficulty_distribution": {"easy": 0, "medium": 1, "hard": 0},
                "reinclude_question_ids": [],
            },
        )

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["conflict"]["easy"] == 1
    assert "mandatory" in detail["message"].lower()


def test_reconcile_apply_requires_draft_exam():
    db = FakeAutoGenerationDB(exam_status="finalized")
    client = build_test_client(db)

    response = client.post(
        "/api/v1/exams/5/questions/reconcile-apply",
        headers=auth_headers(),
        json={"number_of_versions": 1, "questions_per_exam": 6, "difficulty_distribution": {}},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Exam must be in draft status"


def test_unauthenticated_user_cannot_access_reconcile_endpoints():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)

    assert client.post("/api/v1/exams/5/questions/reconcile-preview", json={}).status_code == 403
    assert client.post("/api/v1/exams/5/questions/reconcile-apply", json={}).status_code == 403


def test_another_instructor_cannot_access_reconcile_endpoints():
    db = FakeAutoGenerationDB(exam_owner_id=2)
    client = build_test_client(db)
    headers = auth_headers(user_id=1)

    assert (
        client.post(
            "/api/v1/exams/5/questions/reconcile-preview",
            headers=headers,
            json={"questions_per_exam": 6, "difficulty_distribution": {}},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/exams/5/questions/reconcile-apply",
            headers=headers,
            json={"number_of_versions": 1, "questions_per_exam": 6, "difficulty_distribution": {}},
        ).status_code
        == 404
    )


def test_auto_generate_writes_failure_audit_log():
    db = FakeAutoGenerationDB()
    client = build_test_client(db)
    audit_mock = AsyncMock()

    with (
        patch(
            "app.routers.exam_questions.auto_generate_exam_questions",
            new=AsyncMock(
                side_effect=InsufficientQuestionsError(
                    {"easy": 2, "medium": 0, "hard": 0},
                    {"easy": 0, "medium": 0, "hard": 0},
                )
            ),
        ),
        patch("app.routers.exam_questions.write_audit_log", new=audit_mock),
    ):
        response = client.post(
            "/api/v1/exams/5/auto-generate",
            headers=auth_headers(user_id=1),
            json={},
        )

    assert response.status_code == 422
    audit_mock.assert_awaited_once_with(
        db,
        action="exam.auto_generate",
        success=False,
        actor_user_id=1,
        target_type="exam",
        target_id=5,
        details="Insufficient questions for difficulty distribution: need 2 more easy",
    )

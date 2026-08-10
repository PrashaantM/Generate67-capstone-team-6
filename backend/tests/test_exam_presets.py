import json

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.exam_presets import router


class DuplicatePresetPool:
    async def fetchrow(self, query, *args):
        assert "ON CONFLICT (created_by_user_id, name) DO NOTHING" in query
        return None


class ListPresetsPool:
    """Mimics asyncpg, which returns jsonb columns as JSON-encoded strings."""

    async def fetch(self, query, *args):
        configuration = json.dumps({
            "number_of_versions": 2,
            "questions_per_exam": 10,
            "shuffle_strategy": "both",
            "randomization_seed": None,
            "difficulty_distribution": {"easy": 3, "medium": 5, "hard": 2},
        })
        return [{
            "preset_id": 1,
            "created_by_user_id": 1,
            "name": "Midterm defaults",
            "configuration": configuration,
            "created_at": "2026-01-01T00:00:00",
            "updated_at": "2026-01-01T00:00:00",
        }]


app = FastAPI()
app.dependency_overrides[get_db] = lambda: DuplicatePresetPool()
app.dependency_overrides[require_instructor] = lambda: {
    "sub": 1,
    "role": "instructor",
}
app.include_router(router, prefix="/api/v1")

client = TestClient(app)


def test_create_exam_preset_rejects_duplicate_name():
    response = client.post(
        "/api/v1/exam-presets",
        json={
            "name": "Midterm defaults",
            "configuration": {
                "number_of_versions": 2,
                "questions_per_exam": 10,
                "shuffle_strategy": "both",
                "randomization_seed": "0123456789abcdef",
                "difficulty_distribution": {"easy": 3, "medium": 5, "hard": 2},
            },
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "A preset with this name already exists"


def test_list_exam_presets_decodes_jsonb_configuration_string():
    app.dependency_overrides[get_db] = lambda: ListPresetsPool()
    try:
        response = client.get("/api/v1/exam-presets")
    finally:
        app.dependency_overrides[get_db] = lambda: DuplicatePresetPool()

    assert response.status_code == 200
    body = response.json()
    assert body[0]["configuration"] == {
        "number_of_versions": 2,
        "questions_per_exam": 10,
        "shuffle_strategy": "both",
        "randomization_seed": None,
        "difficulty_distribution": {"easy": 3, "medium": 5, "hard": 2},
    }

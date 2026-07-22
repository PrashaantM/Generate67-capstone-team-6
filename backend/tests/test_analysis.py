from contextlib import contextmanager
import os
from unittest.mock import AsyncMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
import pytest

from app.database import get_db
from app.routers.analysis import router


SECRET_KEY = os.environ["JWT_SECRET_KEY"]
SIMILARITY_URL = "/api/v1/analysis/exams/1/similarity"
SUMMARY_URL = "/api/v1/analysis/exams/1/summary"

analysis_app = FastAPI()
analysis_app.include_router(router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(analysis_app, raise_server_exceptions=False) as test_client:
        yield test_client


def create_test_token(role: str = "instructor"):
    return jwt.encode(
        {
            "sub": "1",
            "firstName": "Khushi",
            "lastName": "Kishan",
            "role": role,
        },
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers(role: str = "instructor"):
    return {"Authorization": f"Bearer {create_test_token(role)}"}


def make_analysis_row(
    *,
    variant_id: int,
    variant_label: str,
    exam_question_id: int = 10,
    question_number: int = 1,
    response_count: int,
    correct_count: int,
):
    return {
        "variant_id": variant_id,
        "variant_label": variant_label,
        "exam_question_id": exam_question_id,
        "original_question_number": question_number,
        "response_count": response_count,
        "correct_count": correct_count,
    }


def make_variant_pair(
    *,
    first_correct_count: int,
    second_correct_count: int,
    response_count: int = 10,
    exam_question_id: int = 10,
    question_number: int = 1,
):
    return [
        make_analysis_row(
            variant_id=1,
            variant_label="1",
            exam_question_id=exam_question_id,
            question_number=question_number,
            response_count=response_count,
            correct_count=first_correct_count,
        ),
        make_analysis_row(
            variant_id=2,
            variant_label="2",
            exam_question_id=exam_question_id,
            question_number=question_number,
            response_count=response_count,
            correct_count=second_correct_count,
        ),
    ]


def make_mock_db(fetch_return=None, fetchrow_return=None):
    db = AsyncMock()
    db.fetch.return_value = fetch_return if fetch_return is not None else []
    db.fetchrow.return_value = fetchrow_return
    return db


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    previous_override = analysis_app.dependency_overrides.get(get_db)
    analysis_app.dependency_overrides[get_db] = _override

    try:
        yield mock_db
    finally:
        if previous_override is not None:
            analysis_app.dependency_overrides[get_db] = previous_override
        else:
            analysis_app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def default_db_override():
    with db_override(make_mock_db()):
        yield


def get_similarity(
    client,
    rows=None,
    exam_row={"exam_id": 1},
    version_rows=None,
    role: str = "instructor",
):
    rows = rows if rows is not None else []
    version_rows = version_rows if version_rows is not None else []

    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        # The variant-version-map query selects generated_at; the
        # similarity query doesn't, so this distinguishes the two calls.
        if "generated_at" in query:
            return version_rows
        return rows

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.return_value = exam_row

    with db_override(mock_db):
        response = client.get(
            SIMILARITY_URL,
            headers=auth_headers(role=role),
        )

    return response


def test_similarity_returns_empty_result_when_exam_has_no_variant_data(client):
    response = get_similarity(client, rows=[])

    assert response.status_code == 200

    data = response.json()

    assert data["exam_id"] == 1
    assert data["variant_count"] == 0
    assert data["question_count"] == 0
    assert data["overall_similarity_score"] == 0.0
    assert data["questions"] == []


def test_similarity_returns_404_when_exam_not_owned_by_instructor(client):
    response = get_similarity(client, rows=[], exam_row=None)

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_similarity_rejects_admin_user(client):
    response = client.get(
        SIMILARITY_URL,
        headers=auth_headers(role="admin"),
    )

    assert response.status_code == 403


def test_identical_variant_correct_rates_return_full_similarity(client):
    rows = make_variant_pair(
        first_correct_count=8,
        second_correct_count=8,
    )

    response = get_similarity(client, rows=rows)

    assert response.status_code == 200

    data = response.json()

    assert data["variant_count"] == 2
    assert data["question_count"] == 1
    assert data["overall_similarity_score"] == 1.0
    assert data["questions"][0]["similarity_score"] == 1.0


def test_different_variant_correct_rates_return_lower_similarity(client):
    rows = make_variant_pair(
        first_correct_count=9,
        second_correct_count=4,
    )

    response = get_similarity(client, rows=rows)

    assert response.status_code == 200

    data = response.json()
    first_question = data["questions"][0]

    assert first_question["variant_stats"][0]["correct_rate"] == 0.9
    assert first_question["variant_stats"][1]["correct_rate"] == 0.4
    assert first_question["similarity_score"] == 0.5
    assert data["overall_similarity_score"] == 0.5


def test_similarity_handles_multiple_questions(client):
    rows = []

    rows.extend(
        make_variant_pair(
            first_correct_count=8,
            second_correct_count=8,
            exam_question_id=10,
            question_number=1,
        )
    )

    rows.extend(
        make_variant_pair(
            first_correct_count=9,
            second_correct_count=6,
            exam_question_id=20,
            question_number=2,
        )
    )

    response = get_similarity(client, rows=rows)

    assert response.status_code == 200

    data = response.json()

    assert data["variant_count"] == 2
    assert data["question_count"] == 2
    assert data["questions"][0]["similarity_score"] == 1.0
    assert data["questions"][1]["similarity_score"] == 0.7
    assert data["overall_similarity_score"] == 0.85


def test_similarity_handles_zero_responses_without_dividing_by_zero(client):
    rows = make_variant_pair(
        first_correct_count=0,
        second_correct_count=0,
        response_count=0,
    )

    response = get_similarity(client, rows=rows)

    assert response.status_code == 200

    data = response.json()
    first_question = data["questions"][0]

    assert first_question["variant_stats"][0]["correct_rate"] == 0.0
    assert first_question["variant_stats"][1]["correct_rate"] == 0.0
    assert first_question["similarity_score"] == 1.0


def test_similarity_with_only_one_variant_returns_zero_similarity(client):
    rows = [
        make_analysis_row(
            variant_id=1,
            variant_label="1",
            response_count=10,
            correct_count=8,
        )
    ]

    response = get_similarity(client, rows=rows)

    assert response.status_code == 200

    data = response.json()

    assert data["variant_count"] == 1
    assert data["question_count"] == 1
    assert data["questions"][0]["similarity_score"] == 0.0
    assert data["overall_similarity_score"] == 0.0


def get_summary(
    client,
    *,
    exam_row={"exam_id": 1},
    score_rows=None,
    question_rows=None,
    variant_rows=None,
    role: str = "instructor",
):
    score_rows = score_rows if score_rows is not None else []
    question_rows = question_rows if question_rows is not None else []
    variant_rows = variant_rows if variant_rows is not None else []

    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        if "COUNT(sqr.student_question_response_id)" in query:
            return question_rows
        if "ROUND(AVG(ser.percentage)" in query:
            return variant_rows
        if "SELECT ser.percentage" in query:
            return score_rows
        return []

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.return_value = exam_row

    with db_override(mock_db):
        return client.get(
            SUMMARY_URL,
            headers=auth_headers(role=role),
        )


def test_summary_returns_empty_state_when_no_results(client):
    response = get_summary(client, score_rows=[], question_rows=[], variant_rows=[])

    assert response.status_code == 200
    data = response.json()
    assert data["exam_id"] == 1
    assert data["student_count"] == 0
    assert data["average_percentage"] == 0.0
    assert data["median_percentage"] == 0.0
    assert data["score_distribution"][-1]["label"] == "90-100%"
    assert data["questions"] == []
    assert data["variants"] == []


def test_summary_returns_404_when_exam_not_owned(client):
    response = get_summary(client, exam_row=None)
    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_summary_calculates_class_statistics(client):
    score_rows = [
        {"percentage": 60.0},
        {"percentage": 80.0},
        {"percentage": 100.0},
    ]
    question_rows = [
        {
            "exam_question_id": 10,
            "question_number": 1,
            "response_count": 3,
            "correct_count": 2,
        }
    ]
    variant_rows = [
        {
            "variant_id": 1,
            "variant_label": "1",
            "student_count": 2,
            "average_percentage": 70.0,
            "min_percentage": 60.0,
            "max_percentage": 80.0,
        },
        {
            "variant_id": 2,
            "variant_label": "2",
            "student_count": 1,
            "average_percentage": 100.0,
            "min_percentage": 100.0,
            "max_percentage": 100.0,
        },
    ]

    response = get_summary(
        client,
        score_rows=score_rows,
        question_rows=question_rows,
        variant_rows=variant_rows,
    )

    assert response.status_code == 200
    data = response.json()
    assert data["student_count"] == 3
    assert data["average_percentage"] == 80.0
    assert data["median_percentage"] == 80.0
    assert data["min_percentage"] == 60.0
    assert data["max_percentage"] == 100.0
    assert data["questions"][0]["correct_rate"] == round(2 / 3, 4)
    assert data["variants"][0]["variant_label"] == "1"
    assert data["variants"][1]["average_percentage"] == 100.0
    assert sum(bucket["count"] for bucket in data["score_distribution"]) == 3


def test_summary_rejects_admin_user(client):
    response = client.get(
        SUMMARY_URL,
        headers=auth_headers(role="admin"),
    )
    assert response.status_code == 403
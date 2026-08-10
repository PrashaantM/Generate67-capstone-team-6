from contextlib import contextmanager
from datetime import date, datetime
import json
import os
from unittest.mock import AsyncMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
import pytest

from app.database import get_db
from app.routers.analysis import router
from app.services.exam_analytics import EXAM_SUMMARY_SCHEMA_VERSION


SECRET_KEY = os.environ["JWT_SECRET_KEY"]
SIMILARITY_URL = "/api/v1/analysis/exams/1/similarity"
SUMMARY_URL = "/api/v1/analysis/exams/1/summary"
PERFORMANCE_URL = "/api/v1/analysis/courses/1/performance"

analysis_app = FastAPI()
analysis_app.include_router(router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(
        analysis_app,
        raise_server_exceptions=False,
    ) as test_client:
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
    return {
        "Authorization": f"Bearer {create_test_token(role)}"
    }


def make_analysis_row(
    *,
    variant_id: int,
    variant_label: str,
    exam_question_id: int = 10,
    question_number: int = 1,
    response_count: int,
    correct_count: int,
    question_marks: float = 1.0,
    marks_awarded: float | None = None,
    pending_count: int = 0,
):
    if marks_awarded is None:
        marks_awarded = correct_count * question_marks

    return {
        "variant_id": variant_id,
        "variant_label": variant_label,
        "exam_question_id": exam_question_id,
        "original_question_number": question_number,
        "question_marks": question_marks,
        "question_type": "mc",
        "response_count": response_count,
        "correct_count": correct_count,
        "marks_awarded": marks_awarded,
        "pending_count": pending_count,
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


def make_version_rows():
    return [
        {
            "variant_id": 1,
            "variant_label": "1",
            "generated_at": datetime(2026, 1, 1),
        },
        {
            "variant_id": 2,
            "variant_label": "2",
            "generated_at": datetime(2026, 1, 2),
        },
    ]


def make_mock_db(fetch_return=None, fetchrow_return=None):
    db = AsyncMock()
    db.fetch.return_value = (
        fetch_return if fetch_return is not None else []
    )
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
    version_rows = (
        version_rows if version_rows is not None else []
    )

    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        # this is the variant version query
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


def test_similarity_returns_empty_result_when_exam_has_no_variant_data(
    client,
):
    response = get_similarity(client, rows=[])

    assert response.status_code == 200

    data = response.json()

    assert data["exam_id"] == 1
    assert data["variant_count"] == 0
    assert data["question_count"] == 0
    assert data["overall_similarity_score"] == 0.0
    assert data["questions"] == []


def test_similarity_returns_404_when_exam_not_owned_by_instructor(
    client,
):
    response = get_similarity(
        client,
        rows=[],
        exam_row=None,
    )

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

    response = get_similarity(
        client,
        rows=rows,
        version_rows=make_version_rows(),
    )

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

    response = get_similarity(
        client,
        rows=rows,
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200

    data = response.json()
    first_question = data["questions"][0]

    assert first_question["variant_stats"][0]["correct_rate"] == 0.9
    assert first_question["variant_stats"][1]["correct_rate"] == 0.4
    assert first_question["similarity_score"] == 0.5
    assert data["overall_similarity_score"] == 0.5


def test_similarity_includes_variant_version_numbers(client):
    rows = make_variant_pair(
        first_correct_count=8,
        second_correct_count=7,
    )

    response = get_similarity(
        client,
        rows=rows,
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200

    variant_stats = response.json()["questions"][0]["variant_stats"]

    assert variant_stats[0]["version_number"] == 1
    assert variant_stats[1]["version_number"] == 2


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

    response = get_similarity(
        client,
        rows=rows,
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["variant_count"] == 2
    assert data["question_count"] == 2
    assert data["questions"][0]["similarity_score"] == 1.0
    assert data["questions"][1]["similarity_score"] == 0.7
    assert data["overall_similarity_score"] == 0.85


def test_similarity_handles_zero_responses_without_dividing_by_zero(
    client,
):
    rows = make_variant_pair(
        first_correct_count=0,
        second_correct_count=0,
        response_count=0,
    )

    response = get_similarity(
        client,
        rows=rows,
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200

    data = response.json()
    first_question = data["questions"][0]

    assert first_question["variant_stats"][0]["correct_rate"] == 0.0
    assert first_question["variant_stats"][1]["correct_rate"] == 0.0
    assert first_question["similarity_score"] == 1.0


def test_similarity_with_only_one_variant_returns_zero_similarity(
    client,
):
    rows = [
        make_analysis_row(
            variant_id=1,
            variant_label="1",
            response_count=10,
            correct_count=8,
        )
    ]

    response = get_similarity(
        client,
        rows=rows,
        version_rows=make_version_rows()[:1],
    )

    assert response.status_code == 200

    data = response.json()

    assert data["variant_count"] == 1
    assert data["question_count"] == 1
    assert data["questions"][0]["similarity_score"] == 0.0
    assert data["overall_similarity_score"] == 0.0


def test_similarity_limits_responses_in_left_join(client):
    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        if "generated_at" in query:
            return make_version_rows()

        return make_variant_pair(
            first_correct_count=0,
            second_correct_count=8,
            response_count=10,
        )

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.return_value = {"exam_id": 1}

    with db_override(mock_db):
        response = client.get(
            SIMILARITY_URL,
            headers=auth_headers(),
        )

    assert response.status_code == 200

    similarity_query = mock_db.fetch.await_args_list[0].args[0]

    assert "LEFT JOIN student_question_response sqr" in similarity_query
    assert (
        "AND sqr.student_exam_result_id IN"
        in similarity_query
    )
    assert "FROM student_exam_result ser" in similarity_query
    assert "JOIN result_upload ru" in similarity_query
    assert "ru.exam_id = $1" in similarity_query
    assert "ru.status = 'processed'" in similarity_query

    assert "ORDER BY latest_ru.upload_id DESC" not in similarity_query
    assert "LIMIT 1" not in similarity_query
    assert (
        "sqr.student_question_response_id IS NULL"
        not in similarity_query
    )
    assert "OR ru.upload_id IS NOT NULL" not in similarity_query


def get_summary(
    client,
    *,
    exam_row={"exam_id": 1},
    variant_row={"variant_id": 1},
    score_rows=None,
    question_rows=None,
    variant_rows=None,
    version_rows=None,
    selected_variant_id=None,
    role: str = "instructor",
):
    score_rows = score_rows if score_rows is not None else []
    question_rows = (
        question_rows if question_rows is not None else []
    )
    variant_rows = variant_rows if variant_rows is not None else []
    version_rows = (
        version_rows if version_rows is not None else []
    )

    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        # match each summary query
        if "generated_at" in query:
            return version_rows
        if "student_question_response sqr" in query:
            return question_rows
        if "JOIN exam_variant ev" in query:
            return variant_rows
        if "ser.variant_id" in query:
            return score_rows
        return []

    async def fetchrow_side_effect(query, *args):
        if "exam_analytics_cache" in query:
            # Default every test to a cache miss so the existing live-
            # computation assertions below keep exercising that path;
            # cache-hit/cache-write behavior gets its own dedicated tests.
            return None
        if "FROM exam_variant" in query:
            return variant_row
        return exam_row

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.side_effect = fetchrow_side_effect

    url = SUMMARY_URL
    if selected_variant_id is not None:
        url = f"{SUMMARY_URL}?variant_id={selected_variant_id}"

    with db_override(mock_db):
        return client.get(
            url,
            headers=auth_headers(role=role),
        )


def test_summary_serves_cached_result_without_recomputing(client):
    """A cache hit (exam_analytics_cache row present) must be returned
    as-is, without issuing any of the live-computation queries."""
    mock_db = AsyncMock()
    cached_summary = {
        "schema_version": EXAM_SUMMARY_SCHEMA_VERSION,
        "exam_id": 1,
        "selected_variant_id": None,
        "student_count": 5,
        "average_percentage": 77.0,
        "standard_deviation": 3.0,
        "median_percentage": 78.0,
        "min_percentage": 60.0,
        "max_percentage": 90.0,
        "score_distribution": [],
        "questions": [],
        "variants": [],
    }

    async def fetchrow_side_effect(query, *args):
        if "exam_analytics_cache" in query:
            return {"summary": json.dumps(cached_summary)}
        if "FROM exam_variant" in query:
            return {"variant_id": 1}
        return {"exam_id": 1}

    mock_db.fetchrow.side_effect = fetchrow_side_effect

    with db_override(mock_db):
        response = client.get(SUMMARY_URL, headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["student_count"] == 5
    assert response.json()["average_percentage"] == 77.0
    # The cache hit must short-circuit before any live-computation fetch().
    assert mock_db.fetch.await_count == 0


def test_summary_populates_cache_on_miss(client):
    """A cache miss on an exam with real results must fall back to live
    computation and write the result through to exam_analytics_cache."""
    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        if "generated_at" in query:
            return []
        if "student_question_response sqr" in query:
            return []
        if "ser.variant_id" in query:
            return [{"variant_id": 1, "variant_label": "1", "percentage": 80.0}]
        return []

    async def fetchrow_side_effect(query, *args):
        if "exam_analytics_cache" in query:
            return None
        if "FROM exam_variant" in query:
            return {"variant_id": 1}
        return {"exam_id": 1}

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.side_effect = fetchrow_side_effect

    with db_override(mock_db):
        response = client.get(SUMMARY_URL, headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["student_count"] == 1

    upsert_calls = [
        call
        for call in mock_db.execute.await_args_list
        if "INSERT INTO exam_analytics_cache" in call.args[0]
    ]
    assert len(upsert_calls) == 1
    assert upsert_calls[0].args[1] == 1  # exam_id


def test_summary_does_not_cache_a_no_results_summary(client):
    """A cache miss on an exam with no processed results yet (its analytics
    page opened before the first upload) must not write an all-zeros
    summary to exam_analytics_cache -- otherwise that zero summary would
    keep being served after results are eventually uploaded, since a first
    upload has no existing cache row to invalidate."""
    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        return []

    async def fetchrow_side_effect(query, *args):
        if "exam_analytics_cache" in query:
            return None
        if "FROM exam_variant" in query:
            return {"variant_id": 1}
        return {"exam_id": 1}

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.side_effect = fetchrow_side_effect

    with db_override(mock_db):
        response = client.get(SUMMARY_URL, headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["student_count"] == 0

    upsert_calls = [
        call
        for call in mock_db.execute.await_args_list
        if "INSERT INTO exam_analytics_cache" in call.args[0]
    ]
    assert upsert_calls == []


def test_summary_returns_empty_state_when_no_results(client):
    response = get_summary(client)

    assert response.status_code == 200

    data = response.json()

    assert data["exam_id"] == 1
    assert data["selected_variant_id"] is None
    assert data["student_count"] == 0
    assert data["average_percentage"] == 0.0
    assert data["standard_deviation"] == 0.0
    assert data["median_percentage"] == 0.0
    assert data["min_percentage"] == 0.0
    assert data["max_percentage"] == 0.0
    assert data["score_distribution"][-1]["label"] == "90-100%"
    assert data["questions"] == []
    assert data["variants"] == []


def test_summary_returns_404_when_exam_not_owned(client):
    response = get_summary(
        client,
        exam_row=None,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam not found"


def test_summary_rejects_admin_user(client):
    response = client.get(
        SUMMARY_URL,
        headers=auth_headers(role="admin"),
    )

    assert response.status_code == 403


def test_summary_rejects_variant_from_another_exam(client):
    response = get_summary(
        client,
        selected_variant_id=99,
        variant_row=None,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Variant not found"


def test_summary_rejects_invalid_variant_id(client):
    response = client.get(
        f"{SUMMARY_URL}?variant_id=0",
        headers=auth_headers(),
    )

    assert response.status_code == 422


def test_summary_calculates_class_statistics(client):
    score_rows = [
        {"variant_id": 1, "percentage": 40.0},
        {"variant_id": 1, "percentage": 60.0},
        {"variant_id": 2, "percentage": 80.0},
        {"variant_id": 2, "percentage": 100.0},
    ]

    question_rows = [
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 1.0,
            "question_type": "mc",
            "general_feedback_correct": "Nice work.",
            "general_feedback_incorrect": "Review chapter 2.",
            "percentage": 40.0,
            "is_correct": False,
            "marks_awarded": 0.0,
            "grading_status": "auto",
        },
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 1.0,
            "question_type": "mc",
            "general_feedback_correct": "Nice work.",
            "general_feedback_incorrect": "Review chapter 2.",
            "percentage": 60.0,
            "is_correct": False,
            "marks_awarded": 0.0,
            "grading_status": "auto",
        },
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 1.0,
            "question_type": "mc",
            "general_feedback_correct": "Nice work.",
            "general_feedback_incorrect": "Review chapter 2.",
            "percentage": 80.0,
            "is_correct": True,
            "marks_awarded": 1.0,
            "grading_status": "auto",
        },
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 1.0,
            "question_type": "mc",
            "general_feedback_correct": "Nice work.",
            "general_feedback_incorrect": "Review chapter 2.",
            "percentage": 100.0,
            "is_correct": True,
            "marks_awarded": 1.0,
            "grading_status": "auto",
        },
    ]

    variant_rows = [
        {
            "variant_id": 1,
            "variant_label": "1",
            "percentage": 40.0,
        },
        {
            "variant_id": 1,
            "variant_label": "1",
            "percentage": 60.0,
        },
        {
            "variant_id": 2,
            "variant_label": "2",
            "percentage": 80.0,
        },
        {
            "variant_id": 2,
            "variant_label": "2",
            "percentage": 100.0,
        },
    ]

    response = get_summary(
        client,
        score_rows=score_rows,
        question_rows=question_rows,
        variant_rows=variant_rows,
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200

    data = response.json()
    question = data["questions"][0]

    assert data["student_count"] == 4
    assert data["average_percentage"] == 70.0
    assert data["standard_deviation"] == 22.36
    assert data["median_percentage"] == 70.0
    assert data["min_percentage"] == 40.0
    assert data["max_percentage"] == 100.0

    assert question["response_count"] == 4
    assert question["correct_count"] == 2
    assert question["difficulty"] == 0.5
    assert question["point_biserial"] == pytest.approx(0.8944)
    assert question["discrimination_index"] == 1.0
    assert question["general_feedback_correct"] == "Nice work."
    assert question["general_feedback_incorrect"] == "Review chapter 2."

    assert data["variants"][0]["variant_label"] == "1"
    assert data["variants"][0]["version_number"] == 1
    assert data["variants"][0]["student_count"] == 2
    assert data["variants"][0]["average_percentage"] == 50.0
    assert data["variants"][0]["median_percentage"] == 50.0
    assert data["variants"][0]["standard_deviation"] == 10.0

    assert data["variants"][1]["variant_label"] == "2"
    assert data["variants"][1]["version_number"] == 2
    assert data["variants"][1]["average_percentage"] == 90.0

    assert sum(
        bucket["count"]
        for bucket in data["score_distribution"]
    ) == 4


def test_summary_histogram_counts_fractional_scores(client):
    score_rows = [
        {"variant_id": 1, "percentage": 49.5},
        {"variant_id": 1, "percentage": 50.0},
        {"variant_id": 1, "percentage": 59.5},
        {"variant_id": 1, "percentage": 60.0},
        {"variant_id": 1, "percentage": 89.5},
        {"variant_id": 1, "percentage": 90.0},
    ]

    variant_rows = [
        {
            "variant_id": row["variant_id"],
            "variant_label": "1",
            "percentage": row["percentage"],
        }
        for row in score_rows
    ]

    response = get_summary(
        client,
        score_rows=score_rows,
        variant_rows=variant_rows,
        version_rows=make_version_rows()[:1],
    )

    assert response.status_code == 200

    data = response.json()

    assert data["student_count"] == 6
    assert data["score_distribution"] == [
        {"label": "0-49%", "count": 1},
        {"label": "50-59%", "count": 2},
        {"label": "60-69%", "count": 1},
        {"label": "70-79%", "count": 0},
        {"label": "80-89%", "count": 1},
        {"label": "90-100%", "count": 1},
    ]

    assert sum(
        bucket["count"]
        for bucket in data["score_distribution"]
    ) == data["student_count"]


def test_summary_filters_results_by_variant(client):
    score_rows = [
        {"variant_id": 2, "percentage": 80.0},
        {"variant_id": 2, "percentage": 100.0},
    ]

    question_rows = [
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 1.0,
            "question_type": "mc",
            "general_feedback_correct": None,
            "general_feedback_incorrect": None,
            "percentage": 80.0,
            "is_correct": True,
            "marks_awarded": 1.0,
            "grading_status": "auto",
        },
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 1.0,
            "question_type": "mc",
            "general_feedback_correct": None,
            "general_feedback_incorrect": None,
            "percentage": 100.0,
            "is_correct": True,
            "marks_awarded": 1.0,
            "grading_status": "auto",
        },
    ]

    variant_rows = [
        {
            "variant_id": 2,
            "variant_label": "2",
            "percentage": 80.0,
        },
        {
            "variant_id": 2,
            "variant_label": "2",
            "percentage": 100.0,
        },
    ]

    response = get_summary(
        client,
        selected_variant_id=2,
        variant_row={"variant_id": 2},
        score_rows=score_rows,
        question_rows=question_rows,
        variant_rows=variant_rows,
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["selected_variant_id"] == 2
    assert data["student_count"] == 2
    assert data["average_percentage"] == 90.0
    assert len(data["variants"]) == 1
    assert data["variants"][0]["variant_id"] == 2


def test_summary_queries_all_processed_uploads(client):
    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        if "generated_at" in query:
            return []
        return []

    async def fetchrow_side_effect(query, *args):
        if "exam_analytics_cache" in query:
            return None
        return {"exam_id": 1}

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.side_effect = fetchrow_side_effect

    with db_override(mock_db):
        response = client.get(
            SUMMARY_URL,
            headers=auth_headers(),
        )

    assert response.status_code == 200

    summary_queries = [
        call.args[0]
        for call in mock_db.fetch.await_args_list
        if "student_exam_result ser" in call.args[0]
    ]

    assert len(summary_queries) == 2

    for query in summary_queries:
        assert "ru.exam_id = $1" in query
        assert "ru.status = 'processed'" in query
        assert "ORDER BY latest_ru.upload_id DESC" not in query
        assert "LIMIT 1" not in query


def test_summary_item_statistics_account_for_partial_credit(client):
    score_rows = [
        {
            "variant_id": 1,
            "variant_label": "1",
            "percentage": 50.0,
        },
        {
            "variant_id": 1,
            "variant_label": "1",
            "percentage": 50.0,
        },
    ]

    question_rows = [
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 2.0,
            "question_type": "mc",
            "general_feedback_correct": None,
            "general_feedback_incorrect": None,
            "percentage": 50.0,
            "is_correct": False,
            "marks_awarded": 1.0,
            "grading_status": "auto",
        },
        {
            "exam_question_id": 10,
            "question_number": 1,
            "question_marks": 2.0,
            "question_type": "mc",
            "general_feedback_correct": None,
            "general_feedback_incorrect": None,
            "percentage": 50.0,
            "is_correct": False,
            "marks_awarded": 1.0,
            "grading_status": "auto",
        },
    ]

    variant_rows = [
        {
            "variant_id": 1,
            "variant_label": "1",
            "percentage": 50.0,
        },
        {
            "variant_id": 1,
            "variant_label": "1",
            "percentage": 50.0,
        },
    ]

    response = get_summary(
        client,
        score_rows=score_rows,
        question_rows=question_rows,
        variant_rows=variant_rows,
        version_rows=make_version_rows()[:1],
    )

    assert response.status_code == 200

    question = response.json()["questions"][0]

    assert question["response_count"] == 2
    assert question["correct_count"] == 0
    assert question["difficulty"] == 0.5
    assert question["point_biserial"] == 0.0
    assert question["discrimination_index"] == 0.0


def test_similarity_queries_all_processed_uploads(client):
    mock_db = AsyncMock()

    async def fetch_side_effect(query, *args):
        if "generated_at" in query:
            return []
        return []

    mock_db.fetch.side_effect = fetch_side_effect
    mock_db.fetchrow.return_value = {"exam_id": 1}

    with db_override(mock_db):
        response = client.get(
            SIMILARITY_URL,
            headers=auth_headers(),
        )

    assert response.status_code == 200

    similarity_query = mock_db.fetch.await_args_list[0].args[0]

    assert "ru.exam_id = $1" in similarity_query
    assert "ru.status = 'processed'" in similarity_query
    assert "ORDER BY latest_ru.upload_id DESC" not in similarity_query
    assert "LIMIT 1" not in similarity_query


def get_course_performance(
    client,
    *,
    course_row={"course_id": 1},
    rows=None,
    query_string="",
    role: str = "instructor",
):
    rows = rows if rows is not None else []

    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = course_row
    mock_db.fetch.return_value = rows

    url = PERFORMANCE_URL
    if query_string:
        url = f"{url}?{query_string}"

    with db_override(mock_db):
        response = client.get(
            url,
            headers=auth_headers(role=role),
        )

    return response, mock_db


def make_performance_rows():
    return [
        {
            "exam_id": 1,
            "exam_title": "Midterm",
            "exam_date": date(2023, 10, 15),
            "offering_id": 10,
            "section": "001",
            "term": "Fall",
            "year": 2023,
            "percentage": 60.0,
        },
        {
            "exam_id": 1,
            "exam_title": "Midterm",
            "exam_date": date(2023, 10, 15),
            "offering_id": 10,
            "section": "001",
            "term": "Fall",
            "year": 2023,
            "percentage": 80.0,
        },
        {
            "exam_id": 2,
            "exam_title": "Midterm",
            "exam_date": date(2024, 10, 15),
            "offering_id": 20,
            "section": "001",
            "term": "Fall",
            "year": 2024,
            "percentage": 70.0,
        },
        {
            "exam_id": 2,
            "exam_title": "Midterm",
            "exam_date": date(2024, 10, 15),
            "offering_id": 20,
            "section": "001",
            "term": "Fall",
            "year": 2024,
            "percentage": 90.0,
        },
    ]


def test_course_performance_compares_exams_across_years(client):
    response, _ = get_course_performance(
        client,
        rows=make_performance_rows(),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["course_id"] == 1
    assert data["exam_count"] == 2

    assert data["exams"][0]["year"] == 2023
    assert data["exams"][0]["student_count"] == 2
    assert data["exams"][0]["average_percentage"] == 70.0
    assert data["exams"][0]["standard_deviation"] == 10.0
    assert data["exams"][0]["median_percentage"] == 70.0

    assert data["exams"][1]["year"] == 2024
    assert data["exams"][1]["student_count"] == 2
    assert data["exams"][1]["average_percentage"] == 80.0


def test_course_performance_queries_all_processed_uploads(client):
    response, mock_db = get_course_performance(
        client,
        rows=[],
    )

    assert response.status_code == 200

    performance_query = mock_db.fetch.await_args.args[0]

    assert "ru.exam_id = e.exam_id" in performance_query
    assert "ru.status = 'processed'" in performance_query
    assert "ORDER BY latest_ru.upload_id DESC" not in performance_query
    assert "LIMIT 1" not in performance_query


def test_course_performance_returns_empty_state(client):
    response, _ = get_course_performance(
        client,
        rows=[],
    )

    assert response.status_code == 200
    assert response.json() == {
        "course_id": 1,
        "exam_count": 0,
        "exams": [],
    }


def test_course_performance_keeps_exam_without_results(client):
    rows = [
        {
            "exam_id": 1,
            "exam_title": "Final",
            "exam_date": date(2024, 12, 10),
            "offering_id": 20,
            "section": "001",
            "term": "Fall",
            "year": 2024,
            "percentage": None,
        }
    ]

    response, _ = get_course_performance(
        client,
        rows=rows,
    )

    assert response.status_code == 200

    exam = response.json()["exams"][0]

    assert exam["student_count"] == 0
    assert exam["average_percentage"] == 0.0
    assert exam["standard_deviation"] == 0.0
    assert exam["median_percentage"] == 0.0


def test_course_performance_passes_filters_to_query(client):
    response, mock_db = get_course_performance(
        client,
        rows=[],
        query_string=(
            "section=001&term=Fall&year=2024&exam_title=Midterm"
        ),
    )

    assert response.status_code == 200

    fetch_args = mock_db.fetch.await_args.args

    assert fetch_args[1:] == (
        1,
        "001",
        "Fall",
        2024,
        "Midterm",
    )


def test_course_performance_returns_404_when_course_not_owned(client):
    response, _ = get_course_performance(
        client,
        course_row=None,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_ta_with_analytics_access_can_open_course_performance(client):
    response, mock_db = get_course_performance(
        client,
        role="ta",
    )

    assert response.status_code == 200
    access_query = mock_db.fetchrow.await_args.args[0]
    assert "user_can_manage_course(c.course_id, $2)" in access_query
    assert (
        "user_can_access_offering(co.offering_id, $2, 'analytics')"
        in access_query
    )


def test_roster_only_ta_cannot_open_course_performance(client):
    response, mock_db = get_course_performance(
        client,
        course_row=None,
        role="ta",
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"
    mock_db.fetch.assert_not_awaited()


def test_course_performance_rejects_admin_user(client):
    response = client.get(
        PERFORMANCE_URL,
        headers=auth_headers(role="admin"),
    )

    assert response.status_code == 403


def test_course_performance_rejects_invalid_year(client):
    response = client.get(
        f"{PERFORMANCE_URL}?year=1800",
        headers=auth_headers(),
    )

    assert response.status_code == 422


def test_similarity_accounts_for_partial_credit(client):
    rows = [
        make_analysis_row(
            variant_id=1,
            variant_label="1",
            response_count=2,
            correct_count=0,
            question_marks=2.0,
            marks_awarded=2.0,
        ),
        make_analysis_row(
            variant_id=2,
            variant_label="2",
            response_count=2,
            correct_count=0,
            question_marks=2.0,
            marks_awarded=4.0,
        ),
    ]

    response = get_similarity(
        client,
        rows=rows,
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200

    question = response.json()["questions"][0]

    assert question["variant_stats"][0]["correct_count"] == 0
    assert question["variant_stats"][0]["correct_rate"] == 0.5
    assert question["variant_stats"][1]["correct_rate"] == 1.0
    assert question["similarity_score"] == 0.5


# ---------------------------------------------------------------------------
# Manually graded questions in the summary
# ---------------------------------------------------------------------------

def _graded_row(
    *,
    exam_question_id,
    student_exam_result_id,
    percentage,
    marks_awarded,
    question_marks=2.0,
    question_number=1,
    is_correct=False,
    grading_status="auto",
):
    return {
        "exam_question_id": exam_question_id,
        "question_number": question_number,
        "question_marks": question_marks,
        "question_type": "mc",
        "general_feedback_correct": None,
        "general_feedback_incorrect": None,
        "student_exam_result_id": student_exam_result_id,
        "percentage": percentage,
        "grading_status": grading_status,
        "is_correct": is_correct,
        "marks_awarded": marks_awarded,
    }


def _score_row(student_exam_result_id, percentage, variant_id=1, variant_label="1"):
    return {
        "student_exam_result_id": student_exam_result_id,
        "variant_id": variant_id,
        "variant_label": variant_label,
        "percentage": percentage,
    }


def test_summary_excludes_a_question_that_is_not_fully_graded(client):
    """Q2 has one graded and one pending response, so it reports no statistics.

    Reporting a difficulty from the single graded response would present a
    figure derived from half the cohort as a real measurement.
    """
    question_rows = [
        _graded_row(
            exam_question_id=10, student_exam_result_id=1,
            percentage=50.0, marks_awarded=2.0, is_correct=True,
        ),
        _graded_row(
            exam_question_id=10, student_exam_result_id=2,
            percentage=0.0, marks_awarded=0.0,
        ),
        _graded_row(
            exam_question_id=11, question_number=2, student_exam_result_id=1,
            percentage=50.0, marks_awarded=2.0, grading_status="graded",
            is_correct=True,
        ),
        _graded_row(
            exam_question_id=11, question_number=2, student_exam_result_id=2,
            percentage=0.0, marks_awarded=0.0, grading_status="pending",
        ),
    ]

    response = get_summary(
        client,
        score_rows=[_score_row(1, 50.0), _score_row(2, 0.0)],
        question_rows=question_rows,
        variant_rows=[_score_row(1, 50.0), _score_row(2, 0.0)],
        version_rows=make_version_rows(),
    )

    assert response.status_code == 200
    data = response.json()

    assert data["questions_awaiting_grading"] == 1
    assert data["responses_awaiting_grading"] == 1

    graded, ungraded = data["questions"]
    assert graded["is_fully_graded"] is True
    assert graded["difficulty"] == 0.5
    assert graded["awaiting_grading_count"] == 0

    assert ungraded["is_fully_graded"] is False
    assert ungraded["difficulty"] is None
    assert ungraded["point_biserial"] is None
    assert ungraded["discrimination_index"] is None
    assert ungraded["awaiting_grading_count"] == 1


def test_summary_rescores_students_over_graded_questions_only(client):
    """While grading is outstanding the stored percentage is provisional.

    Each student answered the 2-mark scanned question correctly, and the
    4-mark hand-graded one is untouched. The stored percentage was written
    against all 6 marks, so it reads 33.33; over the graded question alone
    both students are at 100.
    """
    question_rows = [
        _graded_row(
            exam_question_id=10, student_exam_result_id=1,
            percentage=33.33, marks_awarded=2.0, is_correct=True,
        ),
        _graded_row(
            exam_question_id=10, student_exam_result_id=2,
            percentage=33.33, marks_awarded=2.0, is_correct=True,
        ),
        _graded_row(
            exam_question_id=11, question_number=2, question_marks=4.0,
            student_exam_result_id=1, percentage=33.33, marks_awarded=0.0,
            grading_status="pending",
        ),
        _graded_row(
            exam_question_id=11, question_number=2, question_marks=4.0,
            student_exam_result_id=2, percentage=33.33, marks_awarded=0.0,
            grading_status="pending",
        ),
    ]

    response = get_summary(
        client,
        score_rows=[_score_row(1, 33.33), _score_row(2, 33.33)],
        question_rows=question_rows,
        variant_rows=[_score_row(1, 33.33), _score_row(2, 33.33)],
        version_rows=make_version_rows(),
    )

    data = response.json()
    assert data["student_count"] == 2
    assert data["average_percentage"] == 100.0
    assert data["variants"][0]["average_percentage"] == 100.0


def test_summary_still_counts_students_when_nothing_has_been_graded(client):
    """An exam whose every question is hand graded, straight after import.

    No question is fully graded, so no student can be scored over the graded
    questions and every percentage comes back None. Counting only the students
    who scored reported no students at all, which the analysis page reads as an
    import that produced nothing: it showed "no results yet" and, in that same
    branch, withheld the banner saying grading was what was outstanding.
    """
    question_rows = [
        _graded_row(
            exam_question_id=10, question_marks=4.0,
            student_exam_result_id=1, percentage=0.0, marks_awarded=0.0,
            grading_status="pending",
        ),
        _graded_row(
            exam_question_id=10, question_marks=4.0,
            student_exam_result_id=2, percentage=0.0, marks_awarded=0.0,
            grading_status="pending",
        ),
    ]

    response = get_summary(
        client,
        score_rows=[_score_row(1, 0.0), _score_row(2, 0.0)],
        question_rows=question_rows,
        variant_rows=[_score_row(1, 0.0), _score_row(2, 0.0)],
        version_rows=make_version_rows(),
    )

    data = response.json()
    assert data["student_count"] == 2
    assert data["questions_awaiting_grading"] == 1
    assert data["responses_awaiting_grading"] == 2
    # Nothing is graded, so there is no percentage to report for anyone yet.
    assert data["questions"][0]["difficulty"] is None


def test_summary_trusts_the_stored_percentage_once_nothing_is_pending(client):
    """An exam with nothing awaiting grading reports its stored figures.

    The grading endpoints rewrite total_score/percentage whenever a mark
    changes, so after grading finishes the stored value is authoritative and
    is not recomputed here.
    """
    question_rows = [
        _graded_row(
            exam_question_id=10, student_exam_result_id=1,
            percentage=90.0, marks_awarded=2.0, is_correct=True,
            grading_status="graded",
        ),
        _graded_row(
            exam_question_id=10, student_exam_result_id=2,
            percentage=10.0, marks_awarded=0.0, grading_status="graded",
        ),
    ]

    response = get_summary(
        client,
        score_rows=[_score_row(1, 90.0), _score_row(2, 10.0)],
        question_rows=question_rows,
        variant_rows=[_score_row(1, 90.0), _score_row(2, 10.0)],
        version_rows=make_version_rows(),
    )

    data = response.json()
    assert data["questions_awaiting_grading"] == 0
    assert data["average_percentage"] == 50.0
    assert data["min_percentage"] == 10.0
    assert data["max_percentage"] == 90.0


def test_similarity_skips_a_question_that_is_not_fully_graded(client):
    """An ungraded question would otherwise look perfectly consistent.

    Its awarded marks are zero on every variant until a grader gets to it, so
    every variant's rate matches and the similarity score reads 1.0.
    """
    rows = [
        make_analysis_row(
            variant_id=1, variant_label="1", exam_question_id=10,
            question_number=1, response_count=10, correct_count=5,
        ),
        make_analysis_row(
            variant_id=2, variant_label="2", exam_question_id=10,
            question_number=1, response_count=10, correct_count=5,
        ),
        make_analysis_row(
            variant_id=1, variant_label="1", exam_question_id=11,
            question_number=2, response_count=10, correct_count=0,
            marks_awarded=0.0, pending_count=10,
        ),
        make_analysis_row(
            variant_id=2, variant_label="2", exam_question_id=11,
            question_number=2, response_count=10, correct_count=0,
            marks_awarded=0.0, pending_count=10,
        ),
    ]

    response = get_similarity(client, rows=rows, version_rows=make_version_rows())

    assert response.status_code == 200
    data = response.json()
    assert data["question_count"] == 1
    assert data["questions_awaiting_grading"] == 1
    assert [question["exam_question_id"] for question in data["questions"]] == [10]
    # Both variants still counted, so the variant total is unaffected.
    assert data["variant_count"] == 2


def test_summary_recomputes_when_the_cached_shape_is_older(client):
    """
    exam_analytics_cache stores the whole summary and nothing invalidates it
    when the code changes, so a row cached before the summary grew a field would
    keep being served without it. The version stamp is what turns that into a
    miss.
    """
    mock_db = AsyncMock()
    stale_summary = {
        "exam_id": 1,
        "selected_variant_id": None,
        "student_count": 5,
        "average_percentage": 77.0,
        "standard_deviation": 3.0,
        "median_percentage": 78.0,
        "min_percentage": 60.0,
        "max_percentage": 90.0,
        "score_distribution": [],
        "questions": [],
        "variants": [],
    }

    async def fetchrow_side_effect(query, *args):
        if "exam_analytics_cache" in query:
            return {"summary": json.dumps(stale_summary)}
        if "FROM exam_variant" in query:
            return {"variant_id": 1}
        return {"exam_id": 1}

    mock_db.fetchrow.side_effect = fetchrow_side_effect
    mock_db.fetch.return_value = []

    with db_override(mock_db):
        response = client.get(SUMMARY_URL, headers=auth_headers())

    assert response.status_code == 200
    # Recomputed rather than served: the stale row claimed five students.
    assert response.json()["student_count"] == 0

from contextlib import contextmanager
import os
from unittest.mock import AsyncMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
import pytest

from app.database import get_db
from app.routers.reports import (
    _load_student_question_rows,
    _student_reports_csv,
    router,
)
from app.services.student_reports import (
    build_anonymized_labels,
    calculate_cohort_statistics,
    calculate_item_metrics,
    calculate_midpoint_percentiles,
)


SECRET_KEY = os.environ["JWT_SECRET_KEY"]

reports_app = FastAPI()
reports_app.include_router(router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(reports_app, raise_server_exceptions=False) as test_client:
        yield test_client


def create_test_token(role: str = "instructor"):
    return jwt.encode(
        {
            "sub": "1",
            "firstName": "Ishaan",
            "lastName": "Yadav",
            "role": role,
        },
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers(role: str = "instructor"):
    return {"Authorization": f"Bearer {create_test_token(role)}"}


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    previous_override = reports_app.dependency_overrides.get(get_db)
    reports_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if previous_override is not None:
            reports_app.dependency_overrides[get_db] = previous_override
        else:
            reports_app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def default_db_override():
    with db_override(AsyncMock()):
        yield


def test_cohort_statistics_use_population_standard_deviation():
    stats = calculate_cohort_statistics([60, 80, 100])

    assert stats == {
        "student_count": 3,
        "mean_percentage": 80.0,
        "median_percentage": 80.0,
        "population_sd": 16.33,
        "min_percentage": 60.0,
        "max_percentage": 100.0,
    }


def test_cohort_statistics_are_unavailable_below_two_results():
    stats = calculate_cohort_statistics([75])

    assert stats["student_count"] == 1
    assert stats["mean_percentage"] is None
    assert stats["median_percentage"] is None
    assert stats["population_sd"] is None
    assert stats["min_percentage"] == 75.0
    assert stats["max_percentage"] == 75.0


def test_midpoint_percentile_gives_tied_scores_the_same_value():
    percentiles = calculate_midpoint_percentiles(
        {
            11: 50,
            12: 80,
            13: 80,
            14: 100,
        }
    )

    assert percentiles[11] == 12.5
    assert percentiles[12] == 50.0
    assert percentiles[13] == 50.0
    assert percentiles[14] == 87.5


def test_percentile_is_unavailable_for_one_result():
    assert calculate_midpoint_percentiles({11: 80}) == {11: None}


def test_item_metrics_include_difficulty_point_biserial_and_discrimination():
    rows = []
    percentages = [10, 20, 30, 40, 60, 70, 80, 90]
    outcomes = [False, False, False, False, True, True, True, True]
    for index, (percentage, is_correct) in enumerate(
        zip(percentages, outcomes, strict=True),
        start=1,
    ):
        rows.append(
            {
                "student_exam_result_id": index,
                "percentage": percentage,
                "exam_question_id": 101,
                "is_correct": is_correct,
            }
        )

    metric = calculate_item_metrics(rows)[101]

    assert metric["response_count"] == 8
    assert metric["correct_count"] == 4
    assert metric["item_difficulty"] == 0.5
    assert metric["point_biserial"] is not None
    assert metric["point_biserial"] > 0.8
    assert metric["discrimination_index"] == 1.0
    assert metric["discrimination_unavailable_reason"] is None


def test_item_metrics_explain_unavailable_values():
    rows = [
        {
            "student_exam_result_id": index,
            "percentage": 75,
            "exam_question_id": 101,
            "is_correct": True,
        }
        for index in range(1, 5)
    ]

    metric = calculate_item_metrics(rows)[101]

    assert metric["point_biserial"] is None
    assert "same item outcome" in metric["point_biserial_unavailable_reason"]
    assert metric["discrimination_index"] is None
    assert "at least 8" in metric["discrimination_unavailable_reason"]


def test_anonymized_labels_are_stable_inside_one_export():
    labels = build_anonymized_labels([42, 7, 42])

    assert labels == {
        7: "Student 001",
        42: "Student 002",
    }


def test_csv_export_hides_identity_and_can_hide_answer_key():
    report = {
        "context": {
            "course_code": "COSC 499",
            "course_name": "Capstone",
            "term": "Summer",
            "year": 2026,
            "section": "001",
            "exam_title": "Final",
            "exam_date": None,
        },
        "student": {
            "student_id": 5,
            "student_number": "10010020",
            "first_name": "Fatima",
            "last_name": "Ali",
            "email": "fatima@example.edu",
        },
        "performance": {
            "total_score": 8,
            "total_marks": 10,
            "percentage": 80,
            "percentile": 75,
        },
        "cohort": {
            "mean_percentage": 70,
            "median_percentage": 72,
            "population_sd": 8,
        },
        "questions": [
            {
                "question_number": 1,
                "question_text": "Example?",
                "topics": ["Testing"],
                "selected_answer": {"label": "B", "text": "Selected"},
                "correct_answers": [{"label": "A", "text": "Correct"}],
                "is_correct": False,
                "marks_awarded": 0,
                "marks_possible": 1,
                "item_difficulty": 0.7,
                "point_biserial": 0.2,
                "discrimination_index": 0.5,
            }
        ],
    }

    output = _student_reports_csv(
        [report],
        anonymize=True,
        include_answer_key=False,
    ).decode("utf-8-sig")

    assert "Student 001" in output
    assert "Fatima Ali" not in output
    assert "10010020" not in output
    assert "fatima@example.edu" not in output
    assert "A — Correct" not in output
    assert "B — Selected" in output


def test_availability_returns_reportable_exams_and_student_mapping(client):
    mock_db = AsyncMock()
    mock_db.fetchval.return_value = True
    mock_db.fetchrow.return_value = {
        "offering_id": 10,
        "course_id": 1,
        "term": "Summer",
        "year": 2026,
        "section": "001",
        "offering_status": "active",
        "course_code": "COSC 499",
        "course_name": "Capstone",
        "course_status": "active",
    }
    mock_db.fetch.side_effect = [
        [
            {
                "exam_id": 99,
                "exam_title": "Final",
                "exam_date": None,
                "status": "analytics_available",
                "result_count": 2,
            }
        ],
        [
            {"student_id": 5, "exam_id": 99},
            {"student_id": 6, "exam_id": 99},
        ],
    ]

    with db_override(mock_db):
        response = client.get(
            "/api/v1/reports/offerings/10/availability",
            headers=auth_headers(),
        )

    assert response.status_code == 200
    assert response.json()["exams"][0]["result_count"] == 2
    assert response.json()["student_results"] == [
        {"student_id": 5, "exam_ids": [99]},
        {"student_id": 6, "exam_ids": [99]},
    ]


def test_authorized_non_creator_instructor_can_access_reports(client):
    mock_db = AsyncMock()
    mock_db.fetchval.return_value = True
    mock_db.fetchrow.return_value = {
        "offering_id": 10,
        "course_id": 44,
        "term": "Summer",
        "year": 2026,
        "section": "001",
        "offering_status": "active",
        "course_code": "COSC 499",
        "course_name": "Capstone",
        "course_status": "active",
    }
    mock_db.fetch.side_effect = [
        [
            {
                "exam_id": 99,
                "exam_title": "Final",
                "exam_date": None,
                "status": "analytics_available",
                "result_count": 1,
            }
        ],
        [{"student_id": 5, "exam_id": 99}],
    ]

    with db_override(mock_db):
        response = client.get(
            "/api/v1/reports/offerings/10/availability",
            headers=auth_headers(),
        )

    assert response.status_code == 200
    assert response.json()["exams"][0]["exam_id"] == 99
    mock_db.fetchval.assert_awaited_once_with(
        "SELECT user_can_access_course($1, $2)",
        44,
        1,
    )

    offering_query = mock_db.fetchrow.await_args.args[0]
    assert "created_by_user_id" not in offering_query
    for call in mock_db.fetch.await_args_list:
        assert "e.created_by_user_id" not in call.args[0]


@pytest.mark.asyncio
async def test_question_rows_use_multiple_answer_join_table():
    mock_db = AsyncMock()
    mock_db.fetch.return_value = []

    rows = await _load_student_question_rows(mock_db, 77)

    assert rows == []
    query = mock_db.fetch.await_args.args[0]
    assert "student_response_selected_option" in query
    assert "selected_variant_answer_option_id" not in query


def test_availability_returns_404_for_unowned_offering(client):
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = None

    with db_override(mock_db):
        response = client.get(
            "/api/v1/reports/offerings/10/availability",
            headers=auth_headers(),
        )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course offering not found"


def test_reports_reject_admin_users(client):
    response = client.get(
        "/api/v1/reports/offerings/10/availability",
        headers=auth_headers(role="admin"),
    )

    assert response.status_code == 403

from contextlib import contextmanager
import csv
import io
import os
import uuid
from unittest.mock import AsyncMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
import pytest

import app.routers.reports as reports_router
from app.database import close_db_pool, create_db_pool, get_db, get_pool
from app.routers.reports import (
    PDF_CONTENT_WIDTH,
    QUESTION_TABLE_COLUMN_WIDTHS,
    _build_student_report_from_bundle,
    _bulk_report_filename,
    _format_feedback,
    _individual_report_filename,
    _load_student_question_rows,
    _prepare_exam_bundle,
    _student_reports_csv,
    _student_reports_pdf,
    router,
)
from app.services.student_reports import (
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


def test_midpoint_percentile_handles_large_tied_cohorts():
    scores = {
        result_id: float(result_id // 2)
        for result_id in range(2_000)
    }

    percentiles = calculate_midpoint_percentiles(scores)

    assert percentiles[0] == 0.05
    assert percentiles[1] == 0.05
    assert percentiles[1_000] == 50.05
    assert percentiles[1_999] == 99.95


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
            "anonymous_id": "STU-111111111111111111111111",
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
            "student_count": 2,
            "mean_percentage": 70,
            "median_percentage": 72,
            "population_sd": 8,
        },
        "topics": [
            {
                "topic": "Testing",
                "question_count": 1,
                "correct_count": 0,
                "marks_awarded": 0,
                "marks_possible": 1,
                "percentage": 0,
            }
        ],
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

    assert "STU-111111111111111111111111" in output
    assert "Student 001" not in output
    assert "###10020" not in output
    assert "Fatima Ali" not in output
    assert "10010020" not in output
    assert "fatima@example.edu" not in output
    assert "A — Correct" not in output
    assert "B — Selected" in output


def test_format_feedback_combines_selected_option_and_general_feedback():
    both = _format_feedback(
        {
            "is_correct": True,
            "selected_answer": {"label": "B", "text": "4", "feedback": "Correct choice."},
            "general_feedback_correct": "Nice work.",
            "general_feedback_incorrect": "Try again.",
        }
    )
    assert both == "Correct choice. | Nice work."

    incorrect_only = _format_feedback(
        {
            "is_correct": False,
            "selected_answer": {"label": "A", "text": "3"},
            "general_feedback_correct": "Nice work.",
            "general_feedback_incorrect": "Try again.",
        }
    )
    assert incorrect_only == "Try again."

    no_response = _format_feedback(
        {
            "is_correct": False,
            "selected_answer": None,
            "general_feedback_correct": None,
            "general_feedback_incorrect": None,
        }
    )
    assert no_response == ""

    missing_keys = _format_feedback({"is_correct": True})
    assert missing_keys == ""


def test_csv_export_includes_feedback_gated_by_answer_key():
    def build_report():
        return {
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
                "student_count": 2,
                "mean_percentage": 70,
                "median_percentage": 72,
                "population_sd": 8,
            },
            "topics": [],
            "questions": [
                {
                    "question_number": 1,
                    "question_text": "Example?",
                    "topics": [],
                    "selected_answer": {
                        "label": "B",
                        "text": "Selected",
                        "feedback": "Nice try.",
                    },
                    "correct_answers": [{"label": "A", "text": "Correct"}],
                    "is_correct": False,
                    "marks_awarded": 0,
                    "marks_possible": 1,
                    "general_feedback_correct": "Well done.",
                    "general_feedback_incorrect": "Review chapter 2.",
                    "item_difficulty": 0.7,
                    "point_biserial": 0.2,
                    "discrimination_index": 0.5,
                }
            ],
        }

    shown = _student_reports_csv(
        [build_report()], anonymize=False, include_answer_key=True
    ).decode("utf-8-sig")
    hidden = _student_reports_csv(
        [build_report()], anonymize=False, include_answer_key=False
    ).decode("utf-8-sig")

    shown_rows = list(csv.DictReader(io.StringIO(shown)))
    assert shown_rows[0]["feedback"] == "Nice try. | Review chapter 2."

    hidden_rows = list(csv.DictReader(io.StringIO(hidden)))
    assert hidden_rows[0]["feedback"] == ""


def test_export_filenames_include_context_and_preserve_privacy():
    report = {
        "context": {
            "course_code": "DATA 121",
            "course_name": "Programming Fundamentals",
            "term": "Fall",
            "year": 2026,
            "section": "001",
            "exam_title": "Programming Midterm — Question Shuffle",
            "exam_date": None,
        },
        "student": {
            "student_id": 5,
            "anonymous_id": "STU-222222222222222222222222",
            "student_number": "91000047",
            "first_name": "Leo",
            "last_name": "Brown",
            "email": "leo.brown.91000047@example.edu",
        },
    }

    normal = _individual_report_filename(report, anonymize=False)
    anonymized = _individual_report_filename(report, anonymize=True)
    bulk = _bulk_report_filename([report, report], anonymize=False)
    anonymized_bulk = _bulk_report_filename(
        [report, report],
        anonymize=True,
    )

    assert normal == (
        "DATA_121_Fall_2026_Section_001_"
        "Programming_Midterm_Question_Shuffle_"
        "Leo_Brown_91000047_student_report"
    )
    assert anonymized == (
        "DATA_121_Fall_2026_Section_001_"
        "Programming_Midterm_Question_Shuffle_"
        "STU-222222222222222222222222_anonymized_report"
    )
    assert bulk == (
        "DATA_121_Fall_2026_Section_001_"
        "Programming_Midterm_Question_Shuffle_2_student_reports"
    )
    assert anonymized_bulk == (
        "DATA_121_Fall_2026_Section_001_"
        "Programming_Midterm_Question_Shuffle_"
        "2_anonymized_student_reports"
    )

    for private_value in ("Leo", "Brown", "91000047"):
        assert private_value not in anonymized
        assert private_value not in anonymized_bulk

    assert "STU-222222222222222222222222" in anonymized
    assert "XXX00047" not in anonymized
    assert "Student_001" not in anonymized



def test_anonymized_filename_fails_closed_for_legacy_identity():
    report = {
        "context": {
            "course_code": "DATA 121",
            "course_name": "Programming Fundamentals",
            "term": "Fall",
            "year": 2026,
            "section": "001",
            "exam_title": "Midterm",
            "exam_date": None,
        },
        "student": {
            "student_id": 5,
            "anonymous_id": "S000005",
            "student_number": "91000047",
            "first_name": "Leo",
            "last_name": "Brown",
            "email": "leo@example.edu",
        },
    }

    with pytest.raises(ValueError, match="canonical anonymous_id"):
        _individual_report_filename(report, anonymize=True)

def test_anonymized_csv_masks_number_and_removes_name_and_email():
    report = {
        "context": {
            "course_code": "DATA 121",
            "course_name": "Programming Fundamentals",
            "term": "Fall",
            "year": 2026,
            "section": "001",
            "exam_title": "Midterm",
            "exam_date": None,
        },
        "student": {
            "student_id": 5,
            "anonymous_id": "STU-222222222222222222222222",
            "student_number": "91000047",
            "first_name": "Leo",
            "last_name": "Brown",
            "email": "leo.brown.91000047@example.edu",
        },
        "performance": {
            "total_score": 1,
            "total_marks": 1,
            "percentage": 100,
            "percentile": 100,
        },
        "cohort": {
            "student_count": 1,
            "mean_percentage": None,
            "median_percentage": None,
            "population_sd": None,
        },
        "topics": [],
        "questions": [
            {
                "question_number": 1,
                "question_text": "Example?",
                "topics": [],
                "selected_answer": {"label": "A", "text": "Yes"},
                "correct_answers": [{"label": "A", "text": "Yes"}],
                "is_correct": True,
                "marks_awarded": 1,
                "marks_possible": 1,
                "item_difficulty": 1.0,
                "point_biserial": None,
                "discrimination_index": None,
            }
        ],
    }

    output = _student_reports_csv(
        [report],
        anonymize=True,
        include_answer_key=True,
    ).decode("utf-8-sig")

    assert "STU-222222222222222222222222" in output
    assert "Student 001" not in output
    assert "###00047" not in output
    assert "Leo" not in output
    assert "Brown" not in output
    assert "91000047" not in output
    assert "leo.brown.91000047@example.edu" not in output



def test_anonymized_pdf_uses_canonical_id_without_direct_pii():
    import pypdf

    report = {
        "context": {
            "course_code": "DATA 121",
            "course_name": "Programming Fundamentals",
            "term": "Fall",
            "year": 2026,
            "section": "001",
            "exam_title": "Midterm",
            "exam_date": None,
        },
        "student": {
            "student_id": 5,
            "anonymous_id": "STU-444444444444444444444444",
            "student_number": "91000047",
            "first_name": "Leo",
            "last_name": "Brown",
            "email": "leo.brown.91000047@example.edu",
            "variant_label": "1",
            "generation_id": 2,
        },
        "performance": {
            "total_score": 1,
            "total_marks": 1,
            "percentage": 100,
            "percentile": 100,
        },
        "cohort": {
            "student_count": 1,
            "mean_percentage": 100,
            "median_percentage": 100,
            "population_sd": 0,
        },
        "topics": [],
        "questions": [],
    }

    content = _student_reports_pdf(
        [report],
        anonymize=True,
        include_answer_key=False,
    )
    reader = pypdf.PdfReader(io.BytesIO(content))
    extracted = "\n".join(page.extract_text() or "" for page in reader.pages)

    assert "STU-444444444444444444444444" in extracted
    assert "Leo" not in extracted
    assert "Brown" not in extracted
    assert "91000047" not in extracted
    assert "leo.brown.91000047@example.edu" not in extracted
    assert "Masked student number" not in extracted

def test_pdf_export_uses_wrapped_columns_inside_printable_width():
    report = {
        "context": {
            "course_code": "COSC 499",
            "course_name": "Capstone",
            "term": "Summer",
            "year": 2026,
            "section": "001",
            "exam_title": "Final",
        },
        "student": {
            "student_id": 5,
            "student_number": "10010020",
            "first_name": "Fatima",
            "last_name": "Ali",
            "email": "fatima@example.edu",
            "variant_label": "2",
            "generation_id": 37,
        },
        "performance": {
            "total_score": 8,
            "total_marks": 10,
            "percentage": 80,
            "percentile": 75,
        },
        "cohort": {
            "student_count": 2,
            "mean_percentage": 70,
            "median_percentage": 72,
            "population_sd": 8,
        },
        "topics": [
            {
                "topic": "A deliberately long topic or question group",
                "question_count": 1,
                "correct_count": 1,
                "marks_awarded": 1,
                "marks_possible": 1,
                "percentage": 100,
            }
        ],
        "questions": [
            {
                "question_number": 1,
                "question_text": (
                    "A long question prompt that must wrap instead of "
                    "overlapping the statistic columns?"
                ),
                "topics": ["A deliberately long topic or question group"],
                "selected_answer": {
                    "label": "B",
                    "text": "A selected answer with enough text to wrap",
                },
                "correct_answers": [
                    {
                        "label": "A",
                        "text": "A correct answer with enough text to wrap",
                    }
                ],
                "is_correct": False,
                "marks_awarded": 0,
                "marks_possible": 1,
                "item_difficulty": 0.75,
                "point_biserial": -0.2567,
                "discrimination_index": 0.5,
            }
        ],
    }

    content = _student_reports_pdf(
        [report],
        anonymize=False,
        include_answer_key=True,
    )

    assert content.startswith(b"%PDF")
    assert len(content) > 1000
    assert sum(QUESTION_TABLE_COLUMN_WIDTHS) <= PDF_CONTENT_WIDTH
    assert QUESTION_TABLE_COLUMN_WIDTHS[-2] >= 0.9 * 72
    assert QUESTION_TABLE_COLUMN_WIDTHS[-1] >= 1.0 * 72
    assert len(content) > 4000


def test_pdf_export_includes_feedback_gated_by_answer_key():
    import pypdf

    def build_report():
        return {
            "context": {
                "course_code": "COSC 499",
                "course_name": "Capstone",
                "term": "Summer",
                "year": 2026,
                "section": "001",
                "exam_title": "Final",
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
                "student_count": 2,
                "mean_percentage": 70,
                "median_percentage": 72,
                "population_sd": 8,
            },
            "topics": [],
            "questions": [
                {
                    "question_number": 1,
                    "question_text": "Example?",
                    "topics": [],
                    "selected_answer": {"label": "B", "text": "Selected"},
                    "correct_answers": [{"label": "A", "text": "Correct"}],
                    "is_correct": False,
                    "marks_awarded": 0,
                    "marks_possible": 1,
                    "general_feedback_correct": "Well done.",
                    "general_feedback_incorrect": (
                        "Review the reading on photosynthesis."
                    ),
                    "item_difficulty": 0.7,
                    "point_biserial": 0.2,
                    "discrimination_index": 0.5,
                }
            ],
        }

    def extract_text(content):
        reader = pypdf.PdfReader(io.BytesIO(content))
        return "\n".join(page.extract_text() for page in reader.pages)

    shown = _student_reports_pdf(
        [build_report()], anonymize=False, include_answer_key=True
    )
    hidden = _student_reports_pdf(
        [build_report()], anonymize=False, include_answer_key=False
    )

    shown_text = extract_text(shown)
    hidden_text = extract_text(hidden)

    assert "Review the reading on photosynthesis" in shown_text
    assert "Review the reading on photosynthesis" not in hidden_text
    assert "No label data is available." in shown_text
    assert "Labels" in shown_text
    assert "Topic / group" not in shown_text
    assert "No topic data is available." not in shown_text


def test_filter_options_group_reportable_exams_by_course_offering(client):
    mock_db = AsyncMock()
    mock_db.fetch.return_value = [
        {
            "offering_id": 10,
            "course_id": 1,
            "course_code": "COSC 499",
            "course_name": "Capstone",
            "term": "Summer",
            "year": 2026,
            "section": "001",
            "exam_id": 99,
            "exam_title": "Final",
            "exam_date": None,
            "status": "analytics_available",
            "result_count": 2,
        },
        {
            "offering_id": 10,
            "course_id": 1,
            "course_code": "COSC 499",
            "course_name": "Capstone",
            "term": "Summer",
            "year": 2026,
            "section": "001",
            "exam_id": 98,
            "exam_title": "Midterm",
            "exam_date": None,
            "status": "analytics_available",
            "result_count": 2,
        },
        {
            "offering_id": 20,
            "course_id": 2,
            "course_code": "COSC 341",
            "course_name": "Human Computer Interaction",
            "term": "Winter",
            "year": 2025,
            "section": "002",
            "exam_id": 88,
            "exam_title": "Quiz",
            "exam_date": None,
            "status": "analytics_available",
            "result_count": 1,
        },
    ]

    with db_override(mock_db):
        response = client.get(
            "/api/v1/reports/filters",
            headers=auth_headers(),
        )

    assert response.status_code == 200
    offerings = response.json()["offerings"]
    assert [offering["offering_id"] for offering in offerings] == [10, 20]
    assert [exam["exam_id"] for exam in offerings[0]["exams"]] == [99, 98]
    assert offerings[1]["course_code"] == "COSC 341"
    mock_db.fetch.assert_awaited_once()
    filter_query = mock_db.fetch.await_args.args[0]
    assert "user_can_access_offering(co.offering_id, $1, 'results')" in filter_query
    assert "created_by_user_id" not in filter_query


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
        "SELECT user_can_access_offering($1, $2, $3)",
        10,
        1,
        "results",
    )

    offering_query = mock_db.fetchrow.await_args.args[0]
    assert "created_by_user_id" not in offering_query
    for call in mock_db.fetch.await_args_list:
        assert "e.created_by_user_id" not in call.args[0]


def test_ta_with_results_permission_can_access_offering_reports(client):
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
    mock_db.fetch.side_effect = [[], []]

    with db_override(mock_db):
        response = client.get(
            "/api/v1/reports/offerings/10/availability",
            headers=auth_headers(role="ta"),
        )

    assert response.status_code == 200
    mock_db.fetchval.assert_awaited_once_with(
        "SELECT user_can_access_offering($1, $2, $3)",
        10,
        1,
        "results",
    )


def test_ta_without_results_permission_cannot_discover_offering_reports(client):
    mock_db = AsyncMock()
    mock_db.fetchval.return_value = False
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

    with db_override(mock_db):
        response = client.get(
            "/api/v1/reports/offerings/10/availability",
            headers=auth_headers(role="ta"),
        )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course offering not found"


TA_REPORT_ENDPOINTS = [
    ("GET", "/api/v1/reports/exams/99", None, "application/json"),
    ("GET", "/api/v1/reports/exams/99/students/5", None, "application/json"),
    (
        "GET",
        "/api/v1/reports/exams/99/students/5/csv",
        None,
        "text/csv",
    ),
    (
        "GET",
        "/api/v1/reports/exams/99/students/5/pdf",
        None,
        "application/pdf",
    ),
    (
        "POST",
        "/api/v1/reports/exams/99/bulk/csv",
        {"student_ids": [5]},
        "text/csv",
    ),
    (
        "POST",
        "/api/v1/reports/exams/99/bulk/pdf",
        {"student_ids": [5]},
        "application/pdf",
    ),
]


def _accessible_exam_context():
    return {
        "exam_id": 99,
        "exam_title": "Final",
        "exam_date": None,
        "total_marks": 10,
        "exam_status": "analytics_available",
        "previous_status": "results_imported",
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


def _report_result_row():
    return {
        "student_exam_result_id": 77,
        "student_id": 5,
        "anonymous_id": "STU-333333333333333333333333",
        "student_number": "90000005",
        "first_name": "Taylor",
        "last_name": "Assistant",
        "email": "ta.student@example.edu",
        "variant_id": 3,
        "variant_label": "1",
        "generation_id": 2,
        "total_score": 8,
        "percentage": 80,
    }


@pytest.mark.parametrize(
    ("method", "path", "payload", "content_type"),
    TA_REPORT_ENDPOINTS,
)
def test_ta_with_results_permission_can_access_each_exam_report_endpoint(
    client,
    monkeypatch,
    method,
    path,
    payload,
    content_type,
):
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = _accessible_exam_context()
    mock_db.fetchval.return_value = True

    async def latest_results(_db, _exam_id):
        return [_report_result_row()]

    async def no_rows(_db, _identifier):
        return []

    monkeypatch.setattr(reports_router, "_load_latest_results", latest_results)
    monkeypatch.setattr(reports_router, "_load_item_response_rows", no_rows)
    monkeypatch.setattr(reports_router, "_load_student_question_rows", no_rows)
    if content_type == "application/pdf":
        monkeypatch.setattr(
            reports_router,
            "_student_reports_pdf",
            lambda *_args, **_kwargs: b"%PDF-1.4\n",
        )

    with db_override(mock_db):
        response = client.request(
            method,
            path,
            headers=auth_headers(role="ta"),
            json=payload,
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith(content_type)
    mock_db.fetchval.assert_awaited_once_with(
        "SELECT user_can_access_offering($1, $2, $3)",
        10,
        1,
        "results",
    )


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/reports/exams/99?anonymize=true",
        "/api/v1/reports/exams/99/students/5?anonymize=true",
    ],
)
def test_anonymized_report_api_payloads_remove_direct_student_pii(
    client,
    monkeypatch,
    path,
):
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = _accessible_exam_context()
    mock_db.fetchval.return_value = True

    async def latest_results(_db, _exam_id):
        return [_report_result_row()]

    async def no_rows(_db, _identifier):
        return []

    monkeypatch.setattr(reports_router, "_load_latest_results", latest_results)
    monkeypatch.setattr(reports_router, "_load_item_response_rows", no_rows)
    monkeypatch.setattr(reports_router, "_load_student_question_rows", no_rows)

    with db_override(mock_db):
        response = client.get(path, headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    student = (
        payload["students"][0]
        if "students" in payload
        else payload["student"]
    )

    assert student["anonymous_id"] == "STU-333333333333333333333333"
    assert student["student_number"] is None
    assert student["first_name"] is None
    assert student["last_name"] is None
    assert student["email"] is None

    serialized = response.text
    assert "90000005" not in serialized
    assert "Taylor" not in serialized
    assert "Assistant" not in serialized
    assert "ta.student@example.edu" not in serialized


@pytest.mark.parametrize(
    ("method", "path", "payload", "_content_type"),
    TA_REPORT_ENDPOINTS,
)
def test_ta_without_results_permission_cannot_access_each_exam_report_endpoint(
    client,
    method,
    path,
    payload,
    _content_type,
):
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = _accessible_exam_context()
    mock_db.fetchval.return_value = False

    with db_override(mock_db):
        response = client.request(
            method,
            path,
            headers=auth_headers(role="ta"),
            json=payload,
        )

    assert response.status_code == 404
    assert response.json()["detail"] == "Exam report not found"
    mock_db.fetchval.assert_awaited_once_with(
        "SELECT user_can_access_offering($1, $2, $3)",
        10,
        1,
        "results",
    )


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


def test_csv_export_escapes_spreadsheet_formula_prefixes():
    report = {
        "context": {
            "course_code": "=HYPERLINK(\"https://example.test\")",
            "course_name": "+SUM(1,1)",
            "term": "-1+1",
            "year": 2026,
            "section": "@section",
            "exam_title": "=CMD()",
            "exam_date": None,
        },
        "student": {
            "student_id": 5,
            "student_number": "+91000047",
            "first_name": "=First",
            "last_name": "@Last",
            "email": "-student@example.edu",
        },
        "performance": {
            "total_score": 1,
            "total_marks": 1,
            "percentage": 100,
            "percentile": 100,
        },
        "cohort": {
            "student_count": 1,
            "mean_percentage": None,
            "median_percentage": None,
            "population_sd": None,
        },
        "topics": [],
        "questions": [
            {
                "question_number": 1,
                "question_text": "=2+2",
                "topics": ["+Topic"],
                "selected_answer": {"label": "@A", "text": "-Selected"},
                "correct_answers": [{"label": "=B", "text": "+Correct"}],
                "is_correct": True,
                "marks_awarded": 1,
                "marks_possible": 1,
                "item_difficulty": 1.0,
                "point_biserial": None,
                "discrimination_index": None,
            }
        ],
    }

    output = _student_reports_csv(
        [report],
        anonymize=False,
        include_answer_key=True,
    ).decode("utf-8-sig")
    row = next(csv.DictReader(io.StringIO(output)))

    assert row["course_code"].startswith("'=")
    assert row["course_name"].startswith("'+")
    assert row["term"].startswith("'-")
    assert row["section"].startswith("'@")
    assert row["exam_title"].startswith("'=")
    assert row["student_name"].startswith("'=")
    assert row["student_number"].startswith("'+")
    assert row["email"].startswith("'-")
    assert row["question_text"].startswith("'=")
    assert row["labels"].startswith("'+")
    assert row["selected_answer"].startswith("'@")
    assert row["correct_answer"].startswith("'=")


async def _seed_multi_answer_candidate(db) -> dict:
    """Insert a minimal exam/variant/result chain with a two-option question
    and one already-selected option, shaped like the `candidate` row the
    real-database test below otherwise finds by querying ambient data.

    A fully fresh database (e.g. after `docker compose down -v`) has none of
    that ambient data -- `infrastructure/database/init/` only builds schema
    and a small demo *exam*, never actual `result_upload`/
    `student_question_response` rows -- so the test must be able to build
    its own scenario. Everything here lives inside the caller's
    already-open, later-rolled-back transaction, so it never persists.
    """
    suffix = uuid.uuid4().hex[:8]

    user_id = await db.fetchval(
        """
        INSERT INTO "user" (first_name, last_name, email, password_hash, role)
        VALUES ('Multi', 'Answer', $1, 'not-a-real-hash', 'instructor')
        RETURNING user_id
        """,
        f"multi-answer-{suffix}@example.test",
    )
    course_id = await db.fetchval(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code)
        VALUES ($1, 'Multi-Answer Seed Course', $2)
        RETURNING course_id
        """,
        user_id,
        f"MAS{suffix[:6].upper()}",
    )
    offering_id = await db.fetchval(
        """
        INSERT INTO course_offering (course_id, section, term, year)
        VALUES ($1, '001', 'Winter', 2026)
        RETURNING offering_id
        """,
        course_id,
    )
    exam_id = await db.fetchval(
        """
        INSERT INTO exam (offering_id, created_by_user_id, exam_title, total_marks, status)
        VALUES ($1, $2, 'Multi-Answer Seed Exam', 1, 'ready')
        RETURNING exam_id
        """,
        offering_id,
        user_id,
    )
    question_id = await db.fetchval(
        """
        INSERT INTO question (question_text, difficulty, status)
        VALUES ('Select every correct option.', 'easy', 'active')
        RETURNING question_id
        """
    )
    option_a_id = await db.fetchval(
        """
        INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
        VALUES ($1, 'Option A', 'A', TRUE)
        RETURNING answer_option_id
        """,
        question_id,
    )
    option_b_id = await db.fetchval(
        """
        INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
        VALUES ($1, 'Option B', 'B', TRUE)
        RETURNING answer_option_id
        """,
        question_id,
    )
    exam_question_id = await db.fetchval(
        """
        INSERT INTO exam_question (exam_id, question_id, question_number, marks)
        VALUES ($1, $2, 1, 1)
        RETURNING exam_question_id
        """,
        exam_id,
        question_id,
    )
    variant_id = await db.fetchval(
        """
        INSERT INTO exam_variant (exam_id, variant_label, status)
        VALUES ($1, '1', 'finalized')
        RETURNING variant_id
        """,
        exam_id,
    )
    variant_question_id = await db.fetchval(
        """
        INSERT INTO variant_question (variant_id, exam_question_id, question_number)
        VALUES ($1, $2, 1)
        RETURNING variant_question_id
        """,
        variant_id,
        exam_question_id,
    )
    existing_option_id = await db.fetchval(
        """
        INSERT INTO variant_answer_option (variant_question_id, answer_option_id, option_label)
        VALUES ($1, $2, 'A')
        RETURNING variant_answer_option_id
        """,
        variant_question_id,
        option_a_id,
    )
    alternate_option_id = await db.fetchval(
        """
        INSERT INTO variant_answer_option (variant_question_id, answer_option_id, option_label)
        VALUES ($1, $2, 'B')
        RETURNING variant_answer_option_id
        """,
        variant_question_id,
        option_b_id,
    )
    student_id = await db.fetchval(
        """
        INSERT INTO student (student_number, first_name, last_name, email)
        VALUES ($1, 'Multi', 'Student', $2)
        RETURNING student_id
        """,
        f"MAS{suffix}",
        f"multi-answer-student-{suffix}@example.test",
    )
    upload_id = await db.fetchval(
        """
        INSERT INTO result_upload (exam_id, uploaded_by_user_id, file_name, status)
        VALUES ($1, $2, 'seed.csv', 'processed')
        RETURNING upload_id
        """,
        exam_id,
        user_id,
    )
    student_exam_result_id = await db.fetchval(
        """
        INSERT INTO student_exam_result (upload_id, student_id, variant_id, total_score, percentage)
        VALUES ($1, $2, $3, 1, 100)
        RETURNING student_exam_result_id
        """,
        upload_id,
        student_id,
        variant_id,
    )
    student_question_response_id = await db.fetchval(
        """
        INSERT INTO student_question_response (student_exam_result_id, variant_question_id, is_correct, marks_awarded)
        VALUES ($1, $2, TRUE, 1)
        RETURNING student_question_response_id
        """,
        student_exam_result_id,
        variant_question_id,
    )
    await db.execute(
        """
        INSERT INTO student_response_selected_option (
            student_question_response_id, variant_answer_option_id
        )
        VALUES ($1, $2)
        """,
        student_question_response_id,
        existing_option_id,
    )

    return {
        "student_question_response_id": student_question_response_id,
        "student_exam_result_id": student_exam_result_id,
        "student_id": student_id,
        "exam_id": exam_id,
        "user_id": user_id,
        "existing_option_id": existing_option_id,
        "existing_option_label": "A",
        "alternate_option_id": alternate_option_id,
        "alternate_option_label": "B",
        "exam_question_id": exam_question_id,
    }


@pytest.mark.asyncio
async def test_real_database_report_labels_include_global_and_current_course_only():
    await create_db_pool()
    pool = get_pool()

    try:
        async with pool.acquire() as db:
            transaction = db.transaction()
            await transaction.start()
            try:
                candidate = await _seed_multi_answer_candidate(db)
                scope = await db.fetchrow(
                    """
                    SELECT co.course_id, eq.question_id
                    FROM exam e
                    JOIN course_offering co ON co.offering_id = e.offering_id
                    JOIN exam_question eq ON eq.exam_id = e.exam_id
                    WHERE e.exam_id = $1
                      AND eq.exam_question_id = $2
                    """,
                    int(candidate["exam_id"]),
                    int(candidate["exam_question_id"]),
                )
                assert scope is not None

                suffix = uuid.uuid4().hex[:8]
                foreign_course_id = await db.fetchval(
                    """
                    INSERT INTO course (
                        created_by_user_id,
                        course_name,
                        course_code
                    )
                    VALUES ($1, 'Foreign Label Course', $2)
                    RETURNING course_id
                    """,
                    int(candidate["user_id"]),
                    f"FL{suffix[:6].upper()}",
                )

                own_label_name = f"Own Course {suffix}"
                global_label_name = f"Global {suffix}"
                foreign_label_name = f"Foreign Course {suffix}"

                own_label_id = await db.fetchval(
                    """
                    INSERT INTO question_label (
                        name,
                        scope_type,
                        course_id,
                        created_by_user_id
                    )
                    VALUES ($1, 'course', $2, $3)
                    RETURNING label_id
                    """,
                    own_label_name,
                    int(scope["course_id"]),
                    int(candidate["user_id"]),
                )
                global_label_id = await db.fetchval(
                    """
                    INSERT INTO question_label (
                        name,
                        scope_type,
                        course_id,
                        created_by_user_id
                    )
                    VALUES ($1, 'global', NULL, $2)
                    RETURNING label_id
                    """,
                    global_label_name,
                    int(candidate["user_id"]),
                )
                foreign_label_id = await db.fetchval(
                    """
                    INSERT INTO question_label (
                        name,
                        scope_type,
                        course_id,
                        created_by_user_id
                    )
                    VALUES ($1, 'course', $2, $3)
                    RETURNING label_id
                    """,
                    foreign_label_name,
                    int(foreign_course_id),
                    int(candidate["user_id"]),
                )

                for label_id in (
                    own_label_id,
                    global_label_id,
                    foreign_label_id,
                ):
                    await db.execute(
                        """
                        INSERT INTO question_label_assignment (
                            question_id,
                            label_id
                        )
                        VALUES ($1, $2)
                        """,
                        int(scope["question_id"]),
                        int(label_id),
                    )

                bundle = await _prepare_exam_bundle(
                    db,
                    int(candidate["exam_id"]),
                    int(candidate["user_id"]),
                )
                report = await _build_student_report_from_bundle(
                    db,
                    bundle,
                    int(candidate["student_id"]),
                )
                question = next(
                    item
                    for item in report["questions"]
                    if int(item["exam_question_id"])
                    == int(candidate["exam_question_id"])
                )

                assert set(question["topics"]) == {
                    own_label_name,
                    global_label_name,
                }
                assert foreign_label_name not in question["topics"]
            finally:
                await transaction.rollback()
    finally:
        await close_db_pool()


@pytest.mark.asyncio
async def test_real_database_report_generation_supports_multiple_answers():
    await create_db_pool()
    pool = get_pool()

    try:
        async with pool.acquire() as db:
            transaction = db.transaction()
            await transaction.start()
            try:
                candidate = await db.fetchrow(
                    """
                    SELECT
                        sqr.student_question_response_id,
                        sqr.student_exam_result_id,
                        ser.student_id,
                        ru.exam_id,
                        c.created_by_user_id AS user_id,
                        existing.variant_answer_option_id
                            AS existing_option_id,
                        existing_vao.option_label AS existing_option_label,
                        alternate.variant_answer_option_id
                            AS alternate_option_id,
                        alternate.option_label AS alternate_option_label,
                        vq.exam_question_id
                    FROM student_question_response sqr
                    JOIN student_exam_result ser
                      ON ser.student_exam_result_id =
                         sqr.student_exam_result_id
                    JOIN result_upload ru
                      ON ru.upload_id = ser.upload_id
                     AND ru.status = 'processed'
                    JOIN exam e
                      ON e.exam_id = ru.exam_id
                    JOIN course_offering co
                      ON co.offering_id = e.offering_id
                    JOIN course c
                      ON c.course_id = co.course_id
                    JOIN variant_question vq
                      ON vq.variant_question_id = sqr.variant_question_id
                    JOIN student_response_selected_option existing
                      ON existing.student_question_response_id =
                         sqr.student_question_response_id
                    JOIN variant_answer_option existing_vao
                      ON existing_vao.variant_answer_option_id =
                         existing.variant_answer_option_id
                    JOIN variant_answer_option alternate
                      ON alternate.variant_question_id =
                         sqr.variant_question_id
                     AND alternate.variant_answer_option_id <>
                         existing.variant_answer_option_id
                    LEFT JOIN student_response_selected_option duplicate
                      ON duplicate.student_question_response_id =
                         sqr.student_question_response_id
                     AND duplicate.variant_answer_option_id =
                         alternate.variant_answer_option_id
                    WHERE duplicate.student_question_response_id IS NULL
                      AND c.created_by_user_id IS NOT NULL
                    ORDER BY sqr.student_question_response_id
                    LIMIT 1
                    """
                )

                if candidate is None:
                    candidate = await _seed_multi_answer_candidate(db)

                await db.execute(
                    """
                    INSERT INTO student_response_selected_option (
                        student_question_response_id,
                        variant_answer_option_id
                    )
                    VALUES ($1, $2)
                    ON CONFLICT DO NOTHING
                    """,
                    int(candidate["student_question_response_id"]),
                    int(candidate["alternate_option_id"]),
                )

                bundle = await _prepare_exam_bundle(
                    db,
                    int(candidate["exam_id"]),
                    int(candidate["user_id"]),
                )
                report = await _build_student_report_from_bundle(
                    db,
                    bundle,
                    int(candidate["student_id"]),
                )
                question = next(
                    item
                    for item in report["questions"]
                    if int(item["exam_question_id"])
                    == int(candidate["exam_question_id"])
                )

                selected = question["selected_answer"]
                assert selected is not None
                labels = {
                    label.strip()
                    for label in selected["label"].split(",")
                }
                assert {
                    candidate["existing_option_label"],
                    candidate["alternate_option_label"],
                }.issubset(labels)
            finally:
                await transaction.rollback()
    finally:
        await close_db_pool()


def test_scrubbed_student_normal_export_falls_back_to_canonical_identity():
    report = {
        "context": {
            "course_code": "DATA 121",
            "course_name": "Programming Fundamentals",
            "term": "Fall",
            "year": 2026,
            "section": "001",
            "exam_title": "Archived Midterm",
            "exam_date": None,
        },
        "student": {
            "student_id": 5,
            "anonymous_id": "STU-555555555555555555555555",
            "student_number": None,
            "first_name": "",
            "last_name": "",
            "email": None,
            "variant_label": "1",
            "generation_id": 2,
        },
        "performance": {
            "total_score": 1,
            "total_marks": 1,
            "percentage": 100,
            "percentile": 100,
        },
        "cohort": {
            "student_count": 1,
            "mean_percentage": 100,
            "median_percentage": 100,
            "population_sd": 0,
        },
        "topics": [],
        "questions": [
            {
                "question_number": 1,
                "question_text": "Archived question?",
                "topics": [],
                "selected_answer": None,
                "correct_answers": [],
                "is_correct": False,
                "marks_awarded": 0,
                "marks_possible": 1,
                "item_difficulty": None,
                "point_biserial": None,
                "discrimination_index": None,
            }
        ],
    }

    filename = _individual_report_filename(report, anonymize=False)
    assert "STU-555555555555555555555555" in filename
    assert "None" not in filename

    csv_output = _student_reports_csv(
        [report],
        anonymize=False,
        include_answer_key=False,
    ).decode("utf-8-sig")
    assert "STU-555555555555555555555555" in csv_output
    assert "None" not in csv_output
@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/reports/exams/99?anonymize=true",
        "/api/v1/reports/exams/99/students/5?anonymize=true",
    ],
)
def test_anonymized_report_api_maps_noncanonical_identity_to_409(
    client,
    monkeypatch,
    path,
):
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = _accessible_exam_context()
    mock_db.fetchval.return_value = True

    invalid_row = _report_result_row()
    invalid_row["anonymous_id"] = "S000005"

    async def latest_results(_db, _exam_id):
        return [invalid_row]

    async def no_rows(_db, _identifier):
        return []

    monkeypatch.setattr(reports_router, "_load_latest_results", latest_results)
    monkeypatch.setattr(reports_router, "_load_item_response_rows", no_rows)
    monkeypatch.setattr(reports_router, "_load_student_question_rows", no_rows)

    with db_override(mock_db):
        response = client.get(path, headers=auth_headers())

    assert response.status_code == 409
    assert "canonical anonymous ID" in response.json()["detail"]


@pytest.mark.parametrize(
    ("method", "path", "payload"),
    [
        (
            "GET",
            "/api/v1/reports/exams/99/students/5/csv?anonymize=true",
            None,
        ),
        (
            "GET",
            "/api/v1/reports/exams/99/students/5/pdf?anonymize=true",
            None,
        ),
        (
            "POST",
            "/api/v1/reports/exams/99/bulk/csv",
            {
                "student_ids": [5],
                "anonymize": True,
                "include_answer_key": True,
            },
        ),
        (
            "POST",
            "/api/v1/reports/exams/99/bulk/pdf",
            {
                "student_ids": [5],
                "anonymize": True,
                "include_answer_key": True,
            },
        ),
    ],
)
def test_anonymized_export_routes_map_noncanonical_identity_to_409(
    client,
    monkeypatch,
    method,
    path,
    payload,
):
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = _accessible_exam_context()
    mock_db.fetchval.return_value = True

    invalid_row = _report_result_row()
    invalid_row["anonymous_id"] = "S000005"

    async def latest_results(_db, _exam_id):
        return [invalid_row]

    async def no_rows(_db, _identifier):
        return []

    monkeypatch.setattr(reports_router, "_load_latest_results", latest_results)
    monkeypatch.setattr(reports_router, "_load_item_response_rows", no_rows)
    monkeypatch.setattr(reports_router, "_load_student_question_rows", no_rows)

    with db_override(mock_db):
        response = client.request(
            method,
            path,
            headers=auth_headers(),
            json=payload,
        )

    assert response.status_code == 409
    assert "canonical anonymous ID" in response.json()["detail"]

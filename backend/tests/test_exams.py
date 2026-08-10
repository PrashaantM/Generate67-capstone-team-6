import asyncio
from contextlib import asynccontextmanager, contextmanager
from datetime import date, datetime
import json
import os
from unittest.mock import AsyncMock

import asyncpg
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from jose import jwt

from app.database import get_db
from app.routers.exams import (
    _exam_title_taken,
    delete_exam,
    router,
    unarchive_exam,
    update_exam,
)
from app.schemas.exams import ExamUpdate

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

exams_app = FastAPI()
exams_app.include_router(router, prefix="/api/v1")


@pytest.fixture
def client():
    with TestClient(exams_app, raise_server_exceptions=False) as test_client:
        yield test_client


def create_test_token():
    return jwt.encode(
        {"sub": "1", "firstName": "Khushi", "lastName": "Kishan", "role": "instructor"},
        SECRET_KEY,
        algorithm="HS256",
    )


def auth_headers():
    return {"Authorization": f"Bearer {create_test_token()}"}


def _sample_exam_row(user_id: int, offering_id: int = 2, exam_title: str = "Midterm 1"):
    return {
        "exam_id": 1,
        "offering_id": offering_id,
        "created_by_user_id": user_id,
        "exam_title": exam_title,
        "exam_date": date(2026, 10, 15),
        "instructions": "Answer all questions.",
        "standard_rules": None,
        "integrity_statement": None,
        "total_marks": 100.0,
        "status": "draft",
        "previous_status": None,
        "created_at": datetime(2026, 6, 8, 12, 0, 0),
        "course_id": 10,
        "course_status": "active",
        "offering_status": "active",
    }


def _sample_exam_list_row(user_id: int, offering_id: int = 2, exam_title: str = "Midterm 1"):
    return {
        "exam_id": 1,
        "offering_id": offering_id,
        "created_by_user_id": user_id,
        "exam_title": exam_title,
        "exam_date": date(2026, 10, 15),
        "instructions": "Answer all questions.",
        "total_marks": 100.0,
        "status": "draft",
        "created_at": datetime(2026, 6, 8, 12, 0, 0),
        "course_id": 10,
        "course_name": "Intro to CS",
        "course_code": "COSC 101",
        "course_status": "active",
        "offering_section": "001",
        "offering_term": "Winter",
        "offering_year": 2026,
        "offering_status": "active",
        "created_by_first_name": "Khushi",
        "created_by_last_name": "Kishan",
        "question_count": 3,
        "banks": '[{"bank_id": 4, "bank_name": "Midterm Bank"}]',
    }


def _sample_offering_row(user_id: int = 1, offering_id: int = 2):
    return {
        "offering_id": offering_id,
        "course_id": 10,
        "start_date": date(2026, 9, 1),
        "end_date": date(2026, 12, 15),
        "section": "001",
        "term": "Winter",
        "year": 2026,
        "status": "active",
        "offering_status": "active",
        "course_status": "active",
    }


@asynccontextmanager
async def _fake_transaction():
    yield


def _make_mock_db(fetch_return=None, fetchrow_return=None):
    db = AsyncMock()
    # `db.transaction()` is a plain (non-async) call that returns an async
    # context manager, not a coroutine — AsyncMock's auto-speccing would
    # otherwise make it awaitable instead, so it must be replaced explicitly.
    db.transaction = lambda: _fake_transaction()
    if fetch_return is not None:
        db.fetch.return_value = fetch_return
    if fetchrow_return is not None:
        db.fetchrow.return_value = fetchrow_return
    return db


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = exams_app.dependency_overrides.get(get_db)
    exams_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            exams_app.dependency_overrides[get_db] = prev
        else:
            exams_app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(_make_mock_db()):
        yield


def test_list_exams_returns_exam_list(client):
    with db_override(_make_mock_db(fetch_return=[_sample_exam_list_row(1)])):
        response = client.get("/api/v1/exams", headers=auth_headers())

    assert response.status_code == 200

    data = response.json()

    assert isinstance(data, list)
    assert data[0]["exam_id"] == 1
    assert data[0]["offering_id"] == 2
    assert data[0]["created_by_user_id"] == 1
    assert data[0]["exam_title"] == "Midterm 1"
    assert data[0]["exam_date"] == "2026-10-15"
    assert data[0]["instructions"] == "Answer all questions."
    assert data[0]["total_marks"] == 100.0
    assert data[0]["status"] == "draft"
    assert "created_at" in data[0]
    assert data[0]["course_id"] == 10
    assert data[0]["course_name"] == "Intro to CS"
    assert data[0]["course_code"] == "COSC 101"
    assert data[0]["question_count"] == 3
    assert data[0]["banks"] == [{"bank_id": 4, "bank_name": "Midterm Bank"}]
    # The dashboard buckets other-offering exams off these -- the offering's
    # own identity (rather than just its status) and who created the exam,
    # since course_offering has no per-section instructor column to read.
    assert data[0]["offering_section"] == "001"
    assert data[0]["offering_term"] == "Winter"
    assert data[0]["offering_year"] == 2026
    assert data[0]["offering_status"] == "active"
    assert data[0]["created_by_first_name"] == "Khushi"
    assert data[0]["created_by_last_name"] == "Kishan"


def test_create_exam_returns_draft_exam(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_offering_row(user_id=1, offering_id=2),
        None,
        _sample_exam_row(1),
    ]

    with db_override(mock_db):
        response = client.post(
            "/api/v1/exams",
            headers=auth_headers(),
            json={
                "offering_id": 2,
                "exam_title": "Midterm 1",
                "exam_date": "2026-10-15",
                "instructions": "Answer all questions.",
                "total_marks": 100,
            },
        )

    assert response.status_code == 201

    data = response.json()

    assert data["exam_id"] == 1
    assert data["offering_id"] == 2
    assert data["created_by_user_id"] == 1
    assert data["exam_title"] == "Midterm 1"
    assert data["exam_date"] == "2026-10-15"
    assert data["instructions"] == "Answer all questions."
    assert data["total_marks"] == 100.0
    assert data["status"] == "draft"
    assert "created_at" in data
    assert mock_db.fetchrow.call_count == 3


def test_create_exam_rejects_unowned_offering(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.return_value = None

    with db_override(mock_db):
        response = client.post(
            "/api/v1/exams",
            headers=auth_headers(),
            json={
                "offering_id": 999,
                "exam_title": "Unauthorized Exam",
                "exam_date": "2026-10-15",
                "instructions": "Answer all questions.",
                "total_marks": 100,
            },
        )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course offering not found"
    assert mock_db.fetchrow.call_count == 1


def test_create_exam_rejects_archived_course(client):
    mock_db = _make_mock_db()
    archived_offering = _sample_offering_row(user_id=1, offering_id=2)
    archived_offering["course_status"] = "archived"
    mock_db.fetchrow.return_value = archived_offering

    with db_override(mock_db):
        response = client.post(
            "/api/v1/exams",
            headers=auth_headers(),
            json={
                "offering_id": 2,
                "exam_title": "Midterm 1",
                "exam_date": "2026-10-15",
                "instructions": "Answer all questions.",
                "total_marks": 100,
            },
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"


def test_update_exam_rejects_archived_course(client):
    mock_db = _make_mock_db()
    archived_exam = _sample_exam_row(1)
    archived_exam["course_status"] = "archived"
    mock_db.fetchrow.return_value = archived_exam

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"exam_title": "New Title"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"


def test_update_exam_allows_archiving_under_archived_course(client):
    mock_db = _make_mock_db()
    draft_under_archived_course = _sample_exam_row(1)
    draft_under_archived_course["course_status"] = "archived"

    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    archived["course_status"] = "archived"

    mock_db.fetchrow.side_effect = [draft_under_archived_course, archived]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "archived"},
        )

    assert response.status_code == 200
    assert response.json()["status"] == "archived"


def test_update_exam_rejects_bundled_edits_smuggled_in_with_archiving(client):
    mock_db = _make_mock_db()
    draft_under_archived_course = _sample_exam_row(1)
    draft_under_archived_course["course_status"] = "archived"
    mock_db.fetchrow.return_value = draft_under_archived_course

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"exam_title": "Retitled", "total_marks": 999, "status": "archived"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"


def test_draft_exam_cannot_skip_to_analytics_available(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.return_value = _sample_exam_row(1)

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "analytics_available"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Exam status moves to analytics_available automatically after a results upload"
    )


def test_create_exam_rejects_empty_title(client):
    response = client.post(
        "/api/v1/exams",
        headers=auth_headers(),
        json={
            "offering_id": 2,
            "exam_title": "",
            "total_marks": 100,
        },
    )

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "exam_title"
    assert error["type"] == "string_too_short"


def test_create_exam_rejects_negative_total_marks(client):
    response = client.post(
        "/api/v1/exams",
        headers=auth_headers(),
        json={
            "offering_id": 2,
            "exam_title": "Midterm 1",
            "total_marks": -5,
        },
    )

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "total_marks"
    assert error["type"] == "greater_than_equal"


def test_update_exam_rejects_offering_change(client):
    mock_db = _make_mock_db()

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={
                "offering_id": 3,
            },
        )

    assert response.status_code == 400
    assert response.json()["detail"] == "Offering cannot be changed after exam creation."



def test_create_exam_rejects_date_before_tomorrow(client):
    response = client.post(
        "/api/v1/exams",
        headers=auth_headers(),
        json={
            "offering_id": 2,
            "exam_title": "Past Date Exam",
            "exam_date": "2026-07-01",
            "total_marks": 10,
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Exam date must be tomorrow or later."



def test_update_exam_rejects_date_before_tomorrow(client):
    response = client.patch(
        "/api/v1/exams/1",
        headers=auth_headers(),
        json={
            "exam_date": "2026-07-01",
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Exam date must be tomorrow or later."


def test_create_exam_rejects_duplicate_title(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_offering_row(user_id=1, offering_id=2),
        {"exam_id": 99},
    ]

    with db_override(mock_db):
        response = client.post(
            "/api/v1/exams",
            headers=auth_headers(),
            json={
                "offering_id": 2,
                "exam_title": "Midterm 1",
                "exam_date": "2026-10-15",
                "instructions": "Answer all questions.",
                "total_marks": 100,
            },
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "An exam with this title already exists for this Course Offering"
    title_query = mock_db.fetchrow.call_args_list[1].args[0]
    assert "created_by_user_id" not in title_query
    assert "status != 'archived'" in title_query


def test_update_exam_rejects_duplicate_title(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_exam_row(1),
        {"exam_id": 99},
    ]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={
                "exam_title": "Midterm 1",
            },
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "An exam with this title already exists for this Course Offering"
    title_query = mock_db.fetchrow.call_args_list[1].args[0]
    assert "created_by_user_id" not in title_query
    assert "status != 'archived'" in title_query


def _title_unique_violation():
    exc = asyncpg.UniqueViolationError("duplicate key value violates unique constraint")
    exc.constraint_name = "exam_title_unique_per_offering"
    return exc


def test_create_exam_rejects_title_conflict_from_a_concurrent_insert(client):
    """The pre-check SELECT finds nothing (no visible conflict yet), but the
    INSERT itself hits the DB-level unique index because another request
    inserted the same title in the race window between the two."""
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_offering_row(user_id=1, offering_id=2),
        None,
        _title_unique_violation(),
    ]

    with db_override(mock_db):
        response = client.post(
            "/api/v1/exams",
            headers=auth_headers(),
            json={
                "offering_id": 2,
                "exam_title": "Midterm 1",
                "exam_date": "2026-10-15",
                "instructions": "Answer all questions.",
                "total_marks": 100,
            },
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "An exam with this title already exists for this Course Offering"


def test_update_exam_rejects_title_conflict_from_a_concurrent_insert(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_exam_row(1),
        None,
        _title_unique_violation(),
    ]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={
                "exam_title": "Midterm 1",
            },
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "An exam with this title already exists for this Course Offering"


def test_update_exam_rejects_empty_update(client):
    response = client.patch(
        "/api/v1/exams/1",
        headers=auth_headers(),
        json={},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "No fields to update"


def test_update_exam_rejects_null_title(client):
    response = client.patch(
        "/api/v1/exams/1",
        headers=auth_headers(),
        json={
            "exam_title": None,
        },
    )

    assert response.status_code == 422
    assert "exam_title cannot be null" in response.json()["detail"][0]["msg"]


def test_update_exam_rejects_invalid_status(client):
    response = client.patch(
        "/api/v1/exams/1",
        headers=auth_headers(),
        json={
            "status": "published",
        },
    )

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "status"
    assert error["type"] == "literal_error"


def test_draft_exam_cannot_be_finalized_without_questions(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_exam_row(1),
        {
            "question_count": 0,
            "invalid_question_count": 0,
            "distinct_question_numbers": 0,
            "first_question_number": 0,
            "last_question_number": 0,
            "assigned_total_marks": 0,
        },
    ]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "ready"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Exam cannot be finalized: add at least one question."
    )
    assert mock_db.fetchrow.call_count == 2


def test_draft_exam_cannot_be_finalized_with_invalid_question_order(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_exam_row(1),
        {
            "question_count": 2,
            "invalid_question_count": 0,
            "distinct_question_numbers": 2,
            "first_question_number": 2,
            "last_question_number": 3,
            "assigned_total_marks": 100,
        },
    ]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "ready"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Exam cannot be finalized: save a complete question order starting at 1."
    )


def test_draft_exam_cannot_be_finalized_when_total_marks_do_not_match(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_exam_row(1),
        {
            "question_count": 2,
            "invalid_question_count": 0,
            "distinct_question_numbers": 2,
            "first_question_number": 1,
            "last_question_number": 2,
            "assigned_total_marks": 90,
        },
    ]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "ready"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Exam cannot be finalized: make total marks match the sum of assigned "
        "question marks."
    )


def test_draft_exam_can_be_finalized_when_questions_are_valid(client):
    finalized = _sample_exam_row(1)
    finalized["status"] = "ready"

    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_exam_row(1),
        {
            "question_count": 2,
            "invalid_question_count": 0,
            "distinct_question_numbers": 2,
            "first_question_number": 1,
            "last_question_number": 2,
            "assigned_total_marks": 100,
        },
        finalized,
    ]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "ready"},
        )

    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_draft_exam_can_correct_total_marks_while_finalizing(client):
    finalized = _sample_exam_row(1)
    finalized["status"] = "ready"
    finalized["total_marks"] = 90.0

    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [
        _sample_exam_row(1),
        {
            "question_count": 2,
            "invalid_question_count": 0,
            "distinct_question_numbers": 2,
            "first_question_number": 1,
            "last_question_number": 2,
            "assigned_total_marks": 90,
        },
        finalized,
    ]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "ready", "total_marks": 90},
        )

    assert response.status_code == 200
    assert response.json()["status"] == "ready"
    assert response.json()["total_marks"] == 90.0


def test_ready_exam_cannot_be_structurally_updated(client):
    mock_db = _make_mock_db()
    finalized = _sample_exam_row(1)
    finalized["status"] = "ready"
    mock_db.fetchrow.return_value = finalized

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"exam_title": "Changed"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Ready exams cannot be structurally modified"
    )


def test_ready_exam_instructions_can_be_updated(client):
    mock_db = _make_mock_db()
    finalized = _sample_exam_row(1)
    finalized["status"] = "ready"

    updated = _sample_exam_row(1)
    updated["status"] = "ready"
    updated["instructions"] = "Updated front-page instructions."

    mock_db.fetchrow.side_effect = [finalized, updated]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"instructions": "Updated front-page instructions."},
        )

    assert response.status_code == 200
    assert response.json()["instructions"] == "Updated front-page instructions."


def test_analytics_available_exam_instructions_can_be_updated(client):
    mock_db = _make_mock_db()
    exam = _sample_exam_row(1)
    exam["status"] = "analytics_available"

    updated = _sample_exam_row(1)
    updated["status"] = "analytics_available"
    updated["instructions"] = "Updated front-page instructions."

    mock_db.fetchrow.side_effect = [exam, updated]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"instructions": "Updated front-page instructions."},
        )

    assert response.status_code == 200
    assert response.json()["instructions"] == "Updated front-page instructions."


def test_ready_exam_cannot_combine_instructions_with_other_fields(client):
    mock_db = _make_mock_db()
    finalized = _sample_exam_row(1)
    finalized["status"] = "ready"
    mock_db.fetchrow.return_value = finalized

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"instructions": "Changed", "exam_title": "Changed"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Ready exams cannot be structurally modified"
    )


def test_ready_exam_can_be_archived(client):
    mock_db = _make_mock_db()
    finalized = _sample_exam_row(1)
    finalized["status"] = "ready"

    archived = _sample_exam_row(1)
    archived["status"] = "archived"

    mock_db.fetchrow.side_effect = [finalized, archived]

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"status": "archived"},
        )

    assert response.status_code == 200
    assert response.json()["status"] == "archived"


def test_archived_exam_cannot_be_updated(client):
    mock_db = _make_mock_db()
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    mock_db.fetchrow.return_value = archived

    with db_override(mock_db):
        response = client.patch(
            "/api/v1/exams/1",
            headers=auth_headers(),
            json={"instructions": "Changed"},
        )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived exams cannot be modified"


class _LockedExamDB:
    """Fake DB modeling the `SELECT ... FOR UPDATE OF e` row lock that
    `_require_owned_exam_locked` takes inside `db.transaction()`: acquiring
    the transaction blocks a concurrent caller on a real `asyncio.Lock`
    until the holder commits, so a second request's locked read genuinely
    observes whatever the first request just wrote -- reproducing the
    concurrent ready -> archived race the lock closes."""

    def __init__(self, exam_row):
        self.exam = dict(exam_row)
        self._lock = asyncio.Lock()

    @asynccontextmanager
    async def transaction(self):
        async with self._lock:
            yield

    async def fetchrow(self, query, *args):
        if "FOR UPDATE OF e" in query:
            # Yield here (while still holding the transaction lock) so a
            # concurrent second call actually contends on the lock instead
            # of this request running to completion uncontested.
            await asyncio.sleep(0)
            return dict(self.exam)
        if "LOWER(TRIM(exam_title))" in query:
            return None
        if "UPDATE exam" in query:
            (
                _title_set, _title, _date_set, _exam_date,
                _marks_set, _marks, _instr_set, _instructions,
                status_set, new_status, _exam_id,
                archiving, prev_status_value,
                _rules_set, _rules, _integrity_set, _integrity,
            ) = args
            if status_set:
                self.exam["status"] = new_status
            if archiving:
                self.exam["previous_status"] = prev_status_value
            return dict(self.exam)
        raise AssertionError(f"unexpected fetchrow query: {query}")

    async def execute(self, *args, **kwargs):
        return None


async def test_update_exam_concurrent_archive_requests_do_not_race():
    """Regression test for the update_exam race the `FOR UPDATE OF e` lock
    fixes: two requests concurrently try to archive the same ready exam.
    Without the lock, the second request could read the pre-archive "ready"
    snapshot and redundantly re-apply its own archive/previous_status
    write; with it, the second request's locked read must observe the
    already-committed archive and reject instead."""
    exam_row = _sample_exam_row(1)
    exam_row["status"] = "ready"
    db = _LockedExamDB(exam_row)
    current_user = {"sub": "1", "role": "instructor"}

    first_result, second_result = await asyncio.gather(
        update_exam(1, ExamUpdate(status="archived"), current_user, db),
        update_exam(1, ExamUpdate(status="archived"), current_user, db),
        return_exceptions=True,
    )

    assert not isinstance(first_result, Exception)
    assert first_result["status"] == "archived"

    assert isinstance(second_result, HTTPException)
    assert second_result.status_code == 409
    assert second_result.detail == "Archived exams cannot be modified"

    # The first archive wins outright -- no stale second request overwrites it.
    assert db.exam["status"] == "archived"


class _LockedDeleteDB:
    """Fake DB for a delete_exam vs. unarchive_exam race. Like
    `_LockedExamDB`, `db.transaction()` is backed by a real `asyncio.Lock` so
    a concurrent request's locked read genuinely observes whatever the lock
    holder just committed, instead of a stale pre-transaction snapshot."""

    def __init__(self, exam_row):
        self.exam = dict(exam_row)
        self.assignment_count = 0
        self._lock = asyncio.Lock()

    @asynccontextmanager
    async def transaction(self):
        async with self._lock:
            yield

    async def fetchrow(self, query, *args):
        if "FOR UPDATE OF e" in query:
            await asyncio.sleep(0)
            return dict(self.exam) if self.exam is not None else None
        if "LOWER(TRIM(exam_title))" in query:
            return None
        if "UPDATE exam" in query:
            restored_status, _exam_id = args
            self.exam["status"] = restored_status
            self.exam["previous_status"] = None
            return dict(self.exam)
        raise AssertionError(f"unexpected fetchrow query: {query}")

    async def fetchval(self, query, *args):
        if "student_variant_assignment" in query:
            return self.assignment_count
        raise AssertionError(f"unexpected fetchval query: {query}")

    async def execute(self, query, *args, **kwargs):
        if "DELETE FROM exam" in query:
            self.exam = None
        return None


async def test_delete_exam_concurrent_with_unarchive_does_not_delete_restored_exam():
    """Regression test for the delete_exam race the transaction + row lock
    fixes: one request unarchives an exam (restoring it to "ready")
    while another concurrently tries to permanently delete it. Without the
    lock, delete's status check and its DELETE statement are two independent
    unlocked reads/writes, so the delete could still fire after the
    unarchive commits, silently removing the now-active exam. With the
    lock, delete's read must observe the committed restore and reject
    instead."""
    exam_row = _sample_exam_row(1)
    exam_row["status"] = "archived"
    exam_row["previous_status"] = "ready"
    db = _LockedDeleteDB(exam_row)
    current_user = {"sub": "1", "role": "instructor"}

    unarchive_result, delete_result = await asyncio.gather(
        unarchive_exam(1, current_user, db),
        delete_exam(1, current_user, db),
        return_exceptions=True,
    )

    assert not isinstance(unarchive_result, Exception)
    assert unarchive_result["status"] == "ready"

    assert isinstance(delete_result, HTTPException)
    assert delete_result.status_code == 409
    assert delete_result.detail == "Only draft or archived exams can be deleted"

    # The restored exam survives -- no stale delete removes it.
    assert db.exam is not None
    assert db.exam["status"] == "ready"


def test_unarchive_restores_previous_status(client):
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    archived["previous_status"] = "ready"

    restored = _sample_exam_row(1)
    restored["status"] = "ready"

    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [archived, None, restored]

    with db_override(mock_db):
        response = client.post("/api/v1/exams/1/unarchive", headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_unarchive_rejects_archived_course(client):
    """An exam can be archived while its course was still active, then the
    course gets archived afterwards -- unarchiving must still be blocked,
    the same way every other management action on the exam already is."""
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    archived["previous_status"] = "ready"
    archived["course_status"] = "archived"

    mock_db = _make_mock_db()
    mock_db.fetchrow.return_value = archived

    with db_override(mock_db):
        response = client.post("/api/v1/exams/1/unarchive", headers=auth_headers())

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"


def test_unarchive_allows_exam_in_archived_offering(client):
    """Exams in an archived offering surface under the dashboard's "Other
    Offerings -> Archived Offerings" bucket, where pulling one back is the
    whole point -- so an archived *offering* is deliberately not a blocker,
    unlike an archived course."""
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    archived["previous_status"] = "ready"
    archived["offering_status"] = "archived"
    archived["created_by_user_id"] = 77

    restored = _sample_exam_row(77)
    restored["status"] = "ready"

    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [archived, None, restored]

    with db_override(mock_db):
        response = client.post("/api/v1/exams/1/unarchive", headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_unarchive_allows_another_instructors_exam_in_active_offering(client):
    """A sibling section's exam in a still-active offering. Course access is
    course-wide and archiving/deleting an exam is open to every co-instructor,
    so restoring one has to be too -- otherwise a co-instructor could archive
    a colleague's exam, or delete it outright, but never put it back."""
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    archived["previous_status"] = "ready"
    archived["created_by_user_id"] = 77

    restored = _sample_exam_row(77)
    restored["status"] = "ready"

    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [archived, None, restored]

    with db_override(mock_db):
        response = client.post("/api/v1/exams/1/unarchive", headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_unarchive_allows_own_exam_in_active_offering(client):
    """The ordinary case: an active offering, and the caller archived their
    own exam."""
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    archived["previous_status"] = "draft"

    restored = _sample_exam_row(1)

    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [archived, None, restored]

    with db_override(mock_db):
        response = client.post("/api/v1/exams/1/unarchive", headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["status"] == "draft"


def test_unarchive_rejects_when_title_conflicts_with_active_exam(client):
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    archived["previous_status"] = "ready"

    title_conflict = {"exam_id": 2}

    mock_db = _make_mock_db()
    mock_db.fetchrow.side_effect = [archived, title_conflict]

    with db_override(mock_db):
        response = client.post("/api/v1/exams/1/unarchive", headers=auth_headers())

    assert response.status_code == 409
    assert "already exists" in response.json()["detail"]


def test_delete_draft_exam_succeeds(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.return_value = _sample_exam_row(1)
    mock_db.fetchval.return_value = 0

    with db_override(mock_db):
        response = client.delete("/api/v1/exams/1", headers=auth_headers())

    assert response.status_code == 204
    delete_query = mock_db.execute.await_args_list[0].args[0]
    assert "DELETE FROM exam" in delete_query


def test_delete_archived_exam_succeeds(client):
    mock_db = _make_mock_db()
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    mock_db.fetchrow.return_value = archived
    mock_db.fetchval.return_value = 0

    with db_override(mock_db):
        response = client.delete("/api/v1/exams/1", headers=auth_headers())

    assert response.status_code == 204
    delete_query = mock_db.execute.await_args_list[0].args[0]
    assert "DELETE FROM exam" in delete_query


def test_delete_archived_exam_with_student_assignments_is_rejected(client):
    mock_db = _make_mock_db()
    archived = _sample_exam_row(1)
    archived["status"] = "archived"
    mock_db.fetchrow.return_value = archived
    mock_db.fetchval.return_value = 3

    with db_override(mock_db):
        response = client.delete("/api/v1/exams/1", headers=auth_headers())

    assert response.status_code == 409
    assert "student variant assignments" in response.json()["detail"]
    mock_db.execute.assert_not_awaited()


def test_delete_rejects_non_draft_non_archived_exam(client):
    mock_db = _make_mock_db()
    finalized = _sample_exam_row(1)
    finalized["status"] = "ready"
    mock_db.fetchrow.return_value = finalized

    with db_override(mock_db):
        response = client.delete("/api/v1/exams/1", headers=auth_headers())

    assert response.status_code == 409
    assert response.json()["detail"] == "Only draft or archived exams can be deleted"


def test_unarchive_rejects_non_archived_exam(client):
    mock_db = _make_mock_db()
    mock_db.fetchrow.return_value = _sample_exam_row(1)

    with db_override(mock_db):
        response = client.post("/api/v1/exams/1/unarchive", headers=auth_headers())

    assert response.status_code == 409
    assert response.json()["detail"] == "Only archived exams can be unarchived"

def test_list_exams_supports_course_reverse_lookup(client):
    mock_db = _make_mock_db(fetch_return=[_sample_exam_list_row(1)])

    with db_override(mock_db):
        response = client.get(
            "/api/v1/exams?course_id=7",
            headers=auth_headers(),
        )

    assert response.status_code == 200

    query, *args = mock_db.fetch.await_args.args
    assert "JOIN course_offering co" in query
    assert "co.course_id = $3" in query
    assert args == [1, None, 7, None, None, 0]


def test_list_exams_supports_offering_reverse_lookup(client):
    mock_db = _make_mock_db(fetch_return=[_sample_exam_list_row(1)])

    with db_override(mock_db):
        response = client.get(
            "/api/v1/exams?offering_id=9",
            headers=auth_headers(),
        )

    assert response.status_code == 200

    query, *args = mock_db.fetch.await_args.args
    assert "e.offering_id = $4" in query
    assert args == [1, None, None, 9, None, 0]


def test_list_exams_supports_bounded_pagination(client):
    mock_db = _make_mock_db(fetch_return=[])

    with db_override(mock_db):
        response = client.get(
            "/api/v1/exams?status=ready&limit=25&offset=50",
            headers=auth_headers(),
        )

    assert response.status_code == 200
    assert response.json() == []

    query, *args = mock_db.fetch.await_args.args
    assert "LIMIT COALESCE($5::int" in query
    assert "OFFSET $6::int" in query
    assert args == [1, "ready", None, None, 25, 50]


def test_list_exams_rejects_limit_above_maximum(client):
    response = client.get(
        "/api/v1/exams?limit=201",
        headers=auth_headers(),
    )

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "limit"
    assert error["type"] == "less_than_equal"


def test_list_exams_rejects_negative_offset(client):
    response = client.get(
        "/api/v1/exams?offset=-1",
        headers=auth_headers(),
    )

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "offset"
    assert error["type"] == "greater_than_equal"


class _DuplicateFakeDb:
    """Dispatches on query content so the collision-check loop inside
    `_generate_duplicate_title` (variable number of `fetchrow` calls) can be
    exercised without hardcoding a call count via `side_effect`."""

    def __init__(self, source_row=None, taken_titles=(), target_offering_row=None):
        self.source_row = source_row
        # Titles taken in the *source* offering. Cross-offering duplicates
        # must not collide against these -- see taken_titles_by_offering.
        self.taken_titles = {t.lower() for t in taken_titles}
        self.taken_titles_by_offering = {}
        self.target_offering_row = target_offering_row
        self.title_check_offerings = []
        self.inserted_exam_args = None
        self.execute_calls = []

    def transaction(self):
        return _fake_transaction()

    def _title_taken(self, offering_id, candidate):
        if offering_id in self.taken_titles_by_offering:
            return candidate.lower() in self.taken_titles_by_offering[offering_id]
        return candidate.lower() in self.taken_titles

    async def fetchrow(self, query, *args):
        if "course_status" in query and "FROM exam e" in query:
            return self.source_row
        if "FROM course_offering co" in query and "user_can_access_course" in query:
            return self.target_offering_row
        if "LOWER(TRIM(exam_title))" in query:
            offering_id, candidate = args[0], args[1]
            self.title_check_offerings.append(offering_id)
            return {"exam_id": 999} if self._title_taken(offering_id, candidate) else None
        if "INSERT INTO exam (" in query:
            offering_id, user_id, exam_title, *_rest = args
            self.inserted_exam_args = args
            return {
                "exam_id": 42,
                "offering_id": offering_id,
                "created_by_user_id": user_id,
                "exam_title": exam_title,
                "exam_date": None,
                "instructions": None,
                "total_marks": 0,
                "status": "draft",
                "created_at": datetime(2026, 6, 8, 12, 0, 0),
            }
        raise AssertionError(f"Unexpected fetchrow query: {query}")

    async def execute(self, query, *args):
        self.execute_calls.append((query, args))
        return None


class _DuplicateRetryFakeDb(_DuplicateFakeDb):
    def __init__(self, source_row=None):
        super().__init__(source_row=source_row)
        self.insert_attempts = 0
        self.attempted_titles = []

    async def fetchrow(self, query, *args):
        if "INSERT INTO exam (" in query:
            self.insert_attempts += 1
            self.attempted_titles.append(args[2])
            if self.insert_attempts == 1:
                raise _title_unique_violation()
        return await super().fetchrow(query, *args)


@pytest.mark.asyncio
async def test_duplicate_title_lookup_is_offering_wide_and_ignores_archived_exams():
    db = AsyncMock()
    db.fetchrow.return_value = {"exam_id": 88}

    assert await _exam_title_taken(db, 2, "Midterm (Copy)") is True

    query, *args = db.fetchrow.await_args.args
    assert "created_by_user_id" not in query
    assert "status != 'archived'" in query
    assert args == [2, "Midterm (Copy)"]


def test_duplicate_uses_plain_copy_suffix_when_no_collision(client):
    fake_db = _DuplicateFakeDb(source_row=_sample_exam_row(1, exam_title="Midterm 1"))

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    assert response.json()["exam_title"] == "Midterm 1 (Copy)"


def test_duplicate_lands_in_target_offering_when_requested(client):
    """The dashboard's "Other Offerings" rows duplicate into whichever
    offering the instructor currently has selected, not beside the source."""
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, offering_id=2, exam_title="Midterm 1"),
        target_offering_row=_sample_offering_row(user_id=1, offering_id=5),
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"target_offering_id": 5},
        )

    assert response.status_code == 201
    assert response.json()["offering_id"] == 5
    assert fake_db.inserted_exam_args[0] == 5


def test_duplicate_checks_title_collisions_against_the_target_offering(client):
    """Title uniqueness is per offering. A "(Copy)" already taken in the
    source's offering must not push the target's copy to "(Copy 1)" -- and a
    name free at the source but taken at the target must still be skipped."""
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, offering_id=2, exam_title="Midterm 1"),
        target_offering_row=_sample_offering_row(user_id=1, offering_id=5),
    )
    fake_db.taken_titles_by_offering = {
        2: {"midterm 1 (copy)", "midterm 1 (copy 1)"},
        5: {"midterm 1 (copy)"},
    }

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"target_offering_id": 5},
        )

    assert response.status_code == 201
    assert response.json()["exam_title"] == "Midterm 1 (Copy 1)"
    assert set(fake_db.title_check_offerings) == {5}


def test_duplicate_retry_regenerates_title_in_the_target_offering(client):
    """The unique-violation retry loop has its own title regeneration --
    it has to be scoped to the target offering too, not just the first pass."""
    fake_db = _DuplicateRetryFakeDb(
        source_row=_sample_exam_row(1, offering_id=2, exam_title="Midterm 1"),
    )
    fake_db.target_offering_row = _sample_offering_row(user_id=1, offering_id=5)

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"target_offering_id": 5},
        )

    assert response.status_code == 201
    assert fake_db.inserted_exam_args[0] == 5
    assert set(fake_db.title_check_offerings) == {5}


def test_duplicate_rejects_inaccessible_target_offering(client):
    """_require_owned_offering 404s an offering the caller can't reach, so a
    forged target_offering_id can't drop a copy into someone else's course."""
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, offering_id=2, exam_title="Midterm 1"),
        target_offering_row=None,
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"target_offering_id": 999},
        )

    assert response.status_code == 404
    assert fake_db.inserted_exam_args is None


def test_duplicate_rejects_archived_target_offering(client):
    """You can pull an exam *out* of an archived offering, but never push a
    new draft into one."""
    archived_target = _sample_offering_row(user_id=1, offering_id=5)
    archived_target["offering_status"] = "archived"

    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, offering_id=2, exam_title="Midterm 1"),
        target_offering_row=archived_target,
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"target_offering_id": 5},
        )

    assert response.status_code == 409
    assert fake_db.inserted_exam_args is None


def test_duplicate_pulls_an_exam_out_of_an_archived_source_offering(client):
    """The "Other Offerings -> Archived" rows exist to be duplicated forward.
    Only the target has to be active, so an archived source is not blocked."""
    archived_source = _sample_exam_row(1, offering_id=2, exam_title="Midterm 1")
    archived_source["offering_status"] = "archived"

    fake_db = _DuplicateFakeDb(
        source_row=archived_source,
        target_offering_row=_sample_offering_row(user_id=1, offering_id=5),
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"target_offering_id": 5},
        )

    assert response.status_code == 201
    assert fake_db.inserted_exam_args[0] == 5


def test_duplicate_in_place_still_rejects_an_archived_source_offering(client):
    """Without a target the copy would land in the archived offering itself,
    which is still a write into archived territory."""
    archived_source = _sample_exam_row(1, offering_id=2, exam_title="Midterm 1")
    archived_source["offering_status"] = "archived"

    fake_db = _DuplicateFakeDb(source_row=archived_source)

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 409
    assert fake_db.inserted_exam_args is None


def test_duplicate_rejects_a_target_offering_in_another_course(client):
    """Access to the target isn't enough -- an instructor on two courses must
    not be able to copy one course's exam into the other's offering."""
    other_course_target = _sample_offering_row(user_id=1, offering_id=5)
    other_course_target["course_id"] = 11

    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, offering_id=2, exam_title="Midterm 1"),
        target_offering_row=other_course_target,
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"target_offering_id": 5},
        )

    assert response.status_code == 400
    assert fake_db.inserted_exam_args is None


def test_duplicate_without_target_offering_stays_beside_its_source(client):
    """Every existing caller omits target_offering_id and must be unaffected
    -- no offering-access lookup, copy lands in the source's offering."""
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, offering_id=2, exam_title="Midterm 1"),
    )

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    assert fake_db.inserted_exam_args[0] == 2
    assert set(fake_db.title_check_offerings) == {2}


def test_duplicate_accepts_metadata_in_the_same_transaction(client):
    fake_db = _DuplicateFakeDb(source_row=_sample_exam_row(1, exam_title="Midterm 1"))

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={
                "exam_title": "Edited Midterm",
                "instructions": "Read every question carefully.",
            },
        )

    assert response.status_code == 201
    assert response.json()["exam_title"] == "Edited Midterm"
    assert fake_db.inserted_exam_args[2:4] == (
        "Edited Midterm",
        "Read every question carefully.",
    )


def test_duplicate_rejects_empty_explicit_title(client):
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, exam_title="Midterm 1")
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"exam_title": "", "instructions": ""},
        )

    assert response.status_code == 422
    assert "Exam title" in response.json()["detail"][0]["msg"]


def test_duplicate_retries_explicit_title_with_a_new_unique_candidate(client):
    fake_db = _DuplicateRetryFakeDb(
        source_row=_sample_exam_row(1, exam_title="Midterm 1")
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"exam_title": "Edited Midterm"},
        )

    assert response.status_code == 201
    assert fake_db.attempted_titles == [
        "Edited Midterm",
        "Edited Midterm (Copy)",
    ]
    assert response.json()["exam_title"] == "Edited Midterm (Copy)"


def test_edited_duplicate_clones_questions_options_and_bank_links_setwise(client):
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, exam_title="Midterm 1")
    )

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={
                "edited_questions": {
                    "41": {
                        "question_text": "Edited prompt",
                        "answer_options": [
                            {
                                "answer_option_id": 501,
                                "option_text": "Edited correct answer",
                            }
                        ],
                    }
                }
            },
        )

    assert response.status_code == 201
    clone_queries = [
        (query, args)
        for query, args in fake_db.execute_calls
        if "jsonb_to_recordset" in query
    ]
    assert len(clone_queries) == 1
    clone_query, clone_args = clone_queries[0]
    assert "INSERT INTO question_bank_question" in clone_query
    assert "qbq.question_id = clones.source_question_id" in clone_query
    assert "INSERT INTO answer_option" in clone_query
    assert "INSERT INTO exam_question" in clone_query
    assert json.loads(clone_args[2]) == [
        {
            "exam_question_id": 41,
            "question_text": "Edited prompt",
            "answer_options": [
                {
                    "answer_option_id": 501,
                    "option_text": "Edited correct answer",
                }
            ],
        }
    ]


def test_duplicate_numbers_copies_starting_at_one(client):
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, exam_title="Midterm 1"),
        taken_titles=["Midterm 1 (Copy)"],
    )

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    assert response.json()["exam_title"] == "Midterm 1 (Copy 1)"

    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, exam_title="Midterm 1"),
        taken_titles=["Midterm 1 (Copy)", "Midterm 1 (Copy 1)"],
    )

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.json()["exam_title"] == "Midterm 1 (Copy 2)"


def test_duplicating_a_duplicate_does_not_chain_copy_suffixes(client):
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, exam_title="Midterm 1 (Copy)"),
        taken_titles=["Midterm 1 (Copy)"],
    )

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    assert response.json()["exam_title"] == "Midterm 1 (Copy 1)"


def test_duplicate_truncates_title_to_display_name_limit(client):
    long_title = "A" * 250
    fake_db = _DuplicateFakeDb(source_row=_sample_exam_row(1, exam_title=long_title))

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    new_title = response.json()["exam_title"]
    assert len(new_title) <= 100
    assert new_title == "A" * 93 + " (Copy)"


def test_duplicate_truncates_numbered_copy_to_display_name_limit(client):
    long_title = "A" * 250
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, exam_title=long_title),
        taken_titles=["A" * 93 + " (Copy)"],
    )

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    new_title = response.json()["exam_title"]
    assert len(new_title) <= 100
    assert new_title == "A" * 91 + " (Copy 1)"


class _VariantCopyFakeDb:
    """Simulates the exam/exam_question/exam_variant/variant_question/
    variant_answer_option tables well enough to verify `_copy_exam_variants`
    actually remaps ids correctly, rather than just counting query calls.

    `_copy_exam_variants` now issues set-based INSERT ... SELECT statements
    (bridging old->new rows via variant_label / question_number) instead of
    per-row round trips, so this fake replicates those joins in Python."""

    def __init__(self, source_status="ready"):
        self.source_status = source_status
        self.next_exam_question_id = 100
        self.next_variant_id = 200
        self.next_variant_question_id = 300
        self.exam_questions = {1: [{"exam_question_id": 1, "question_number": 1}]}
        self.variants = {1: [{"variant_id": 10, "variant_label": "V2", "status": "generated"}]}
        self.variant_questions = {10: [{"variant_question_id": 20, "exam_question_id": 1, "question_number": 1}]}
        self.variant_answer_options = {
            20: [
                {"variant_question_id": 20, "answer_option_id": 500, "option_label": "A"},
                {"variant_question_id": 20, "answer_option_id": 501, "option_label": "B"},
            ],
        }
        self.inserted_variants = []
        self.inserted_variant_questions = []
        self.inserted_variant_answer_options = []

    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "course_status" in query and "FROM exam e" in query:
            return {
                "exam_id": 1,
                "offering_id": 2,
                "created_by_user_id": 1,
                "exam_title": "Final Exam",
                "exam_date": None,
                "instructions": None,
                "standard_rules": None,
                "integrity_statement": None,
                "total_marks": 10,
                "status": self.source_status,
                "previous_status": None,
                "created_at": datetime(2026, 6, 8, 12, 0, 0),
                "course_status": "active",
                "offering_status": "active",
            }
        if "LOWER(TRIM(exam_title))" in query:
            return None
        if "INSERT INTO exam (" in query:
            offering_id, user_id, exam_title, instructions, standard_rules, integrity_statement, total_marks = args
            return {
                "exam_id": 999,
                "offering_id": offering_id,
                "created_by_user_id": user_id,
                "exam_title": exam_title,
                "exam_date": None,
                "instructions": instructions,
                "standard_rules": standard_rules,
                "integrity_statement": integrity_statement,
                "total_marks": total_marks,
                "status": "draft",
                "created_at": datetime(2026, 6, 8, 12, 0, 0),
            }
        raise AssertionError(f"Unexpected fetchrow query: {query}")

    async def fetch(self, query, *args):
        if "FROM exam_question" in query:
            return self.exam_questions.get(args[0], [])
        if "FROM exam_variant" in query and "WHERE exam_id" in query:
            return self.variants.get(args[0], [])
        if "FROM variant_question" in query and "WHERE variant_id" in query:
            return self.variant_questions.get(args[0], [])
        if "FROM variant_answer_option" in query:
            results = []
            for vq_id in args[0]:
                results.extend(self.variant_answer_options.get(vq_id, []))
            return results
        raise AssertionError(f"Unexpected fetch query: {query}")

    async def execute(self, query, *args):
        if "INSERT INTO exam_question" in query:
            new_exam_id, source_exam_id = args
            copied = []
            for source_question in self.exam_questions.get(source_exam_id, []):
                new_id = self.next_exam_question_id
                self.next_exam_question_id += 1
                copied.append({"exam_question_id": new_id, "question_number": source_question["question_number"]})
            self.exam_questions[new_exam_id] = copied
            return None

        if "INSERT INTO exam_variant" in query:
            new_exam_id, source_exam_id = args
            copied = []
            for source_variant in self.variants.get(source_exam_id, []):
                new_id = self.next_variant_id
                self.next_variant_id += 1
                copied_variant = {
                    "variant_id": new_id,
                    "variant_label": source_variant["variant_label"],
                    "status": source_variant["status"],
                }
                copied.append(copied_variant)
                self.inserted_variants.append(dict(copied_variant))
            self.variants[new_exam_id] = copied
            return None

        if "INSERT INTO variant_question" in query:
            new_exam_id, source_exam_id = args
            new_variant_id_by_label = {
                variant["variant_label"]: variant["variant_id"]
                for variant in self.variants.get(new_exam_id, [])
            }
            new_exam_question_id_by_number = {
                question["question_number"]: question["exam_question_id"]
                for question in self.exam_questions.get(new_exam_id, [])
            }
            old_question_number_by_id = {
                question["exam_question_id"]: question["question_number"]
                for question in self.exam_questions.get(source_exam_id, [])
            }

            for old_variant in self.variants.get(source_exam_id, []):
                new_variant_id = new_variant_id_by_label.get(old_variant["variant_label"])
                if new_variant_id is None:
                    continue
                for vq in self.variant_questions.get(old_variant["variant_id"], []):
                    question_number = old_question_number_by_id.get(vq["exam_question_id"])
                    new_exam_question_id = new_exam_question_id_by_number.get(question_number)
                    if new_exam_question_id is None:
                        continue
                    new_vq_id = self.next_variant_question_id
                    self.next_variant_question_id += 1
                    new_vq = {
                        "variant_id": new_variant_id,
                        "exam_question_id": new_exam_question_id,
                        "question_number": vq["question_number"],
                        "variant_question_id": new_vq_id,
                    }
                    self.variant_questions.setdefault(new_variant_id, []).append(new_vq)
                    self.inserted_variant_questions.append(new_vq)
            return None

        if "INSERT INTO variant_answer_option" in query:
            new_exam_id, source_exam_id = args
            new_variant_id_by_label = {
                variant["variant_label"]: variant["variant_id"]
                for variant in self.variants.get(new_exam_id, [])
            }

            for old_variant in self.variants.get(source_exam_id, []):
                new_variant_id = new_variant_id_by_label.get(old_variant["variant_label"])
                if new_variant_id is None:
                    continue
                new_vq_id_by_number = {
                    vq["question_number"]: vq["variant_question_id"]
                    for vq in self.variant_questions.get(new_variant_id, [])
                }
                for old_vq in self.variant_questions.get(old_variant["variant_id"], []):
                    new_vq_id = new_vq_id_by_number.get(old_vq["question_number"])
                    if new_vq_id is None:
                        continue
                    for option in self.variant_answer_options.get(old_vq["variant_question_id"], []):
                        self.inserted_variant_answer_options.append(
                            {
                                "variant_question_id": new_vq_id,
                                "answer_option_id": option["answer_option_id"],
                                "option_label": option["option_label"],
                            }
                        )
            return None

        return None


def test_duplicate_copies_variants_with_remapped_ids_when_keep_variants_and_ready(client):
    fake_db = _VariantCopyFakeDb(source_status="ready")

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"keep_variants": True},
        )

    assert response.status_code == 201
    assert len(fake_db.inserted_variants) == 1
    assert fake_db.inserted_variants[0]["variant_label"] == "V2"

    assert len(fake_db.inserted_variant_questions) == 1
    new_variant_question = fake_db.inserted_variant_questions[0]
    # The copied variant_question must point at the *new* exam_question row
    # (id >= 100), not the source's original exam_question_id (1).
    assert new_variant_question["exam_question_id"] >= 100
    assert new_variant_question["question_number"] == 1

    assert len(fake_db.inserted_variant_answer_options) == 2
    copied_labels = sorted(option["option_label"] for option in fake_db.inserted_variant_answer_options)
    assert copied_labels == ["A", "B"]
    for option in fake_db.inserted_variant_answer_options:
        assert option["variant_question_id"] == new_variant_question["variant_question_id"]


def test_duplicate_skips_variants_when_keep_variants_true_but_source_still_draft(client):
    fake_db = _VariantCopyFakeDb(source_status="draft")

    with db_override(fake_db):
        response = client.post(
            "/api/v1/exams/1/duplicate",
            headers=auth_headers(),
            json={"keep_variants": True},
        )

    assert response.status_code == 201
    assert fake_db.inserted_variants == []
    assert fake_db.inserted_variant_questions == []


def test_duplicate_skips_variants_by_default(client):
    fake_db = _VariantCopyFakeDb(source_status="ready")

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    assert fake_db.inserted_variants == []


def test_duplicating_a_numbered_duplicate_bases_off_the_root_title(client):
    fake_db = _DuplicateFakeDb(
        source_row=_sample_exam_row(1, exam_title="Midterm 1 (Copy 3)"),
        taken_titles=["Midterm 1 (Copy)", "Midterm 1 (Copy 1)"],
    )

    with db_override(fake_db):
        response = client.post("/api/v1/exams/1/duplicate", headers=auth_headers())

    assert response.status_code == 201
    assert response.json()["exam_title"] == "Midterm 1 (Copy 2)"

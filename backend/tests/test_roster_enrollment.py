"""Tests for Feature 5 roster enrollment service."""

from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.services.roster_enrollment import (
    RosterEnrollmentConflictError,
    StudentEnrollmentInput,
    enroll_student,
    import_enrollment_rows,
    resolve_or_create_student_id,
    StudentUpdateInput,
    update_student,
    validate_enrollment_rows,
)
from app.services.student_identity import is_canonical_anonymous_id


class FakeEnrollmentDb:
    def __init__(self):
        self.students_by_number = {}
        self.students_by_email = {}
        self.enrollments = set()

    async def fetchrow(self, query, *args):
        if "lower(email)" in query:
            email = args[0].lower()
            number = self.students_by_email.get(email)
            if number is None:
                return None
            return {"student_number": number}

        if "student_number = $1" in query:
            number = args[0]
            student = self.students_by_number.get(number)
            if student is None:
                return None
            return {"student_id": student["student_id"], "email": student["email"]}

        if "offering_roster" in query:
            offering_id, student_id = args
            if (offering_id, student_id) in self.enrollments:
                return {"offering_roster_id": 1}
            return None

        return None

    async def fetch(self, query, *args):
        if "lower(email) = ANY" in query:
            emails, numbers = args
            emails = set(emails)
            numbers = set(numbers)
            return [
                {
                    "student_id": student["student_id"],
                    "student_number": number,
                    "email": student["email"],
                }
                for number, student in self.students_by_number.items()
                if number in numbers or student["email"].lower() in emails
            ]

        if "offering_roster" in query:
            offering_id, student_ids = args
            return [
                {"student_id": student_id}
                for student_id in student_ids
                if (offering_id, student_id) in self.enrollments
            ]

        return []


@pytest.mark.asyncio
async def test_new_student_is_created_with_canonical_anonymous_id_in_insert():
    db = AsyncMock()
    db.fetchrow.side_effect = [None, None, {"student_id": 17}]

    student_id = await resolve_or_create_student_id(
        db,
        StudentEnrollmentInput(
            student_number="12345678",
            first_name="Ada",
            last_name="Lovelace",
            email="ada@example.com",
        ),
    )

    assert student_id == 17
    insert_call = db.fetchrow.await_args_list[2]
    query = insert_call.args[0]
    args = insert_call.args[1:]
    assert "anonymous_id" in query
    assert len(args) == 5
    assert args[:4] == ("12345678", "Ada", "Lovelace", "ada@example.com")
    assert is_canonical_anonymous_id(args[4])
    db.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_validate_enrollment_rows_flags_duplicate_email_conflict():
    db = FakeEnrollmentDb()
    db.students_by_email["other@example.com"] = "87654321"
    db.students_by_number["87654321"] = {
        "student_id": 9,
        "email": "other@example.com",
    }

    errors = await validate_enrollment_rows(
        db,
        offering_id=1,
        rows=[
            (
                2,
                {
                    "student_number": "12345678",
                    "first_name": "A",
                    "last_name": "B",
                    "email": "other@example.com",
                },
            )
        ],
    )

    assert len(errors) == 1
    assert "Email already in use" in errors[0].message


@pytest.mark.asyncio
async def test_validate_enrollment_rows_flags_already_enrolled():
    db = FakeEnrollmentDb()
    db.students_by_number["12345678"] = {
        "student_id": 5,
        "email": "student@example.com",
    }
    db.students_by_email["student@example.com"] = "12345678"
    db.enrollments.add((1, 5))

    errors = await validate_enrollment_rows(
        db,
        offering_id=1,
        rows=[
            (
                2,
                {
                    "student_number": "12345678",
                    "first_name": "A",
                    "last_name": "B",
                    "email": "student@example.com",
                },
            )
        ],
    )

    assert len(errors) == 1
    assert errors[0].message == "Student is already on this roster"


class ReversedReturningRosterDb:
    """
    Fake db for import_enrollment_rows that returns _INSERT_NEW_ROSTER_
    STUDENTS_SQL's RETURNING rows in reverse order, proving the id mapping
    is built from student_number (returned alongside student_id) rather
    than from array position -- Postgres does not guarantee INSERT ...
    SELECT ... FROM UNNEST ... RETURNING preserves source-array order.
    """

    def __init__(self):
        self._next_student_id = 100
        self.executed: list[tuple[str, tuple]] = []

    async def fetchrow(self, query, *args):
        if "FROM course_offering" in query and "FOR UPDATE" in query:
            return {"offering_id": args[0]}
        if "pii_scrubbed_at IS NOT NULL" in query:
            return None
        raise AssertionError(f"Unexpected fetchrow: {query}")

    async def fetch(self, query, *args):
        if "FROM student WHERE student_number = ANY" in query:
            return []  # no pre-existing students -- every row is new

        if "INSERT INTO student" in query:
            student_numbers, _first_names, _last_names, _emails, anonymous_ids = args
            assert len(anonymous_ids) == len(student_numbers)
            assert len(set(anonymous_ids)) == len(anonymous_ids)
            assert all(is_canonical_anonymous_id(value) for value in anonymous_ids)
            rows = []
            for student_number in student_numbers:
                self._next_student_id += 1
                rows.append(
                    {
                        "student_id": self._next_student_id,
                        "student_number": student_number,
                    }
                )
            return list(reversed(rows))

        raise AssertionError(f"Unexpected fetch: {query}")

    async def execute(self, query, *args):
        self.executed.append((query, args))
        return "OK"


@pytest.mark.asyncio
async def test_import_enrollment_rows_is_correct_when_returning_rows_are_reordered():
    db = ReversedReturningRosterDb()

    rows = [
        (2, {"student_number": "S1", "first_name": "A", "last_name": "One", "email": "s1@example.com"}),
        (3, {"student_number": "S2", "first_name": "B", "last_name": "Two", "email": "s2@example.com"}),
        (4, {"student_number": "S3", "first_name": "C", "last_name": "Three", "email": "s3@example.com"}),
    ]

    imported = await import_enrollment_rows(db, offering_id=1, rows=rows)

    assert imported == 3

    # Student ids are assigned 101, 102, 103 in input order (S1, S2, S3)
    # before the fake reverses what it returns. A positional bug would pair
    # S1 with 103 (the last-returned row) instead of its own 101.
    roster_insert = next(
        (query, args)
        for query, args in db.executed
        if "INSERT INTO offering_roster" in query
    )
    _, args = roster_insert
    offering_id, student_ids = args
    assert offering_id == 1
    assert student_ids == [101, 102, 103]


class _PrivacyTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


@pytest.mark.asyncio
async def test_scrubbed_student_profile_cannot_be_reidentified():
    db = AsyncMock()
    db.transaction = MagicMock(return_value=_PrivacyTransaction())
    db.fetchrow.side_effect = [
        {"offering_roster_id": 1},
        None,
        {
            "student_number": None,
            "first_name": None,
            "last_name": None,
            "email": None,
            "pii_scrubbed_at": "2026-08-09T14:00:00Z",
        },
    ]

    with pytest.raises(Exception) as exc_info:
        await update_student(
            db,
            offering_id=11,
            student_id=7,
            instructor_id=2,
            payload=StudentUpdateInput(first_name="Ada"),
        )

    assert getattr(exc_info.value, "status_code", None) == 409
    assert "cannot be re-identified" in str(
        getattr(exc_info.value, "detail", "")
    )
    db.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_manual_enrollment_locks_offering_before_student_resolution():
    db = AsyncMock()
    db.transaction = MagicMock(return_value=_PrivacyTransaction())
    db.fetchrow.side_effect = [
        {"offering_id": 11},
        None,
        None,
        {"student_id": 17},
        None,
    ]

    student_id = await enroll_student(
        db,
        offering_id=11,
        payload=StudentEnrollmentInput(
            student_number="12345678",
            first_name="Ada",
            last_name="Lovelace",
            email="ada@example.com",
        ),
    )

    assert student_id == 17
    queries = [call.args[0] for call in db.fetchrow.await_args_list]
    assert "course_offering" in queries[0]
    assert "FOR UPDATE" in queries[0]
    assert "lower(email)" in queries[1]
    assert "FOR UPDATE" in queries[1]
    db.execute.assert_awaited_once()


def test_roster_mutations_lock_student_rows_for_retention_serialization():
    service = (
        Path(__file__).resolve().parents[1]
        / "app"
        / "services"
        / "roster_enrollment.py"
    ).read_text(encoding="utf-8")

    assert service.count("FOR UPDATE") >= 5
    assert service.count("async with db.transaction()") >= 2
    assert "pii_scrubbed_at" in service
    assert "course_offering WHERE offering_id = $1 FOR UPDATE" in service


@pytest.mark.asyncio
async def test_csv_import_rechecks_scrubbed_roster_after_offering_lock_before_insert():
    db = AsyncMock()
    db.fetchrow.side_effect = [
        {"offering_id": 11},
        {"student_id": 7},
    ]

    with pytest.raises(RosterEnrollmentConflictError) as exc_info:
        await import_enrollment_rows(
            db,
            offering_id=11,
            rows=[
                (
                    2,
                    {
                        "student_number": "12345678",
                        "first_name": "Ada",
                        "last_name": "Lovelace",
                        "email": "ada@example.com",
                    },
                )
            ],
        )

    assert "PII has been scrubbed" in exc_info.value.detail
    queries = [call.args[0] for call in db.fetchrow.await_args_list]
    assert "course_offering" in queries[0]
    assert "FOR UPDATE" in queries[0]
    assert "pii_scrubbed_at IS NOT NULL" in queries[1]
    db.fetch.assert_not_awaited()
    db.execute.assert_not_awaited()

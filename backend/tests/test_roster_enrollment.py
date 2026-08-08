"""Tests for Feature 5 roster enrollment service."""

import pytest

from app.services.roster_enrollment import (
    RosterEnrollmentConflictError,
    StudentEnrollmentInput,
    import_enrollment_rows,
    validate_enrollment_rows,
)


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

    async def fetch(self, query, *args):
        if "FROM student WHERE student_number = ANY" in query:
            return []  # no pre-existing students -- every row is new

        if "INSERT INTO student" in query:
            student_numbers, _first_names, _last_names, _emails = args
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

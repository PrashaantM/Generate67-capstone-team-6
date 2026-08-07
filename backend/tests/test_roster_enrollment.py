"""Tests for Feature 5 roster enrollment service."""

import pytest

from app.services.roster_enrollment import (
    RosterEnrollmentConflictError,
    StudentEnrollmentInput,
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

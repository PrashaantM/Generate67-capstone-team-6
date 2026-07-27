"""Focused regression coverage for newly audited mutation routes."""

from unittest.mock import AsyncMock

import pytest

from app.routers import auth, courses, roster
from app.schemas.courses import CourseCreate
from app.schemas.password_reset import PasswordResetRequest
from app.schemas.roster import RosterEntryCreate


@pytest.mark.asyncio
async def test_password_reset_request_writes_audit_log(monkeypatch):
    db = AsyncMock()
    db.fetchrow.return_value = {"user_id": 42}
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)
    monkeypatch.setattr(auth, "send_password_reset_email", lambda *_: True)

    response = await auth.request_password_reset(
        PasswordResetRequest(email="instructor@example.com"),
        db,
    )

    assert response["message"]
    audit_log.assert_awaited_once_with(
        db,
        action="auth.password_reset.request",
        success=True,
        actor_user_id=42,
        actor_email="instructor@example.com",
        target_type="user",
        target_id=42,
        target_label="instructor@example.com",
        details="requested",
    )


@pytest.mark.asyncio
async def test_roster_student_add_writes_audit_log(monkeypatch):
    db = AsyncMock()
    audit_log = AsyncMock()
    monkeypatch.setattr(roster, "write_audit_log", audit_log)
    monkeypatch.setattr(roster, "_require_offering_owner", AsyncMock())
    monkeypatch.setattr(roster, "enroll_student", AsyncMock(return_value=7))
    db.fetchrow.return_value = {
        "offering_roster_id": 9,
        "offering_id": 10,
        "student_id": 7,
        "student_number": "87654321",
        "first_name": "Grace",
        "last_name": "Hopper",
        "email": "grace@example.com",
        "anonymous_id": "S000007",
        "enrolled_at": None,
    }

    await roster.add_roster_entry(
        10,
        RosterEntryCreate(
            student_number="87654321",
            first_name="Grace",
            last_name="Hopper",
            email="grace@example.com",
        ),
        db,
        {"sub": "2", "role": "instructor"},
    )

    audit_log.assert_awaited_once_with(
        db,
        action="roster.student.add",
        success=True,
        actor_user_id=2,
        target_type="student",
        target_id=7,
        target_label="87654321",
        details="offering_id=10",
    )


@pytest.mark.asyncio
async def test_course_create_writes_audit_log(monkeypatch):
    db = AsyncMock()
    audit_log = AsyncMock()
    monkeypatch.setattr(courses, "write_audit_log", audit_log)
    db.fetchrow.side_effect = [
        None,
        {
            "course_id": 12,
            "created_by_user_id": 2,
            "course_name": "Software Engineering",
            "course_code": "COSC499",
            "course_description": None,
            "status": "active",
        },
    ]

    await courses.create_course(
        CourseCreate(course_name="Software Engineering", course_code="COSC499"),
        {"sub": "2", "role": "instructor"},
        db,
    )

    audit_log.assert_awaited_once_with(
        db,
        action="course.create",
        success=True,
        actor_user_id=2,
        target_type="course",
        target_id=12,
        target_label="COSC499",
    )

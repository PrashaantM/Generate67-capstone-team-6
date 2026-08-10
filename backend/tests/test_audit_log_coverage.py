"""Focused regression coverage for newly audited mutation routes."""

from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.routers import auth, courses, exam_questions, results, roster, variant_assignments
from app.schemas.account_activation import AccountActivationConfirmRequest
from app.schemas.courses import CourseCreate
from app.schemas.password_reset import PasswordResetConfirmRequest, PasswordResetRequest
from app.schemas.roster import RosterEntryCreate
from app.schemas.variant_assignments import VariantAssignmentUpsert


def _async_transaction(db):
    @asynccontextmanager
    async def _txn():
        yield db

    db.transaction = MagicMock(side_effect=lambda: _txn())


@pytest.mark.asyncio
async def test_password_reset_request_for_existing_account_has_no_authenticated_actor(
    monkeypatch,
):
    db = AsyncMock()
    db.fetchrow.return_value = {"user_id": 42, "email": "instructor@example.com"}
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)
    monkeypatch.setattr(auth, "send_password_reset_email", lambda *_: True)

    response = await auth.request_password_reset(
        PasswordResetRequest(email="instructor@example.com"),
        db,
    )

    assert response["message"] == (
        "If an active account exists for that email, "
        "password reset instructions have been sent."
    )
    audit_log.assert_awaited_once_with(
        db,
        action="auth.password_reset.request",
        success=True,
        actor_user_id=None,
        actor_email="instructor@example.com",
        target_type="user",
        target_id=42,
        target_label="instructor@example.com",
        details="unauthenticated_request",
    )


@pytest.mark.asyncio
async def test_password_reset_request_for_unknown_email_has_no_user_target(monkeypatch):
    db = AsyncMock()
    db.fetchrow.return_value = None
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)

    response = await auth.request_password_reset(
        PasswordResetRequest(email="missing@example.com"),
        db,
    )

    assert response["message"] == (
        "If an active account exists for that email, "
        "password reset instructions have been sent."
    )
    audit_log.assert_awaited_once_with(
        db,
        action="auth.password_reset.request",
        success=True,
        actor_user_id=None,
        actor_email="missing@example.com",
        target_type=None,
        target_id=None,
        target_label=None,
        details="unauthenticated_request",
    )


@pytest.mark.asyncio
async def test_password_reset_confirm_writes_audit_log_without_secrets(monkeypatch):
    db = AsyncMock()
    _async_transaction(db)
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)
    monkeypatch.setattr(
        auth,
        "verify_and_lock_otp",
        AsyncMock(
            return_value=(
                {
                    "user_id": 7,
                    "token_id": 3,
                    "role": "instructor",
                    "is_active": True,
                },
                True,
            )
        ),
    )
    monkeypatch.setattr(auth, "hash_password", lambda _password: "hashed")

    response = await auth.confirm_password_reset(
        PasswordResetConfirmRequest(
            email="instructor@example.com",
            otp_code="123456",
            new_password="NewPassword123!",
        ),
        db,
    )

    assert response["message"] == "Password updated successfully"
    kwargs = audit_log.await_args.kwargs
    assert kwargs["action"] == "auth.password_reset.confirm"
    assert kwargs["success"] is True
    assert kwargs["actor_user_id"] == 7
    assert kwargs["target_id"] == 7
    assert "123456" not in str(kwargs)
    assert "NewPassword123!" not in str(kwargs)
    assert "hashed" not in str(kwargs)


@pytest.mark.asyncio
async def test_account_activation_confirm_writes_audit_log_without_secrets(monkeypatch):
    db = AsyncMock()
    _async_transaction(db)
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)
    monkeypatch.setattr(
        auth,
        "verify_and_lock_otp",
        AsyncMock(
            return_value=(
                {
                    "user_id": 9,
                    "token_id": 4,
                    "role": "instructor",
                    "is_active": True,
                    "activated_at": None,
                    "password_hash": "hashed-placeholder",
                },
                True,
            )
        ),
    )
    monkeypatch.setattr(auth, "hash_password", lambda _password: "hashed")
    monkeypatch.setattr(auth, "verify_password", lambda _plain, _hashed: False)

    response = await auth.confirm_account_activation(
        AccountActivationConfirmRequest(
            email="new.instructor@example.com",
            otp_code="654321",
            new_password="ActivateMe123!",
            accept_legal_notice=True,
        ),
        db,
    )

    assert response["message"] == "Account activated successfully"
    kwargs = audit_log.await_args.kwargs
    assert kwargs["action"] == "auth.account_activation.confirm"
    assert kwargs["actor_user_id"] == 9
    assert "654321" not in str(kwargs)
    assert "ActivateMe123!" not in str(kwargs)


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
async def test_roster_import_writes_summary_without_raw_csv(monkeypatch):
    db = AsyncMock()
    _async_transaction(db)
    audit_log = AsyncMock()
    monkeypatch.setattr(roster, "write_audit_log", audit_log)
    monkeypatch.setattr(roster, "_require_offering_owner", AsyncMock())
    monkeypatch.setattr(
        roster,
        "_parse_csv_rows",
        lambda _content: (
            [
                {
                    "student_number": "10000001",
                    "first_name": "Ada",
                    "last_name": "Lovelace",
                    "email": "ada@example.com",
                }
            ],
            [],
        ),
    )
    monkeypatch.setattr(roster, "_validate_enrollment", AsyncMock(return_value=[]))
    monkeypatch.setattr(roster, "_import_rows", AsyncMock(return_value=1))

    file = MagicMock()
    file.filename = "roster.csv"
    file.read = AsyncMock(return_value=b"student_number,first_name,last_name,email\n")

    response = await roster.import_roster_csv(
        15,
        file,
        db,
        {"sub": "2", "role": "instructor"},
    )

    assert response.added == 1
    kwargs = audit_log.await_args.kwargs
    assert kwargs["action"] == "roster.import"
    assert kwargs["success"] is True
    assert kwargs["details"] == "added=1"
    assert "ada@example.com" not in str(kwargs)
    assert "Lovelace" not in str(kwargs)
    assert "student_number,first_name" not in str(kwargs)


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


@pytest.mark.asyncio
async def test_failed_results_upload_audit_omits_pii(monkeypatch):
    """Failed uploads must log error_code but never the student number from the message."""
    from fastapi import HTTPException
    from app.routers.results import _safe_audit_error

    exc = HTTPException(
        status_code=400,
        detail={
            "message": "Row 3: Student 12345678 is not on this offering roster or the roster email does not match.",
            "code": "unrecognized_student",
            "row": 3,
        },
    )

    result_str = _safe_audit_error(99, exc)

    assert "12345678" not in result_str
    assert "unrecognized_student" in result_str
    assert "upload_id=99" in result_str
    assert "row=3" in result_str


def test_safe_audit_error_strips_student_number_from_message():
    """_safe_audit_error must use only the structured code, never the human message."""
    from fastapi import HTTPException
    from app.routers.results import _safe_audit_error

    exc = HTTPException(
        status_code=409,
        detail={
            "message": "Row 5: Student 12345678 already has a result for this exam.",
            "code": "duplicate_result",
            "row": 5,
        },
    )
    details = _safe_audit_error(42, exc)

    assert "12345678" not in details
    assert "duplicate_result" in details
    assert "upload_id=42" in details
    assert "row=5" in details


@pytest.mark.asyncio
async def test_exam_question_remove_writes_audit_log(monkeypatch):
    db = AsyncMock()
    audit_log = AsyncMock()
    monkeypatch.setattr(exam_questions, "write_audit_log", audit_log)
    monkeypatch.setattr(
        exam_questions,
        "_require_owned_exam",
        AsyncMock(return_value={"exam_id": 20, "status": "draft"}),
    )
    monkeypatch.setattr(exam_questions, "_require_draft_exam", lambda _exam: None)
    db.fetchrow.return_value = {"exam_question_id": 88}

    await exam_questions.remove_exam_question(
        20,
        88,
        {"sub": "2", "role": "instructor"},
        db,
    )

    audit_log.assert_awaited_once_with(
        db,
        action="exam.question.remove",
        success=True,
        actor_user_id=2,
        target_type="exam_question",
        target_id=88,
        details="exam_id=20",
    )


@pytest.mark.asyncio
async def test_variant_assignment_upsert_writes_audit_log(monkeypatch):
    db = AsyncMock()
    _async_transaction(db)
    audit_log = AsyncMock()
    monkeypatch.setattr(variant_assignments, "write_audit_log", audit_log)
    monkeypatch.setattr(
        variant_assignments,
        "_require_owned_exam",
        AsyncMock(return_value={"exam_id": 20, "offering_id": 3}),
    )
    monkeypatch.setattr(variant_assignments, "lock_exam_history", AsyncMock())
    monkeypatch.setattr(variant_assignments, "_require_roster_student", AsyncMock())
    monkeypatch.setattr(variant_assignments, "_require_exam_variant", AsyncMock())
    monkeypatch.setattr(
        variant_assignments,
        "_ensure_assignment_has_no_result",
        AsyncMock(),
    )
    db.fetchrow.return_value = {"assignment_id": 11}
    monkeypatch.setattr(
        variant_assignments,
        "_fetch_assignment",
        AsyncMock(return_value={"assignment_id": 11, "student_id": 4, "variant_id": 6}),
    )
    monkeypatch.setattr(
        variant_assignments,
        "_enrich_assignments_with_version_numbers",
        AsyncMock(
            return_value=[{"assignment_id": 11, "student_id": 4, "variant_id": 6}]
        ),
    )

    await variant_assignments.upsert_variant_assignment(
        20,
        4,
        VariantAssignmentUpsert(variant_id=6),
        {"sub": "2", "role": "instructor"},
        db,
    )

    kwargs = audit_log.await_args.kwargs
    assert kwargs["action"] == "exam.variant_assignment.upsert"
    assert kwargs["success"] is True
    assert kwargs["details"] == "exam_id=20; variant_id=6"
    assert kwargs["target_id"] == 4


@pytest.mark.asyncio
async def test_password_reset_request_writes_exactly_one_audit_entry(monkeypatch):
    db = AsyncMock()
    db.fetchrow.return_value = {"user_id": 42, "email": "instructor@example.com"}
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)
    monkeypatch.setattr(auth, "send_password_reset_email", lambda *_: True)

    await auth.request_password_reset(
        PasswordResetRequest(email="instructor@example.com"),
        db,
    )

    assert audit_log.await_count == 1


@pytest.mark.asyncio
async def test_write_audit_log_does_not_raise_on_db_failure():
    """write_audit_log silently swallows db failures per its docstring."""
    from app.services.audit_log import write_audit_log as _write

    db = AsyncMock()
    db.execute = AsyncMock(side_effect=RuntimeError("connection lost"))

    await _write(db, action="test.action", success=True, actor_user_id=1)


@pytest.mark.asyncio
async def test_write_audit_log_logs_a_warning_on_db_failure(caplog):
    """A swallowed audit-write failure must still be observable via logs — the
    caller (and anyone debugging missing audit rows) shouldn't have to guess
    that a write silently failed."""
    from app.services.audit_log import write_audit_log as _write

    db = AsyncMock()
    db.execute = AsyncMock(side_effect=RuntimeError("connection lost"))

    with caplog.at_level("WARNING"):
        await _write(db, action="test.action", success=True, actor_user_id=1)

    assert any(
        "Failed to write audit log entry" in record.message and "test.action" in record.message
        for record in caplog.records
    )


@pytest.mark.asyncio
async def test_failed_otp_password_reset_writes_audit(monkeypatch):
    """Invalid OTP on password reset writes an audit entry with success=False."""
    from fastapi import HTTPException

    db = AsyncMock()
    _async_transaction(db)
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)
    monkeypatch.setattr(
        auth,
        "verify_and_lock_otp",
        AsyncMock(
            return_value=(
                {
                    "user_id": 5,
                    "token_id": 2,
                    "role": "instructor",
                    "is_active": True,
                },
                False,
            )
        ),
    )

    with pytest.raises(HTTPException) as exc_info:
        await auth.confirm_password_reset(
            PasswordResetConfirmRequest(
                email="user@example.com",
                otp_code="000000",
                new_password="NewPass123!",
            ),
            db,
        )

    assert exc_info.value.status_code == 400
    audit_log.assert_awaited_once()
    kwargs = audit_log.await_args.kwargs
    assert kwargs["action"] == "auth.password_reset.confirm"
    assert kwargs["success"] is False
    assert kwargs["details"] == "invalid_or_expired_otp"
    assert kwargs["actor_email"] == "user@example.com"
    assert "000000" not in str(kwargs)
    assert "NewPass123!" not in str(kwargs)


@pytest.mark.asyncio
async def test_failed_otp_activation_writes_audit(monkeypatch):
    """Invalid OTP on account activation writes an audit entry with success=False."""
    from fastapi import HTTPException

    db = AsyncMock()
    _async_transaction(db)
    audit_log = AsyncMock()
    monkeypatch.setattr(auth, "write_audit_log", audit_log)
    monkeypatch.setattr(
        auth,
        "verify_and_lock_otp",
        AsyncMock(
            return_value=(
                {
                    "user_id": 9,
                    "token_id": 4,
                    "role": "instructor",
                    "is_active": True,
                    "activated_at": None,
                },
                False,
            )
        ),
    )

    with pytest.raises(HTTPException) as exc_info:
        await auth.confirm_account_activation(
            AccountActivationConfirmRequest(
                email="new@example.com",
                otp_code="000000",
                new_password="ActivateMe123!",
                accept_legal_notice=True,
            ),
            db,
        )

    assert exc_info.value.status_code == 400
    audit_log.assert_awaited_once()
    kwargs = audit_log.await_args.kwargs
    assert kwargs["action"] == "auth.account_activation.confirm"
    assert kwargs["success"] is False
    assert kwargs["details"] == "invalid_or_expired_otp"
    assert kwargs["actor_email"] == "new@example.com"
    assert "000000" not in str(kwargs)
    assert "ActivateMe123!" not in str(kwargs)

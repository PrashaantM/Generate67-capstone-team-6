"""Focused non-DB tests for FR12.1 student PII retention controls."""

from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.routers import admin_retention
from app.schemas.admin_retention import StudentRetentionExecuteRequest
from app.services.audit_log import write_audit_log_strict
from app.services.student_pii_retention import (
    StudentRetentionIneligibleError,
    build_student_preview,
    execute_student_retention,
)


CANONICAL_ID = "STU-ABCDEF0123456789ABCDEF01"


class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


def _student(**overrides):
    row = {
        "student_id": 7,
        "anonymous_id": CANONICAL_ID,
        "student_number": "90000007",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "email": "ada@example.edu",
        "pii_scrubbed_at": None,
        "pii_scrubbed_by": None,
    }
    row.update(overrides)
    return row


def _offering(
    *,
    offering_id=11,
    end_date=date(2024, 1, 15),
    eligible_on=date(2025, 1, 15),
    eligible=True,
):
    return {
        "offering_id": offering_id,
        "course_code": "COSC 499",
        "term": "Summer",
        "year": 2026,
        "section": "001",
        "end_date": end_date,
        "eligible_on": eligible_on,
        "eligible": eligible,
    }


def test_preview_allows_only_when_all_linked_offerings_are_eligible():
    preview = build_student_preview(
        _student(),
        [_offering(), _offering(offering_id=12)],
    )

    assert preview["eligible"] is True
    assert preview["fields_to_remove"] == [
        "student_number",
        "first_name",
        "last_name",
        "email",
    ]
    assert preview["anonymous_id"] == CANONICAL_ID
    assert preview["offerings"][0]["course_code"] == "COSC 499"
    assert preview["offerings"][0]["term"] == "Summer"
    assert preview["offerings"][0]["section"] == "001"


def test_preview_fails_closed_for_no_offering_history():
    preview = build_student_preview(_student(), [])

    assert preview["eligible"] is False
    assert "No linked offering history" in preview["reason"]


def test_preview_fails_closed_for_undated_or_recent_offering():
    preview = build_student_preview(
        _student(),
        [
            _offering(),
            _offering(
                offering_id=12,
                end_date=None,
                eligible_on=None,
                eligible=False,
            ),
        ],
    )

    assert preview["eligible"] is False
    assert preview["offerings"][1]["eligible"] is False
    assert "no end date" in preview["offerings"][1]["reason"].lower()


def test_preview_treats_already_scrubbed_student_as_idempotent():
    when = datetime(2026, 8, 1, tzinfo=timezone.utc)
    preview = build_student_preview(
        _student(
            student_number=None,
            first_name=None,
            last_name=None,
            email=None,
            pii_scrubbed_at=when,
        ),
        [],
    )

    assert preview["eligible"] is True
    assert preview["already_scrubbed"] is True
    assert preview["fields_to_remove"] == []


def test_preview_rejects_legacy_pk_derived_identity():
    with pytest.raises(
        StudentRetentionIneligibleError,
        match="canonical anonymous identity",
    ):
        build_student_preview(
            _student(anonymous_id="S000007"),
            [_offering()],
        )


@pytest.mark.asyncio
async def test_strict_audit_write_propagates_database_failure():
    db = AsyncMock()
    db.execute = AsyncMock(side_effect=RuntimeError("audit unavailable"))

    with pytest.raises(RuntimeError, match="audit unavailable"):
        await write_audit_log_strict(
            db,
            action="admin.retention.student_pii_scrub",
            success=True,
            actor_user_id=1,
            target_type="student",
            target_id=7,
            target_label=CANONICAL_ID,
        )


@pytest.mark.asyncio
async def test_execute_scrubs_pii_redacts_persisted_labels_and_keeps_canonical_id():
    db = AsyncMock()
    db.transaction = MagicMock(return_value=_FakeTransaction())

    scrubbed_at = datetime(2026, 8, 9, tzinfo=timezone.utc)

    db.fetchrow.side_effect = [
        _student(),
        {
            "student_id": 7,
            "anonymous_id": CANONICAL_ID,
            "pii_scrubbed_at": scrubbed_at,
        },
    ]
    db.fetch.return_value = [_offering()]
    db.execute.side_effect = [
        "UPDATE 2",  # historical audit target labels
        "UPDATE 1",  # result_upload filename
        "INSERT 0 1",  # strict privacy audit
    ]

    result = await execute_student_retention(
        db,
        anonymous_id=CANONICAL_ID,
        actor_user_id=1,
    )

    assert result["scrubbed"] is True
    assert result["anonymous_id"] == CANONICAL_ID
    assert result["audit_labels_redacted"] == 2
    assert result["upload_filenames_normalized"] == 1

    fetchrow_queries = "\n".join(
        call.args[0] for call in db.fetchrow.await_args_list
    )
    execute_queries = "\n".join(
        call.args[0] for call in db.execute.await_args_list
    )

    fetch_queries = "\n".join(
        call.args[0] for call in db.fetch.await_args_list
    )

    assert "FOR UPDATE" in fetchrow_queries
    assert "ORDER BY o.offering_id" in fetch_queries
    assert "FOR UPDATE OF o" in fetch_queries
    assert "student_number = NULL" in fetchrow_queries
    assert "first_name = NULL" in fetchrow_queries
    assert "last_name = NULL" in fetchrow_queries
    assert "email = NULL" in fetchrow_queries
    assert "pii_scrubbed_at = CURRENT_TIMESTAMP" in fetchrow_queries
    assert "UPDATE audit_log" in execute_queries
    assert "UPDATE result_upload" in execute_queries
    assert "INSERT INTO audit_log" in execute_queries
    assert "DELETE FROM student" not in fetchrow_queries + execute_queries


@pytest.mark.asyncio
async def test_execute_rejects_recent_offering_before_any_mutation():
    db = AsyncMock()
    db.transaction = MagicMock(return_value=_FakeTransaction())
    db.fetchrow.return_value = _student()
    db.fetch.return_value = [
        _offering(
            end_date=date(2026, 7, 1),
            eligible_on=date(2027, 7, 1),
            eligible=False,
        )
    ]

    with pytest.raises(StudentRetentionIneligibleError):
        await execute_student_retention(
            db,
            anonymous_id=CANONICAL_ID,
            actor_user_id=1,
        )

    db.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_execute_route_requires_explicit_confirmation():
    with pytest.raises(Exception) as exc_info:
        await admin_retention.execute_student_pii_retention(
            StudentRetentionExecuteRequest(
                anonymous_id=CANONICAL_ID,
                confirm=False,
            ),
            current_user={"sub": "1", "role": "admin"},
            db=AsyncMock(),
        )

    assert getattr(exc_info.value, "status_code", None) == 422


def test_retention_policy_uses_calendar_interval_and_has_no_force_bypass():
    backend_root = Path(__file__).resolve().parents[1]
    service = (
        backend_root / "app" / "services" / "student_pii_retention.py"
    ).read_text(encoding="utf-8")
    router = (
        backend_root / "app" / "routers" / "admin_retention.py"
    ).read_text(encoding="utf-8")
    schemas = (
        backend_root / "app" / "schemas" / "admin_retention.py"
    ).read_text(encoding="utf-8")

    assert "INTERVAL '12 months'" in service
    assert "timedelta" not in service
    assert "force" not in router.lower()
    assert "force" not in schemas.lower()


def _offering_row(
    *,
    offering_id=11,
    end_date=date(2024, 1, 15),
    eligible_on=date(2025, 1, 15),
    eligible=True,
):
    return {
        "offering_id": offering_id,
        "course_code": "COSC 499",
        "term": "Summer",
        "year": 2026,
        "section": "001",
        "end_date": end_date,
        "eligible_on": eligible_on,
        "eligible": eligible,
    }


def test_offering_preview_counts_eligible_scrubbed_and_skipped_students():
    from app.services.student_pii_retention import build_offering_preview

    preview = build_offering_preview(
        _offering_row(),
        [
            {
                "anonymous_id": CANONICAL_ID,
                "eligible": True,
                "already_scrubbed": False,
                "fields_to_remove": ["student_number", "email"],
                "reason": "eligible",
            },
            {
                "anonymous_id": "STU-111111111111111111111111",
                "eligible": True,
                "already_scrubbed": True,
                "fields_to_remove": [],
                "reason": "already scrubbed",
            },
            {
                "anonymous_id": "STU-222222222222222222222222",
                "eligible": False,
                "already_scrubbed": False,
                "fields_to_remove": ["student_number"],
                "reason": "recent elsewhere",
            },
        ],
    )

    assert preview["eligible"] is True
    assert preview["students_total"] == 3
    assert preview["students_eligible"] == 1
    assert preview["students_already_scrubbed"] == 1
    assert preview["students_skipped"] == 1


def test_offering_preview_never_exposes_legacy_pk_derived_identity():
    from app.services.student_pii_retention import _ineligible_student_status

    item = _ineligible_student_status(
        _student(anonymous_id="S000007"),
        "legacy identity",
    )

    assert item["anonymous_id"] == "INVALID-ANONYMOUS-ID"
    assert "S000007" not in item.values()


@pytest.mark.asyncio
async def test_offering_execute_is_atomic_and_skips_student_recent_elsewhere():
    from app.services.student_pii_retention import execute_offering_retention

    db = AsyncMock()
    db.transaction = MagicMock(return_value=_FakeTransaction())

    eligible_student = _student()
    skipped_student = _student(
        student_id=8,
        anonymous_id="STU-222222222222222222222222",
        student_number="90000008",
        email="grace@example.edu",
    )
    scrubbed_at = datetime(2026, 8, 9, tzinfo=timezone.utc)

    async def fetchrow_side(query, *args):
        if "FROM course_offering" in query:
            return _offering_row()
        if "UPDATE student" in query:
            return {
                "student_id": 7,
                "anonymous_id": CANONICAL_ID,
                "pii_scrubbed_at": scrubbed_at,
            }
        return None

    async def fetch_side(query, *args):
        if "JOIN student s ON s.student_id = r.student_id" in query:
            return [eligible_student, skipped_student]
        if "JOIN course_offering o ON o.offering_id = r.offering_id" in query:
            student_id = int(args[0])
            if student_id == 7:
                return [_offering()]
            return [
                _offering(),
                _offering(
                    offering_id=99,
                    end_date=date(2026, 7, 1),
                    eligible_on=date(2027, 7, 1),
                    eligible=False,
                ),
            ]
        return []

    db.fetchrow.side_effect = fetchrow_side
    db.fetch.side_effect = fetch_side
    db.execute.side_effect = [
        "UPDATE 2",
        "UPDATE 1",
        "INSERT 0 1",
        "INSERT 0 1",
    ]

    result = await execute_offering_retention(
        db,
        offering_id=11,
        actor_user_id=1,
    )

    assert result["students_total"] == 2
    assert result["students_scrubbed"] == 1
    assert result["students_skipped"] == 1
    assert result["students_already_scrubbed"] == 0
    assert result["audit_labels_redacted"] == 2
    assert result["upload_filenames_normalized"] == 1

    fetch_sql = "\n".join(
        call.args[0] for call in db.fetch.await_args_list
    )
    assert fetch_sql.count("FOR UPDATE OF o") == 2
    assert "ORDER BY o.offering_id" in fetch_sql

    execute_sql = "\n".join(
        call.args[0] for call in db.execute.await_args_list
    )
    assert execute_sql.count("INSERT INTO audit_log") == 2


@pytest.mark.asyncio
async def test_offering_execute_rejects_recent_offering_before_student_mutation():
    from app.services.student_pii_retention import (
        OfferingRetentionIneligibleError,
        execute_offering_retention,
    )

    db = AsyncMock()
    db.transaction = MagicMock(return_value=_FakeTransaction())
    db.fetchrow.return_value = _offering_row(
        end_date=date(2026, 7, 1),
        eligible_on=date(2027, 7, 1),
        eligible=False,
    )

    with pytest.raises(OfferingRetentionIneligibleError):
        await execute_offering_retention(
            db,
            offering_id=11,
            actor_user_id=1,
        )

    db.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_offering_execute_route_requires_explicit_confirmation():
    from app.schemas.admin_retention import OfferingRetentionExecuteRequest

    with pytest.raises(Exception) as exc_info:
        await admin_retention.execute_offering_pii_retention(
            OfferingRetentionExecuteRequest(
                offering_id=11,
                confirm=False,
            ),
            current_user={"sub": "1", "role": "admin"},
            db=AsyncMock(),
        )

    assert getattr(exc_info.value, "status_code", None) == 422

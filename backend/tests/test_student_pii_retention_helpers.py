"""Unit tests for student PII retention helpers (no DB)."""

from datetime import date

from app.services.student_pii_retention import (
    offering_past_retention_window,
    student_has_pii,
)


def test_offering_past_retention_requires_end_date():
    assert offering_past_retention_window(None, retention_months=12) is False


def test_offering_inside_window_is_not_eligible():
    today = date(2026, 8, 9)
    assert (
        offering_past_retention_window(
            date(2026, 7, 1),
            retention_months=12,
            today=today,
        )
        is False
    )


def test_offering_older_than_window_is_eligible():
    today = date(2026, 8, 9)
    assert (
        offering_past_retention_window(
            date(2025, 1, 1),
            retention_months=12,
            today=today,
        )
        is True
    )


def test_student_has_pii_detects_name_or_email():
    assert student_has_pii({"first_name": "Ada", "last_name": None, "email": None})
    assert student_has_pii({"first_name": None, "last_name": " Lovelace ", "email": None})
    assert student_has_pii({"first_name": None, "last_name": None, "email": "a@b.com"})
    assert not student_has_pii({"first_name": None, "last_name": "  ", "email": ""})

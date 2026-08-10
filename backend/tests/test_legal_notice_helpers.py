"""Unit tests for legal-notice version helpers (no DB)."""

from datetime import datetime

from app.services.legal_notice import (
    LEGAL_NOTICE_VERSION,
    has_accepted_current_legal_notice,
)


def test_has_accepted_false_when_never_accepted():
    assert has_accepted_current_legal_notice(None, None) is False
    assert has_accepted_current_legal_notice(None, LEGAL_NOTICE_VERSION) is False


def test_has_accepted_false_when_version_stale():
    assert (
        has_accepted_current_legal_notice(datetime(2026, 1, 1), "0.9") is False
    )


def test_has_accepted_true_for_current_version():
    assert (
        has_accepted_current_legal_notice(datetime(2026, 8, 1), LEGAL_NOTICE_VERSION)
        is True
    )

"""FR2.1 canonical roster anonymization tests."""

import pytest

from fastapi import HTTPException

from app.routers.roster import _anonymize_entries, _anonymize_entry


def test_anonymize_entry_removes_direct_pii_and_keeps_canonical_id():
    entry = {
        "offering_roster_id": 1,
        "offering_id": 10,
        "student_id": 3,
        "student_number": "12345678",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "email": "ada@example.com",
        "anonymous_id": "STU-0123456789ABCDEF01234567",
        "enrolled_at": "2026-06-01T00:00:00Z",
    }

    redacted = _anonymize_entry(entry)

    assert redacted["anonymous_id"] == "STU-0123456789ABCDEF01234567"
    assert redacted["student_number"] is None
    assert redacted["first_name"] is None
    assert redacted["last_name"] is None
    assert redacted["email"] is None

    # Internal relational/context fields are preserved.
    assert redacted["student_id"] == 3
    assert redacted["offering_id"] == 10


@pytest.mark.parametrize(
    "anonymous_id",
    [None, "", "S000003", "12345678"],
)
def test_anonymize_entry_fails_closed_without_canonical_id(anonymous_id):
    entry = {
        "student_id": 3,
        "student_number": "12345678",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "email": "ada@example.com",
        "anonymous_id": anonymous_id,
    }

    with pytest.raises(ValueError, match="canonical anonymous_id"):
        _anonymize_entry(entry)
def test_anonymized_roster_maps_noncanonical_identity_to_controlled_409():
    with pytest.raises(HTTPException) as exc_info:
        _anonymize_entries([
            {
                "student_id": 3,
                "student_number": "12345678",
                "first_name": "Ada",
                "last_name": "Lovelace",
                "email": "ada@example.com",
                "anonymous_id": "S000003",
            }
        ])

    assert exc_info.value.status_code == 409
    assert "canonical anonymous ID" in str(exc_info.value.detail)

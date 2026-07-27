"""FR2.1 roster anonymization helpers."""

from app.routers.roster import _anonymize_entry


def test_anonymize_entry_redacts_pii_but_keeps_anonymous_id():
    entry = {
        "offering_roster_id": 1,
        "offering_id": 2,
        "student_id": 3,
        "student_number": "12345678",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "email": "ada@example.com",
        "anonymous_id": "S000003",
        "enrolled_at": "2026-07-01T00:00:00",
    }

    redacted = _anonymize_entry(entry)

    assert redacted["anonymous_id"] == "S000003"
    assert redacted["student_number"] == "S000003"
    assert redacted["first_name"] == "Student"
    assert redacted["last_name"] == "000003"
    assert redacted["email"] == "redacted@example.invalid"
    assert redacted["student_id"] == 3


def test_anonymize_entry_tolerates_missing_anonymous_id():
    entry = {
        "offering_roster_id": 1,
        "offering_id": 2,
        "student_id": 7,
        "student_number": "87654321",
        "first_name": "Grace",
        "last_name": "Hopper",
        "email": "grace@example.com",
        "anonymous_id": None,
        "enrolled_at": "2026-07-01T00:00:00",
    }

    redacted = _anonymize_entry(entry)

    assert redacted["anonymous_id"] == "S000007"
    assert redacted["student_number"] == "S000007"
    assert redacted["first_name"] == "Student"
    assert redacted["last_name"] == "000007"
    assert redacted["email"] == "redacted@example.invalid"

import re

import pytest

from app.services.student_identity import (
    ANONYMOUS_ID_LENGTH,
    generate_anonymous_id,
    generate_anonymous_ids,
    is_canonical_anonymous_id,
    is_legacy_anonymous_id,
)


def test_generate_anonymous_id_is_opaque_filename_safe_and_canonical():
    value = generate_anonymous_id()
    assert len(value) == ANONYMOUS_ID_LENGTH
    assert re.fullmatch(r"STU-[0-9A-F]{24}", value)
    assert is_canonical_anonymous_id(value)
    assert not is_legacy_anonymous_id(value)


def test_generate_anonymous_ids_are_unique_within_batch():
    values = generate_anonymous_ids(1000)
    assert len(values) == 1000
    assert len(set(values)) == 1000
    assert all(is_canonical_anonymous_id(value) for value in values)


def test_generate_anonymous_ids_rejects_negative_count():
    with pytest.raises(ValueError, match="non-negative"):
        generate_anonymous_ids(-1)


@pytest.mark.parametrize("value", ["S000001", "S999999"])
def test_legacy_pk_derived_format_is_detected(value):
    assert is_legacy_anonymous_id(value)
    assert not is_canonical_anonymous_id(value)


def test_anonymize_student_record_never_copies_or_masks_direct_pii():
    from app.services.student_identity import anonymize_student_record

    record = {
        "student_id": 42,
        "student_number": "91000047",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "email": "ada@example.com",
        "anonymous_id": "STU-ABCDEF0123456789ABCDEF01",
    }

    projected = anonymize_student_record(record)

    assert projected["student_id"] == 42
    assert projected["anonymous_id"] == "STU-ABCDEF0123456789ABCDEF01"
    assert projected["student_number"] is None
    assert projected["first_name"] is None
    assert projected["last_name"] is None
    assert projected["email"] is None

    serialized = repr(projected)
    assert "91000047" not in serialized
    assert "Ada" not in serialized
    assert "Lovelace" not in serialized
    assert "ada@example.com" not in serialized

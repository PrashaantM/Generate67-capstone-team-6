"""Tests for Feature 13 variant display labels."""

from datetime import datetime, timezone

from app.services.variant_labels import (
    attach_sequential_version_numbers,
    format_variant_display_label,
)


def test_attach_sequential_version_numbers_assigns_per_variant_row():
    rows = [
        {
            "variant_id": 10,
            "variant_label": "2",
            "generated_at": datetime(2026, 7, 2, tzinfo=timezone.utc),
        },
        {
            "variant_id": 9,
            "variant_label": "1",
            "generated_at": datetime(2026, 7, 1, tzinfo=timezone.utc),
        },
    ]

    result = attach_sequential_version_numbers(rows)

    by_id = {row["variant_id"]: row["version_number"] for row in result}
    assert by_id[9] == 2
    assert by_id[10] == 3


def test_format_variant_display_label_uses_v_prefix():
    assert format_variant_display_label(2, "1") == "V2"
    assert format_variant_display_label(None, "1") == "Variant 1"

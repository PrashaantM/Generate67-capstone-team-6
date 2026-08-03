"""Feature 13: shared variant display label helpers."""

from __future__ import annotations

from typing import Any


def _sort_key(row: dict[str, Any]) -> tuple:
    label = str(row.get("variant_label", ""))
    numeric = int(label) if label.isdigit() else 0
    return (row["generated_at"], numeric, row["variant_id"])


def attach_sequential_version_numbers(rows: list[Any]) -> list[dict[str, Any]]:
    """
    Assign V1, V2, ... in generation order.

    V0 is reserved for the original exam in the UI. Each generated variant row
    gets its own sequential version_number starting at one.
    """
    if not rows:
        return []

    payload_rows = [dict(row) for row in rows]
    version_by_id = {
        row["variant_id"]: index
        for index, row in enumerate(sorted(payload_rows, key=_sort_key), start=1)
    }

    return [
        {**row, "version_number": version_by_id.get(row["variant_id"])}
        for row in payload_rows
    ]


def format_variant_display_label(
    version_number: int | None,
    variant_label: str,
) -> str:
    if version_number is not None:
        return f"V{version_number}"
    return f"Variant {variant_label}"


_VARIANT_ROWS_SQL = """
    SELECT variant_id, variant_label, generated_at
    FROM exam_variant
    WHERE exam_id = $1
"""


async def fetch_variant_version_map(db: Any, exam_id: int) -> dict[int, int | None]:
    """Map variant_id -> sequential version_number (V1, V2, ...) for an exam."""
    rows = await db.fetch(_VARIANT_ROWS_SQL, exam_id)
    return {
        row["variant_id"]: row["version_number"]
        for row in attach_sequential_version_numbers(rows)
    }

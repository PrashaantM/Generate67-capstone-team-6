"""Helpers for FR12.2 student PII scrub / offering retention."""

from datetime import date, timedelta
from typing import Any


def offering_past_retention_window(
    end_date: date | None,
    *,
    retention_months: int,
    today: date | None = None,
) -> bool:
    """True when the offering end_date is older than the retention window."""
    if end_date is None:
        return False
    ref = today or date.today()
    # Approximate months as 30-day blocks; policy target is ~12 months.
    cutoff = ref - timedelta(days=max(1, retention_months) * 30)
    return end_date < cutoff


def student_has_pii(row: dict[str, Any]) -> bool:
    def _present(value: Any) -> bool:
        return value is not None and str(value).strip() != ""

    return (
        _present(row.get("first_name"))
        or _present(row.get("last_name"))
        or _present(row.get("email"))
    )

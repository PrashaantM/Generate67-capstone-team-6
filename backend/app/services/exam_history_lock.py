"""Serialize destructive variant history changes with dependent writes."""

from typing import Any


_EXAM_HISTORY_LOCK_SQL = """
    SELECT exam_id
    FROM exam
    WHERE exam_id = $1
    FOR UPDATE
"""


async def lock_exam_history(db: Any, exam_id: int) -> None:
    """Lock one exam row until the caller's current transaction finishes.

    Regeneration, variant-assignment upserts, and variant-backed result imports
    must all call this helper from inside a database transaction before they
    inspect or mutate variant history. Sharing one lock prevents a dependency
    from being inserted between regeneration's safety check and variant delete.
    """

    await db.fetchrow(_EXAM_HISTORY_LOCK_SQL, exam_id)

"""
Field-level edit history for question banks.

Unlike audit_log.write_audit_log (best-effort, swallows failures), these
writes are meant to run inside the same transaction as the mutation they
record: a failed history write should roll back the mutation, not silently
disappear.
"""

from typing import Any, Optional


async def get_actor_email(db, user_id: int) -> Optional[str]:
    row = await db.fetchrow('SELECT email FROM "user" WHERE user_id = $1', user_id)
    return row["email"] if row else None


async def record_history(
    db,
    *,
    bank_id: int,
    entity_type: str,
    action: str,
    changed_by_user_id: int,
    changed_by_email: Optional[str],
    entity_id: Optional[int] = None,
    entity_label: Optional[str] = None,
    field_name: Optional[str] = None,
    old_value: Optional[str] = None,
    new_value: Optional[str] = None,
) -> None:
    await db.execute(
        """
        INSERT INTO question_bank_history (
            bank_id, entity_type, entity_id, entity_label_snapshot, action,
            field_name, old_value, new_value, changed_by_user_id, changed_by_email_snapshot
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        """,
        bank_id,
        entity_type,
        entity_id,
        entity_label,
        action,
        field_name,
        old_value,
        new_value,
        changed_by_user_id,
        changed_by_email,
    )


async def record_field_diffs(
    db,
    *,
    bank_id: int,
    entity_type: str,
    action: str,
    old_row: dict[str, Any],
    new_row: dict[str, Any],
    fields: list[str],
    changed_by_user_id: int,
    changed_by_email: Optional[str],
    entity_id: Optional[int] = None,
    entity_label: Optional[str] = None,
) -> None:
    for field in fields:
        old_val = old_row.get(field)
        new_val = new_row.get(field)
        if old_val == new_val:
            continue
        await record_history(
            db,
            bank_id=bank_id,
            entity_type=entity_type,
            entity_id=entity_id,
            entity_label=entity_label,
            action=action,
            field_name=field,
            old_value=None if old_val is None else str(old_val),
            new_value=None if new_val is None else str(new_val),
            changed_by_user_id=changed_by_user_id,
            changed_by_email=changed_by_email,
        )

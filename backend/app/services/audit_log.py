"""
Audit logging helpers for authentication and privileged actions.
"""

from typing import Optional


async def write_audit_log(
    db,
    *,
    action: str,
    success: bool,
    actor_user_id: Optional[int] = None,
    actor_email: Optional[str] = None,
    target_type: Optional[str] = None,
    target_id: Optional[int] = None,
    target_label: Optional[str] = None,
    details: Optional[str] = None,
) -> None:
    """Persist one audit record. Failures to write should not break primary flows."""
    await db.execute(
        """
        INSERT INTO audit_log (
            actor_user_id,
            actor_email,
            action,
            target_type,
            target_id,
            target_label,
            success,
            details
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        """,
        actor_user_id,
        actor_email,
        action,
        target_type,
        target_id,
        target_label,
        success,
        details,
    )

"""
Audit logging helpers for authentication and privileged actions.
"""

import logging
from typing import Optional

logger = logging.getLogger(__name__)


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
    try:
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
    except Exception:
        logger.warning("Failed to write audit log entry action=%s", action, exc_info=True)


async def write_audit_log_strict(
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
    """Persist an audit record and propagate failures to the caller.

    Privacy-destruction flows use this inside the same transaction as the
    mutation. If the audit insert fails, the transaction must roll back rather
    than completing an unaudited PII deletion.
    """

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

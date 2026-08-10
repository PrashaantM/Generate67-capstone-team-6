"""
God-admin (super-admin) identity.

Configured via GOD_ADMIN_EMAIL so the platform owner can be switched for a
client handoff or when a teammate leaves — change the env var (and ensure that
user exists as an activated admin), then restart. No code change required.

Outside development/testing, GOD_ADMIN_EMAIL is required and must not be blank.
"""

import os

from app.services.password_reset import is_development_environment


DEFAULT_GOD_ADMIN_EMAIL = "admin@example.com"


def get_god_admin_email() -> str:
    raw = os.getenv("GOD_ADMIN_EMAIL", "").strip().lower()
    if raw:
        return raw
    if is_development_environment():
        return DEFAULT_GOD_ADMIN_EMAIL
    raise RuntimeError(
        "GOD_ADMIN_EMAIL must be set to an explicit admin email outside development"
    )


def is_god_admin_email(email: str | None) -> bool:
    if not email:
        return False
    return email.strip().lower() == get_god_admin_email()


def validate_god_admin_config() -> None:
    """
    Fail fast outside development when god-admin identity is missing.
    Call from application startup before the DB pool is required.
    """
    if is_development_environment():
        # Still resolve so a blank env falls back predictably in local/dev only.
        get_god_admin_email()
        return

    raw = os.getenv("GOD_ADMIN_EMAIL", "").strip()
    if not raw:
        raise RuntimeError(
            "GOD_ADMIN_EMAIL must be set to an explicit admin email outside development"
        )
    get_god_admin_email()


async def validate_god_admin_user(db) -> None:
    """
    Outside development, GOD_ADMIN_EMAIL must match an activated, active admin.
    Call after the DB pool is ready.
    """
    if is_development_environment():
        return

    email = get_god_admin_email()
    row = await db.fetchrow(
        """
        SELECT role, is_active, activated_at
        FROM "user"
        WHERE email = $1
        """,
        email,
    )
    if row is None:
        raise RuntimeError(
            f"GOD_ADMIN_EMAIL={email!r} does not match any user account"
        )
    if row["role"] != "admin":
        raise RuntimeError(
            f"GOD_ADMIN_EMAIL={email!r} must be an admin account "
            f"(found role={row['role']!r})"
        )
    if not row["is_active"]:
        raise RuntimeError(
            f"GOD_ADMIN_EMAIL={email!r} matches an inactive admin account"
        )
    if row["activated_at"] is None:
        raise RuntimeError(
            f"GOD_ADMIN_EMAIL={email!r} matches an admin that is not activated yet"
        )

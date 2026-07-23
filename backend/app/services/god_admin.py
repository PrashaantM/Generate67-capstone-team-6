"""
God-admin (super-admin) identity.

Configured via GOD_ADMIN_EMAIL so the platform owner can be switched for a
client handoff or when a teammate leaves — change the env var (and ensure that
user exists as an activated admin), then restart. No code change required.
"""

import os


DEFAULT_GOD_ADMIN_EMAIL = "admin@example.com"


def get_god_admin_email() -> str:
    raw = os.getenv("GOD_ADMIN_EMAIL", DEFAULT_GOD_ADMIN_EMAIL).strip().lower()
    return raw or DEFAULT_GOD_ADMIN_EMAIL


def is_god_admin_email(email: str | None) -> bool:
    if not email:
        return False
    return email.strip().lower() == get_god_admin_email()

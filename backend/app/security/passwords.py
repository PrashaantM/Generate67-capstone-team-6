"""
Password hashing and verification helpers.
"""

import bcrypt


def hash_password(password: str) -> str:
    """
    Converts a plaintext password into a secure hash
    """
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(
    plain_password: str,
    password_hash: str,
) -> bool:
    """
    Verifies a plaintext password against a stored hash
    """
    if not plain_password or not password_hash:
        return False
    try:
        hashed = (
            password_hash.encode("utf-8")
            if isinstance(password_hash, str)
            else password_hash
        )
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed)
    except (TypeError, ValueError):
        # Corrupt / non-bcrypt placeholder hashes must not break activation.
        return False

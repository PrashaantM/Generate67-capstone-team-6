import secrets


def generate_random_seed() -> str:
    """Return a cryptographically random, reproducible-generation seed."""
    return secrets.token_hex(16)

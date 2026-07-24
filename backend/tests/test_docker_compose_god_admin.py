"""
Regression: Compose must not inject the seed god-admin email when unset.

If docker-compose.yml uses ${GOD_ADMIN_EMAIL:-admin@example.com}, a
production-style deploy that forgets GOD_ADMIN_EMAIL starts with the
documented seed account as platform owner and bypasses backend fail-closed
startup validation.
"""

from pathlib import Path

import pytest


def _find_compose_file() -> Path | None:
    for parent in Path(__file__).resolve().parents:
        candidate = parent / "docker-compose.yml"
        if candidate.is_file():
            return candidate
    return None


def test_compose_does_not_default_god_admin_email_to_seed_account():
    compose_file = _find_compose_file()
    if compose_file is None:
        pytest.skip("docker-compose.yml is not available in this test environment")

    text = compose_file.read_text(encoding="utf-8")

    assert "GOD_ADMIN_EMAIL" in text
    assert "GOD_ADMIN_EMAIL:-admin@example.com" not in text
    assert (
        "GOD_ADMIN_EMAIL: ${GOD_ADMIN_EMAIL:-}" in text
        or 'GOD_ADMIN_EMAIL: "${GOD_ADMIN_EMAIL:-}"' in text
    )


def test_compose_config_renders_blank_god_admin_when_unset():
    """
    Live check when the docker compose CLI is available.
    Skips cleanly in environments without Compose.
    """
    import os
    import shutil
    import subprocess

    if shutil.which("docker") is None:
        pytest.skip("docker CLI not available")

    compose_file = _find_compose_file()
    if compose_file is None:
        pytest.skip("docker-compose.yml is not available in this test environment")

    env = os.environ.copy()
    env["ENVIRONMENT"] = "production"
    env["GOD_ADMIN_EMAIL"] = ""
    # Satisfy compose variable substitution for unrelated required keys.
    env.setdefault("POSTGRES_DB", "mcq_platform")
    env.setdefault("POSTGRES_USER", "capstone_user")
    env.setdefault("POSTGRES_PASSWORD", "capstone_password")
    env.setdefault(
        "DATABASE_URL",
        "postgresql://capstone_user:capstone_password@db:5432/mcq_platform",
    )
    env.setdefault("JWT_SECRET_KEY", "test")
    env.setdefault("JWT_ALGORITHM", "HS256")
    env.setdefault("VITE_API_URL", "http://localhost:8000/api/v1")
    env.setdefault("WORKER_CONCURRENCY", "1")

    result = subprocess.run(
        ["docker", "compose", "config"],
        cwd=compose_file.parent,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        pytest.skip(f"docker compose config unavailable: {result.stderr[:200]}")

    god_lines = [
        line.strip()
        for line in result.stdout.splitlines()
        if "GOD_ADMIN_EMAIL" in line
    ]
    assert god_lines, "GOD_ADMIN_EMAIL missing from compose config output"
    assert all("admin@example.com" not in line for line in god_lines)

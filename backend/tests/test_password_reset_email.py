"""
Tests for password reset request delivering an email via the email service.
"""

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_password_reset_request_sends_email_for_active_instructor(client, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")

    captured = {}

    def _fake_send_password_reset_email(to_email, otp_code, expiry_minutes, reset_url=None):
        captured["to_email"] = to_email
        captured["otp_code"] = otp_code
        captured["expiry_minutes"] = expiry_minutes
        captured["reset_url"] = reset_url
        return True

    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        _fake_send_password_reset_email,
    )

    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )

    assert response.status_code == 200
    assert captured["to_email"] == "instructor@example.com"
    assert len(captured["otp_code"]) == 6
    assert captured["otp_code"].isdigit()
    assert captured["expiry_minutes"] > 0
    assert "forgot-password" in captured["reset_url"]
    assert "instructor%40example.com" in captured["reset_url"]
    assert "step=reset" in captured["reset_url"]
    assert captured["otp_code"] not in captured["reset_url"]


def test_password_reset_request_does_not_email_unknown_address(client, monkeypatch):
    calls = []
    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        lambda *args, **kwargs: calls.append(args) or True,
    )

    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "missing@example.com"},
    )

    assert response.status_code == 200
    assert calls == []


def test_password_reset_request_emails_admin_account(client, monkeypatch):
    calls = []
    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        lambda *args, **kwargs: calls.append(args) or True,
    )

    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "admin@example.com"},
    )

    assert response.status_code == 200
    assert len(calls) == 1
    assert calls[0][0] == "admin@example.com"


def test_password_reset_request_does_not_email_inactive_instructor(client, monkeypatch):
    calls = []
    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        lambda *args, **kwargs: calls.append(args) or True,
    )

    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "deactivated@example.com"},
    )

    assert response.status_code == 200
    assert calls == []


def test_password_reset_request_still_returns_generic_success_when_email_delivery_fails(
    client, monkeypatch
):
    """Delivery failures must not leak account existence or surface as an error."""
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        lambda *args, **kwargs: False,
    )

    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "instructor@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "password reset instructions" in body["message"].lower()
    assert "dev_otp" not in body


def test_password_reset_request_invalid_email_format_returns_422(client):
    response = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "not-an-email"},
    )

    assert response.status_code == 422

"""
Tests for the password reset / account activation email service.
"""

import smtplib

import pytest

from app.services.email_service import (
    send_account_activation_email,
    send_email,
    send_password_reset_email,
)


def test_send_email_console_backend_logs_and_returns_true(monkeypatch, caplog):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)

    with caplog.at_level("INFO"):
        result = send_email("instructor@example.com", "Subject", "Body text")

    assert result is True
    assert "instructor@example.com" in caplog.text
    assert "Subject" in caplog.text


def test_send_email_treats_blank_email_backend_as_unset(monkeypatch):
    """
    docker-compose substitutes an unset EMAIL_BACKEND to "" rather than
    leaving it absent, so a blank value must fall back to the
    environment-based default instead of being treated as a real backend name.
    """
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("EMAIL_BACKEND", "")

    def _unexpected_smtp(*args, **kwargs):
        raise AssertionError("blank EMAIL_BACKEND must not select the smtp backend")

    monkeypatch.setattr(smtplib, "SMTP", _unexpected_smtp)

    assert send_email("instructor@example.com", "Subject", "Body") is True


def test_send_email_console_backend_does_not_touch_network(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)

    def _unexpected_smtp(*args, **kwargs):
        raise AssertionError("console backend must not open an SMTP connection")

    monkeypatch.setattr(smtplib, "SMTP", _unexpected_smtp)

    assert send_email("instructor@example.com", "Subject", "Body") is True


def test_send_email_smtp_backend_success(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USERNAME", "user")
    monkeypatch.setenv("SMTP_PASSWORD", "secret")
    monkeypatch.setenv("SMTP_USE_TLS", "true")

    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            self.host = host
            self.port = port
            self.timeout = timeout

        def __enter__(self):
            return self

        def __exit__(self, *exc_info):
            return False

        def starttls(self):
            pass

        def login(self, username, password):
            assert username == "user"
            assert password == "secret"

        def send_message(self, message):
            sent_messages.append(message)

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    result = send_email("instructor@example.com", "Subject", "Body text")

    assert result is True
    assert len(sent_messages) == 1
    assert sent_messages[0]["To"] == "instructor@example.com"
    assert sent_messages[0]["Subject"] == "Subject"


def test_send_email_smtp_backend_failure_returns_false(monkeypatch, caplog):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)

    class FailingSMTP:
        def __init__(self, host, port, timeout=None):
            pass

        def __enter__(self):
            raise smtplib.SMTPConnectError(421, "Service not available")

        def __exit__(self, *exc_info):
            return False

    monkeypatch.setattr(smtplib, "SMTP", FailingSMTP)

    with caplog.at_level("ERROR"):
        result = send_email("instructor@example.com", "Subject", "Body")

    assert result is False
    assert "instructor@example.com" in caplog.text


def test_send_email_smtp_backend_connection_refused_returns_false(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)

    def _refused(*args, **kwargs):
        raise ConnectionRefusedError("connection refused")

    monkeypatch.setattr(smtplib, "SMTP", _refused)

    assert send_email("instructor@example.com", "Subject", "Body") is False


def test_email_backend_explicit_override_wins_over_environment(monkeypatch):
    # Even in development, an explicit EMAIL_BACKEND=smtp should take the SMTP path.
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("EMAIL_BACKEND", "smtp")

    called = {}

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            called["used"] = True

        def __enter__(self):
            return self

        def __exit__(self, *exc_info):
            return False

        def starttls(self):
            pass

        def login(self, username, password):
            pass

        def send_message(self, message):
            pass

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    assert send_email("instructor@example.com", "Subject", "Body") is True
    assert called.get("used") is True


def test_send_password_reset_email_includes_code_expiry_and_link(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)

    captured = {}

    def _fake_send_email(to_email, subject, text_body):
        captured["to_email"] = to_email
        captured["subject"] = subject
        captured["text_body"] = text_body
        return True

    monkeypatch.setattr(
        "app.services.email_service.send_email", _fake_send_email
    )

    from app.services import email_service

    result = email_service.send_password_reset_email(
        "instructor@example.com",
        "123456",
        30,
        "http://localhost:5173/forgot-password?email=instructor%40example.com&step=reset",
    )

    assert result is True
    assert captured["to_email"] == "instructor@example.com"
    assert "reset" in captured["subject"].lower()
    assert "123456" in captured["text_body"]
    assert "30 minutes" in captured["text_body"]
    assert (
        "http://localhost:5173/forgot-password?email=instructor%40example.com&step=reset"
        in captured["text_body"]
    )
    assert "123456" not in (
        "http://localhost:5173/forgot-password?email=instructor%40example.com&step=reset"
    )


def test_send_account_activation_email_includes_code_link_and_expiry(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)

    captured = {}

    def _fake_send_email(to_email, subject, text_body):
        captured["to_email"] = to_email
        captured["subject"] = subject
        captured["text_body"] = text_body
        return True

    monkeypatch.setattr(
        "app.services.email_service.send_email", _fake_send_email
    )

    from app.services import email_service

    result = email_service.send_account_activation_email(
        "instructor@example.com",
        "654321",
        1440,
        "http://localhost:5173/activate-account?email=instructor%40example.com",
        account_role="instructor",
    )

    assert result is True
    assert captured["to_email"] == "instructor@example.com"
    assert "activat" in captured["subject"].lower()
    assert "instructor account" in captured["text_body"].lower()
    assert "654321" in captured["text_body"]
    assert "24 hours" in captured["text_body"]
    assert "http://localhost:5173/activate-account?email=instructor%40example.com" in captured["text_body"]
    assert "examforge" not in captured["text_body"].lower()
    assert "examforge" not in captured["subject"].lower()


def test_send_account_activation_email_uses_correct_ta_article(monkeypatch):
    captured = {}
    monkeypatch.setattr(
        "app.services.email_service.send_email",
        lambda _to, _subject, text_body: captured.update({"text_body": text_body}) or True,
    )

    from app.services import email_service

    assert email_service.send_account_activation_email(
        "ta@example.com",
        "111222",
        1440,
        "http://localhost:5173/activate-account",
        account_role="ta",
    )
    assert "A teaching assistant account has been created for you." in captured["text_body"]
    assert "24 hours" in captured["text_body"]


def test_send_account_activation_email_uses_admin_role_copy(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)

    captured = {}
    monkeypatch.setattr(
        "app.services.email_service.send_email",
        lambda to_email, subject, text_body: captured.update(
            {"subject": subject, "text_body": text_body}
        )
        or True,
    )

    from app.services import email_service

    assert email_service.send_account_activation_email(
        "admin@example.com",
        "111222",
        60,
        "http://localhost:5173/activate-account",
        account_role="admin",
    )
    assert "admin account" in captured["text_body"].lower()
    assert "instructor account" not in captured["text_body"].lower()


def test_validate_email_config_rejects_mailpit_outside_development(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("EMAIL_BACKEND", "smtp")
    monkeypatch.setenv("SMTP_HOST", "mailpit")

    from app.services.email_service import validate_email_config

    with pytest.raises(RuntimeError, match="SMTP_HOST"):
        validate_email_config()


def test_validate_email_config_allows_development_defaults(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("EMAIL_BACKEND", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)

    from app.services.email_service import validate_email_config

    validate_email_config()

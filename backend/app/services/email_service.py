"""
Outbound transactional email delivery (e.g. password reset notifications).

Two backends are supported, selected via EMAIL_BACKEND:
  - "console": logs the message instead of sending it. Used by default in
    development so local/dev/test runs never need a real SMTP server.
  - "smtp": sends via SMTP using SMTP_HOST/SMTP_PORT/SMTP_USERNAME/SMTP_PASSWORD.
    Used by default outside development. For free local testing, enable the
    compose ``dev`` profile (Mailpit) and point SMTP at mailpit:1025.
"""

import logging
import os
import smtplib
from email.message import EmailMessage

from app.services.password_reset import is_development_environment


logger = logging.getLogger(__name__)

_BLOCKED_SMTP_HOSTS = frozenset({"", "mailpit", "localhost", "127.0.0.1"})


def _email_backend() -> str:
    # An unset docker-compose env var still arrives here as "" rather than
    # being absent, so an empty value must fall back to the default too.
    configured = os.getenv("EMAIL_BACKEND", "").strip().lower()
    if configured:
        return configured
    return "console" if is_development_environment() else "smtp"


def _smtp_config() -> dict:
    return {
        "host": os.getenv("SMTP_HOST", "localhost"),
        "port": int(os.getenv("SMTP_PORT", "587")),
        "username": os.getenv("SMTP_USERNAME") or None,
        "password": os.getenv("SMTP_PASSWORD") or None,
        "use_tls": os.getenv("SMTP_USE_TLS", "true").lower() == "true",
        "from_email": os.getenv("SMTP_FROM_EMAIL", "no-reply@localhost"),
        "timeout": int(os.getenv("SMTP_TIMEOUT_SECONDS", "10")),
    }


def validate_email_config() -> None:
    """
    Outside development, require real SMTP (not Mailpit/localhost).
    Call from application startup.
    """
    if is_development_environment():
        return

    backend = _email_backend()
    if backend != "smtp":
        raise RuntimeError(
            "EMAIL_BACKEND must be 'smtp' outside development "
            f"(got {backend!r})"
        )

    host = (os.getenv("SMTP_HOST") or "").strip().lower()
    if host in _BLOCKED_SMTP_HOSTS:
        raise RuntimeError(
            "SMTP_HOST must be a real external SMTP server outside development"
        )


def _send_via_smtp(to_email: str, subject: str, text_body: str) -> None:
    config = _smtp_config()

    message = EmailMessage()
    message["From"] = config["from_email"]
    message["To"] = to_email
    message["Subject"] = subject
    message.set_content(text_body)

    with smtplib.SMTP(config["host"], config["port"], timeout=config["timeout"]) as smtp:
        if config["use_tls"]:
            smtp.starttls()
        if config["username"] and config["password"]:
            smtp.login(config["username"], config["password"])
        smtp.send_message(message)


def send_email(to_email: str, subject: str, text_body: str) -> bool:
    """
    Send an email. Returns True on success, False on failure.
    Never raises — delivery failures are logged and reported as a boolean so
    callers (e.g. password reset) can keep responding with a generic message
    regardless of whether delivery succeeded.
    """
    backend = _email_backend()

    if backend == "console":
        logger.info("EMAIL[console] to=%s subject=%s\n%s", to_email, subject, text_body)
        return True

    try:
        _send_via_smtp(to_email, subject, text_body)
        return True
    except (smtplib.SMTPException, OSError, ValueError) as exc:
        # ValueError covers header injection attempts (e.g. CRLF in
        # to_email/subject) rejected by email.message's header validation —
        # this function must never raise regardless of the cause.
        logger.error("Failed to send email to %s: %s", to_email, exc)
        return False


def send_password_reset_email(
    to_email: str,
    otp_code: str,
    expiry_minutes: int,
    reset_url: str | None = None,
) -> bool:
    subject = "Reset your password"
    link_line = (
        f"Open {reset_url} and enter the code above with your new password.\n\n"
        if reset_url
        else ""
    )
    body = (
        "We received a request to reset your password.\n\n"
        f"Your verification code is: {otp_code}\n\n"
        f"This code expires in {expiry_minutes} minutes.\n\n"
        f"{link_line}"
        "If you did not request a password reset, you can safely ignore this email."
    )
    return send_email(to_email, subject, body)


def send_account_activation_email(
    to_email: str,
    otp_code: str,
    expiry_minutes: int,
    activation_url: str,
    *,
    account_role: str = "account",
) -> bool:
    role_label = (
        "teaching assistant"
        if account_role == "ta"
        else account_role if account_role in {"instructor", "admin"} else "account"
    )
    article = "An" if role_label[0].lower() in "aeiou" else "A"
    if expiry_minutes >= 60 and expiry_minutes % 60 == 0:
        expiry_hours = expiry_minutes // 60
        expiry_label = f"{expiry_hours} hour{'s' if expiry_hours != 1 else ''}"
    else:
        expiry_label = f"{expiry_minutes} minute{'s' if expiry_minutes != 1 else ''}"
    subject = "Activate your account"
    body = (
        f"{article} {role_label} account has been created for you.\n\n"
        f"Your activation code is: {otp_code}\n\n"
        f"This code expires in {expiry_label}.\n\n"
        f"Go to {activation_url} and enter the code above along with a new "
        "password to finish setting up your account."
    )
    return send_email(to_email, subject, body)

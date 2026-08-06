"""
Tests for audit logging (UR1.1 / UR2.1 — Issue #284).
"""

import os

import pytest
from fastapi.testclient import TestClient
from jose import jwt

from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _admin_headers(user_id: int = 1) -> dict:
    token = jwt.encode(
        {"sub": str(user_id), "role": "admin"},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _latest_actions(db_cursor, limit: int = 5) -> list[tuple]:
    db_cursor.execute(
        """
        SELECT action, success, actor_email, target_type, target_id, target_label, details
        FROM audit_log
        ORDER BY audit_id DESC
        LIMIT %s
        """,
        (limit,),
    )
    return db_cursor.fetchall()


def test_login_success_writes_audit_log(client, db_cursor):
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "instructor@example.com", "password": "password123"},
    )
    assert response.status_code == 200

    rows = _latest_actions(db_cursor, 1)
    assert len(rows) == 1
    action, success, actor_email, target_type, target_id, target_label, details = rows[0]
    assert action == "auth.login.success"
    assert success is True
    assert actor_email == "instructor@example.com"
    assert target_type == "user"
    assert target_id == 2
    assert target_label == "instructor@example.com"
    assert details == "instructor"


def test_login_failure_unknown_email_writes_audit_log(client, db_cursor):
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "missing@example.com", "password": "password123"},
    )
    assert response.status_code == 401

    rows = _latest_actions(db_cursor, 1)
    action, success, actor_email, _, _, _, details = rows[0]
    assert action == "auth.login.failure"
    assert success is False
    assert actor_email == "missing@example.com"
    assert details == "unknown_email"


def test_login_failure_wrong_password_writes_audit_log(client, db_cursor):
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "instructor@example.com", "password": "wrong-password"},
    )
    assert response.status_code == 401

    rows = _latest_actions(db_cursor, 1)
    action, success, actor_email, target_type, target_id, target_label, details = rows[0]
    assert action == "auth.login.failure"
    assert success is False
    assert actor_email == "instructor@example.com"
    assert target_type == "user"
    assert target_id == 2
    assert details == "invalid_password"


def test_login_failure_inactive_account_writes_audit_log(client, db_cursor):
    db_cursor.execute(
        'SELECT user_id FROM "user" WHERE email = %s',
        ("deactivated@example.com",),
    )
    deactivated_user_id = db_cursor.fetchone()[0]

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "deactivated@example.com", "password": "password123"},
    )
    assert response.status_code == 403

    rows = _latest_actions(db_cursor, 1)
    action, success, actor_email, _, target_id, _, details = rows[0]
    assert action == "auth.login.failure"
    assert success is False
    assert actor_email == "deactivated@example.com"
    assert target_id == deactivated_user_id
    assert details == "inactive_account"


def test_admin_create_instructor_writes_audit_log(client, db_cursor):
    payload = {
        "first_name": "Audit",
        "last_name": "Instructor",
        "email": "audit.instructor@example.com",
        "password": "password123",
        "department": "COSC",
        "is_active": True,
    }
    response = client.post(
        "/api/v1/admin/users",
        json=payload,
        headers=_admin_headers(),
    )
    assert response.status_code == 201
    created = response.json()

    rows = _latest_actions(db_cursor, 1)
    action, success, _, target_type, target_id, target_label, _ = rows[0]
    assert action == "admin.instructor.create"
    assert success is True
    assert target_type == "user"
    assert target_id == created["user_id"]
    assert target_label == "audit.instructor@example.com"

    db_cursor.execute('DELETE FROM "user" WHERE user_id = %s', (created["user_id"],))
    db_cursor.connection.commit()


def test_admin_audit_logs_endpoint_returns_records(client):
    client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "password123"},
    )

    response = client.get("/api/v1/admin/audit-logs?limit=10", headers=_admin_headers())
    assert response.status_code == 200
    body = response.json()
    assert "logs" in body
    assert body["count"] >= 1
    assert body["logs"][0]["action"]
    assert "total" in body
    assert body["offset"] == 0
    assert body["limit"] == 10


def test_admin_audit_logs_endpoint_paginates_with_offset(client):
    client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "password123"},
    )

    first = client.get(
        "/api/v1/admin/audit-logs?limit=1&offset=0",
        headers=_admin_headers(),
    )
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["count"] == 1
    assert first_body["total"] >= 1

    second = client.get(
        "/api/v1/admin/audit-logs?limit=1&offset=1",
        headers=_admin_headers(),
    )
    assert second.status_code == 200
    second_body = second.json()
    if first_body["total"] > 1:
        assert second_body["count"] == 1
        assert second_body["logs"][0]["audit_id"] != first_body["logs"][0]["audit_id"]


def test_admin_audit_logs_endpoint_filters_by_action(client):
    client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "password123"},
    )

    response = client.get(
        "/api/v1/admin/audit-logs?action=auth.login.success&limit=5",
        headers=_admin_headers(),
    )
    assert response.status_code == 200
    logs = response.json()["logs"]
    assert logs
    assert all(log["action"] == "auth.login.success" for log in logs)


def test_admin_audit_logs_endpoint_filters_by_actor_email(client):
    client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "password123"},
    )

    response = client.get(
        "/api/v1/admin/audit-logs?actor_email=admin@example&limit=20",
        headers=_admin_headers(),
    )
    assert response.status_code == 200
    logs = response.json()["logs"]
    assert logs
    assert all(
        log.get("actor_email")
        and "admin@example" in log["actor_email"].lower()
        for log in logs
    )


def test_admin_audit_logs_endpoint_filters_by_success(client):
    client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "password123"},
    )

    response = client.get(
        "/api/v1/admin/audit-logs?success=false&limit=20",
        headers=_admin_headers(),
    )
    assert response.status_code == 200
    logs = response.json()["logs"]
    assert all(log["success"] is False for log in logs)


def test_admin_audit_logs_endpoint_filters_by_created_after(client):
    from datetime import datetime, timedelta, timezone

    before = datetime.now(timezone.utc)
    client.post(
        "/api/v1/auth/login",
        json={"email": "instructor@example.com", "password": "password123"},
    )
    after_login = datetime.now(timezone.utc)

    # Window that starts just before this login should include it.
    response = client.get(
        "/api/v1/admin/audit-logs",
        params={
            "action": "auth.login.success",
            "actor_email": "instructor@example.com",
            "created_after": before.isoformat(),
            "limit": 20,
        },
        headers=_admin_headers(),
    )
    assert response.status_code == 200
    logs = response.json()["logs"]
    assert logs
    assert all(log["actor_email"] == "instructor@example.com" for log in logs)

    # Window that starts after this login should exclude it.
    future = after_login + timedelta(minutes=1)
    empty = client.get(
        "/api/v1/admin/audit-logs",
        params={
            "action": "auth.login.success",
            "actor_email": "instructor@example.com",
            "created_after": future.isoformat(),
            "limit": 20,
        },
        headers=_admin_headers(),
    )
    assert empty.status_code == 200
    assert empty.json()["total"] == 0


def test_admin_audit_logs_rejects_inverted_time_window(client):
    response = client.get(
        "/api/v1/admin/audit-logs",
        params={
            "created_after": "2026-07-02T00:00:00Z",
            "created_before": "2026-07-01T00:00:00Z",
        },
        headers=_admin_headers(),
    )
    assert response.status_code == 422


def test_admin_audit_logs_normalizes_timezone_offsets_to_utc(client):
    """Aware offsets must convert to UTC, not strip tzinfo naively."""
    # Equivalent instants: 12:00-07:00 == 19:00Z
    offset_after = client.get(
        "/api/v1/admin/audit-logs",
        params={
            "created_after": "2026-08-05T12:00:00-07:00",
            "created_before": "2026-08-05T19:00:00Z",
            "limit": 5,
        },
        headers=_admin_headers(),
    )
    assert offset_after.status_code == 200

    # Negative offset after that is later than positive-offset before -> inverted
    inverted = client.get(
        "/api/v1/admin/audit-logs",
        params={
            "created_after": "2026-08-05T12:00:00-07:00",
            "created_before": "2026-08-05T18:00:00+00:00",
            "limit": 5,
        },
        headers=_admin_headers(),
    )
    assert inverted.status_code == 422

    # Positive offset before that is earlier than Z after when stripped wrongly
    # would pass; with UTC conversion this window is valid (18:00+02 = 16:00Z < 19:00Z).
    valid = client.get(
        "/api/v1/admin/audit-logs",
        params={
            "created_after": "2026-08-05T18:00:00+02:00",
            "created_before": "2026-08-05T19:00:00Z",
            "limit": 5,
        },
        headers=_admin_headers(),
    )
    assert valid.status_code == 200


def test_admin_audit_logs_escapes_like_wildcards_in_actor_email(client):
    """Literal % / _ in the email filter must not act as SQL LIKE wildcards."""
    response = client.get(
        "/api/v1/admin/audit-logs",
        params={"actor_email": "%@%", "limit": 20},
        headers=_admin_headers(),
    )
    assert response.status_code == 200
    # With escaping, %@% is a literal substring search, not "match everything".
    # Seeded emails do not contain the characters % or @ together like that.
    assert response.json()["total"] == 0


def test_admin_audit_logs_rejects_oversized_actor_email(client):
    response = client.get(
        "/api/v1/admin/audit-logs",
        params={"actor_email": "a" * 255, "limit": 5},
        headers=_admin_headers(),
    )
    assert response.status_code == 422


def test_admin_audit_logs_rejects_unsafe_action_filter(client):
    response = client.get(
        "/api/v1/admin/audit-logs",
        params={"action": "auth.login.success; DROP TABLE audit_log", "limit": 5},
        headers=_admin_headers(),
    )
    assert response.status_code == 422


def test_admin_audit_logs_shows_recent_logins_for_multiple_accounts(client, db_cursor):
    from datetime import datetime, timedelta, timezone

    # Ensure a second instructor can log in even if prior tests left them inactive.
    db_cursor.execute(
        """
        UPDATE "user"
        SET is_active = TRUE,
            activated_at = COALESCE(activated_at, NOW())
        WHERE email = 'instructor2@example.com'
        """
    )
    db_cursor.connection.commit()

    window_start = datetime.now(timezone.utc) - timedelta(minutes=5)

    accounts = [
        "admin@example.com",
        "instructor@example.com",
        "instructor2@example.com",
    ]
    for email in accounts:
        response = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "password123"},
        )
        assert response.status_code == 200, (email, response.json())

    listed = client.get(
        "/api/v1/admin/audit-logs",
        params={
            "action": "auth.login.success",
            "success": True,
            "created_after": window_start.isoformat(),
            "limit": 50,
        },
        headers=_admin_headers(),
    )
    assert listed.status_code == 200
    body = listed.json()
    emails = {log["actor_email"] for log in body["logs"]}
    for email in accounts:
        assert email in emails, f"expected login for {email} in recent audit logs"


def test_instructor_cannot_access_audit_logs(client):
    token = jwt.encode(
        {"sub": "2", "role": "instructor"},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    response = client.get(
        "/api/v1/admin/audit-logs",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 403

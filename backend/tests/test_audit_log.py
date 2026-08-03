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

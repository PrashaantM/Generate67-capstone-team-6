"""
Tests for GET /api/v1/admin/stats against a real Postgres instance.

Guards against pending/active bucketing drifting from
InstructorAccounts.jsx's deriveStatus(), which classifies an instructor by
activated_at (not last_login) — an instructor can activate their account
and simply not have logged back in yet, and that instructor must still
count as "active", not "pending".
"""

import os

import pytest
from fastapi.testclient import TestClient
from jose import jwt

from app.main import app
from app.security.passwords import hash_password


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _admin_headers(db_cursor):
    db_cursor.execute('SELECT user_id FROM "user" WHERE email = %s', ("admin@example.com",))
    admin_id = db_cursor.fetchone()[0]
    token = jwt.encode(
        {"sub": str(admin_id), "role": "admin"},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _insert_instructor(db_cursor, email, *, is_active, activated_at_sql, last_login=None):
    db_cursor.execute(
        f"""
        INSERT INTO "user"
            (first_name, last_name, email, password_hash, role, is_active,
             last_login, activated_at)
        VALUES (%s, %s, %s, %s, 'instructor', %s, %s, {activated_at_sql})
        """,
        ("Stats", "Fixture", email, hash_password("irrelevant-password1"), is_active, last_login),
    )
    db_cursor.connection.commit()


def _cleanup_user(db_cursor, email):
    db_cursor.execute('DELETE FROM "user" WHERE email = %s', (email,))
    db_cursor.connection.commit()


def _get_stats(client, db_cursor):
    response = client.get("/api/v1/admin/stats", headers=_admin_headers(db_cursor))
    assert response.status_code == 200
    return response.json()


def test_activated_instructor_with_no_login_counts_as_active(client, db_cursor):
    """
    Regression test: an instructor who activated their account but hasn't
    logged in yet (last_login IS NULL, activated_at IS NOT NULL) must be
    counted in active_count, not pending_count.
    """
    email = "stats-activated-no-login@example.com"
    try:
        before = _get_stats(client, db_cursor)

        _insert_instructor(
            db_cursor,
            email,
            is_active=True,
            activated_at_sql="CURRENT_TIMESTAMP",
            last_login=None,
        )

        after = _get_stats(client, db_cursor)

        assert after["active_count"] == before["active_count"] + 1
        assert after["pending_count"] == before["pending_count"]
        assert after["instructor_count"] == before["instructor_count"] + 1
    finally:
        _cleanup_user(db_cursor, email)


def test_unactivated_instructor_counts_as_pending(client, db_cursor):
    email = "stats-pending@example.com"
    try:
        before = _get_stats(client, db_cursor)

        _insert_instructor(
            db_cursor,
            email,
            is_active=True,
            activated_at_sql="NULL",
            last_login=None,
        )

        after = _get_stats(client, db_cursor)

        assert after["pending_count"] == before["pending_count"] + 1
        assert after["active_count"] == before["active_count"]
    finally:
        _cleanup_user(db_cursor, email)


def test_inactive_instructor_counts_as_inactive_regardless_of_activation(client, db_cursor):
    email = "stats-inactive@example.com"
    try:
        before = _get_stats(client, db_cursor)

        _insert_instructor(
            db_cursor,
            email,
            is_active=False,
            activated_at_sql="CURRENT_TIMESTAMP",
            last_login=None,
        )

        after = _get_stats(client, db_cursor)

        assert after["inactive_count"] == before["inactive_count"] + 1
        assert after["active_count"] == before["active_count"]
        assert after["pending_count"] == before["pending_count"]
    finally:
        _cleanup_user(db_cursor, email)

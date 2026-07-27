"""Focused RBAC unit + API coverage for teaching assistants."""

import os
import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from jose import jwt

from app.auth_utils import require_course_staff, require_instructor
from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _headers(user_id: int, role: str) -> dict:
    token = jwt.encode(
        {"sub": str(user_id), "role": role},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def test_teaching_assistant_is_course_staff():
    assert require_course_staff({"sub": "7", "role": "ta"})["role"] == "ta"


def test_teaching_assistant_is_not_instructor():
    with pytest.raises(HTTPException) as exc:
        require_instructor({"sub": "7", "role": "ta"})
    assert exc.value.status_code == 403


def test_ta_login_works(client, db_cursor):
    db_cursor.execute(
        """
        INSERT INTO "user" (first_name, last_name, email, password_hash, role, is_active, activated_at)
        VALUES (
            'Login', 'TA', 'ta.login@example.com',
            '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
            'ta', TRUE, NOW()
        )
        ON CONFLICT (email) DO NOTHING
        """
    )
    db_cursor.connection.commit()

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "ta.login@example.com", "password": "password123"},
    )
    assert response.status_code == 200
    assert response.json()["role"] == "ta"


def test_instructor_owner_can_invite_new_ta(client, db_cursor, monkeypatch):
    monkeypatch.setattr(
        "app.routers.courses.send_account_activation_email",
        lambda *args, **kwargs: True,
    )

    unique = str(uuid.uuid4())[:8]
    invite_email = f"new.helper.ta.{unique}@example.com"
    course_code = f"TAINV{unique.upper()}"

    # Ensure instructor owns a course
    db_cursor.execute(
        'SELECT user_id FROM "user" WHERE email = %s',
        ("instructor@example.com",),
    )
    owner_id = db_cursor.fetchone()[0]
    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code, status)
        VALUES (%s, 'TA Invite Course', %s, 'active')
        RETURNING course_id
        """,
        (owner_id, course_code),
    )
    course_id = db_cursor.fetchone()[0]
    db_cursor.connection.commit()

    response = client.post(
        f"/api/v1/courses/{course_id}/ta-invites",
        json={
            "first_name": "New",
            "last_name": "Helper",
            "email": invite_email,
        },
        headers=_headers(owner_id, "instructor"),
    )
    assert response.status_code == 201
    body = response.json()
    assert body["role"] == "ta"
    assert body["activation_email_sent"] is True

    db_cursor.execute(
        'SELECT role, activated_at FROM "user" WHERE email = %s',
        (invite_email,),
    )
    role, activated_at = db_cursor.fetchone()
    assert role == "ta"
    assert activated_at is None

    db_cursor.execute(
        """
        SELECT cm.role
        FROM course_member cm
        JOIN "user" u ON u.user_id = cm.user_id
        WHERE cm.course_id = %s AND u.email = %s
        """,
        (course_id, invite_email),
    )
    assert db_cursor.fetchone()[0] == "ta"


def test_admin_cannot_invite_ta(client, db_cursor):
    unique = str(uuid.uuid4())[:8]
    db_cursor.execute(
        'SELECT user_id FROM "user" WHERE email = %s',
        ("instructor@example.com",),
    )
    owner_id = db_cursor.fetchone()[0]
    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code, status)
        VALUES (%s, 'Admin Block Course', %s, 'active')
        RETURNING course_id
        """,
        (owner_id, f"TABLK{unique.upper()}"),
    )
    course_id = db_cursor.fetchone()[0]
    db_cursor.connection.commit()

    db_cursor.execute('SELECT user_id FROM "user" WHERE email = %s', ("admin@example.com",))
    admin_id = db_cursor.fetchone()[0]

    response = client.post(
        f"/api/v1/courses/{course_id}/ta-invites",
        json={
            "first_name": "Nope",
            "last_name": "Admin",
            "email": f"admin.invited.ta.{unique}@example.com",
        },
        headers=_headers(admin_id, "admin"),
    )
    assert response.status_code == 403


def test_ta_cannot_create_course_or_access_banks(client, db_cursor):
    db_cursor.execute(
        """
        INSERT INTO "user" (first_name, last_name, email, password_hash, role, is_active, activated_at)
        VALUES (
            'Limited', 'TA', 'limited.ta@example.com',
            '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
            'ta', TRUE, NOW()
        )
        ON CONFLICT (email) DO NOTHING
        RETURNING user_id
        """
    )
    row = db_cursor.fetchone()
    if row is None:
        db_cursor.execute(
            'SELECT user_id FROM "user" WHERE email = %s',
            ("limited.ta@example.com",),
        )
        ta_id = db_cursor.fetchone()[0]
    else:
        ta_id = row[0]
    db_cursor.connection.commit()

    headers = _headers(ta_id, "ta")
    create = client.post(
        "/api/v1/courses",
        json={"course_name": "Blocked", "course_code": "BLK999"},
        headers=headers,
    )
    assert create.status_code == 403

    banks = client.get("/api/v1/banks/1", headers=headers)
    assert banks.status_code == 403

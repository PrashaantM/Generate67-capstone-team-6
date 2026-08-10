"""Focused RBAC unit + API coverage for teaching assistants."""

import os
import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from jose import jwt

from app.auth_utils import require_course_staff, require_instructor
from app.main import app
from app.services.legal_notice import LEGAL_NOTICE_VERSION


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _headers(user_id: int, role: str) -> dict:
    # Match integration tests: stamp acceptance before using a minted JWT.
    import psycopg2

    db_url = os.environ.get("DATABASE_URL")
    if db_url:
        conn = psycopg2.connect(db_url)
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE "user"
                    SET legal_notice_accepted_at = COALESCE(legal_notice_accepted_at, NOW()),
                        legal_notice_version = %s
                    WHERE user_id = %s
                    """,
                    (LEGAL_NOTICE_VERSION, user_id),
                )
            conn.commit()
        finally:
            conn.close()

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

    create_exam = client.post(
        "/api/v1/exams",
        headers=headers,
        json={
            "offering_id": 1,
            "exam_title": "Blocked Exam",
            "total_marks": 10,
        },
    )
    assert create_exam.status_code == 403


def test_ta_access_is_offering_scoped_granular_and_read_only(client, db_cursor):
    unique = str(uuid.uuid4())[:8]
    db_cursor.execute(
        'SELECT user_id FROM "user" WHERE email = %s',
        ("instructor@example.com",),
    )
    owner_id = db_cursor.fetchone()[0]
    ta_email = f"scoped.ta.{unique}@example.com"
    db_cursor.execute(
        """
        INSERT INTO "user" (
            first_name, last_name, email, password_hash, role, is_active, activated_at
        )
        VALUES ('Scoped', 'TA', %s,
                '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
                'ta', TRUE, NOW())
        RETURNING user_id
        """,
        (ta_email,),
    )
    ta_id = db_cursor.fetchone()[0]
    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code, status)
        VALUES (%s, 'Scoped TA Course', %s, 'active')
        RETURNING course_id
        """,
        (owner_id, f"TAS{unique.upper()}"),
    )
    course_id = db_cursor.fetchone()[0]
    db_cursor.execute(
        "INSERT INTO course_member (course_id, user_id, role) VALUES (%s, %s, 'ta')",
        (course_id, ta_id),
    )
    offering_ids = []
    exam_ids = []
    for section in ("A", "B"):
        db_cursor.execute(
            """
            INSERT INTO course_offering (course_id, section, term, year, status)
            VALUES (%s, %s, 'Fall', 2026, 'active')
            RETURNING offering_id
            """,
            (course_id, section),
        )
        offering_id = db_cursor.fetchone()[0]
        offering_ids.append(offering_id)
        db_cursor.execute(
            """
            INSERT INTO exam (offering_id, created_by_user_id, exam_title, total_marks, status)
            VALUES (%s, %s, %s, 10, 'draft')
            RETURNING exam_id
            """,
            (offering_id, owner_id, f"Scoped exam {section} {unique}"),
        )
        exam_ids.append(db_cursor.fetchone()[0])
    db_cursor.connection.commit()

    owner_headers = _headers(owner_id, "instructor")
    ta_headers = _headers(ta_id, "ta")
    assignment = client.put(
        f"/api/v1/courses/{course_id}/tas/{ta_id}/assignments",
        headers=owner_headers,
        json={
            "assignments": [
                {
                    "offering_id": offering_ids[0],
                    "can_view_exams": True,
                    "can_view_roster": True,
                    "can_view_results": False,
                    "can_view_analytics": False,
                }
            ]
        },
    )
    assert assignment.status_code == 200

    offerings = client.get(
        f"/api/v1/courses/{course_id}/offerings",
        headers=ta_headers,
    )
    assert offerings.status_code == 200
    assert [item["offering_id"] for item in offerings.json()] == [offering_ids[0]]

    exams = client.get("/api/v1/exams", headers=ta_headers)
    assert exams.status_code == 200
    visible_exam_ids = {item["exam_id"] for item in exams.json()}
    assert exam_ids[0] in visible_exam_ids
    assert exam_ids[1] not in visible_exam_ids
    assert client.get(f"/api/v1/exams/{exam_ids[1]}", headers=ta_headers).status_code == 404

    assert client.get(
        f"/api/v1/offerings/{offering_ids[0]}/roster",
        headers=ta_headers,
    ).status_code == 200
    assert client.get(
        f"/api/v1/offerings/{offering_ids[1]}/roster",
        headers=ta_headers,
    ).status_code == 404
    assert client.post(
        f"/api/v1/offerings/{offering_ids[0]}/roster",
        headers=ta_headers,
        json={
            "student_number": "90000001",
            "first_name": "Blocked",
            "last_name": "Write",
            "email": f"blocked.{unique}@example.com",
        },
    ).status_code == 403
    assert client.post(
        f"/api/v1/results/exams/{exam_ids[0]}/upload",
        headers=ta_headers,
        files={"file": ("results.csv", b"student_number,email,q1\n", "text/csv")},
    ).status_code == 403
    assert client.post(
        "/api/v1/exams",
        headers=ta_headers,
        json={
            "offering_id": offering_ids[0],
            "exam_title": f"TA blocked exam {unique}",
            "total_marks": 10,
        },
    ).status_code == 403
    assert client.post(
        f"/api/v1/exams/{exam_ids[0]}/duplicate",
        headers=ta_headers,
        json={},
    ).status_code == 403
    assert client.post(
        f"/api/v1/courses/{course_id}/offerings",
        headers=ta_headers,
        json={
            "section": "Z",
            "term": "Fall",
            "year": 2026,
        },
    ).status_code == 403

    results_only = client.put(
        f"/api/v1/courses/{course_id}/tas/{ta_id}/assignments",
        headers=owner_headers,
        json={
            "assignments": [
                {
                    "offering_id": offering_ids[0],
                    "can_view_exams": False,
                    "can_view_roster": False,
                    "can_view_results": True,
                    "can_view_analytics": False,
                }
            ]
        },
    )
    assert results_only.status_code == 200
    assert results_only.json()[0]["can_view_exams"] is False
    assert results_only.json()[0]["can_view_results"] is True
    assert client.get(
        f"/api/v1/exams/{exam_ids[0]}",
        headers=ta_headers,
    ).status_code == 404
    assert client.get(
        f"/api/v1/reports/offerings/{offering_ids[0]}/availability",
        headers=ta_headers,
    ).status_code == 200

    removed = client.put(
        f"/api/v1/courses/{course_id}/tas/{ta_id}/assignments",
        headers=owner_headers,
        json={"assignments": []},
    )
    assert removed.status_code == 200
    assert client.get(f"/api/v1/exams/{exam_ids[0]}", headers=ta_headers).status_code == 404

"""Tests for admin student PII scrub / offering retention (FR12.2)."""

import os
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from jose import jwt

from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _headers(role: str = "admin", sub: str = "1") -> dict[str, str]:
    token = jwt.encode(
        {"sub": sub, "role": role},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def test_retention_overview_requires_admin(client):
    response = client.get(
        "/api/v1/admin/retention/overview",
        headers=_headers(role="instructor", sub="2"),
    )
    assert response.status_code == 403


def test_retention_overview_returns_inventory(client):
    response = client.get(
        "/api/v1/admin/retention/overview",
        headers=_headers(),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["policy"]["student_pii_retention_months"] == 12
    assert "FIPPA" in body["policy"]["compliance_frameworks"]
    assert "students_total" in body["inventory"]
    assert "offerings_eligible_for_scrub" in body["inventory"]


def test_anonymize_student_clears_name_and_email(client, db_cursor):
    db_cursor.execute(
        """
        INSERT INTO student (student_number, first_name, last_name, email, anonymous_id)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING student_id
        """,
        ("RET-1001", "Retain", "Me", "retain.me@example.com", "SRET001"),
    )
    student_id = db_cursor.fetchone()[0]
    db_cursor.connection.commit()

    try:
        response = client.post(
            "/api/v1/admin/retention/anonymize-student",
            headers=_headers(),
            json={"student_number": "RET-1001"},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["student_id"] == student_id
        assert body["student_number"] == "RET-1001"
        assert body["anonymous_id"] == "SRET001"
        assert body["rows_updated"] == 1

        db_cursor.execute(
            """
            SELECT first_name, last_name, email, student_number, anonymous_id
            FROM student
            WHERE student_id = %s
            """,
            (student_id,),
        )
        first, last, email, number, anon = db_cursor.fetchone()
        assert first is None
        assert last is None
        assert email is None
        assert number == "RET-1001"
        assert anon == "SRET001"
    finally:
        db_cursor.execute("DELETE FROM student WHERE student_id = %s", (student_id,))
        db_cursor.connection.commit()


def test_anonymize_student_requires_identifier(client):
    response = client.post(
        "/api/v1/admin/retention/anonymize-student",
        headers=_headers(),
        json={},
    )
    assert response.status_code == 422


def test_anonymize_student_not_found(client):
    response = client.post(
        "/api/v1/admin/retention/anonymize-student",
        headers=_headers(),
        json={"student_number": "does-not-exist-999"},
    )
    assert response.status_code == 404


def test_scrub_offering_dry_run_and_skip_active(client, db_cursor):
    # Course + two offerings: one expired, one recent.
    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code)
        VALUES (1, 'Retention Course', 'RET101')
        RETURNING course_id
        """
    )
    course_id = db_cursor.fetchone()[0]

    old_end = date.today() - timedelta(days=400)
    recent_end = date.today() - timedelta(days=10)

    db_cursor.execute(
        """
        INSERT INTO course_offering (course_id, section, term, year, status, end_date)
        VALUES (%s, '001', 'Fall', 2024, 'active', %s)
        RETURNING offering_id
        """,
        (course_id, old_end),
    )
    old_offering_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO course_offering (course_id, section, term, year, status, end_date)
        VALUES (%s, '002', 'Winter', 2026, 'active', %s)
        RETURNING offering_id
        """,
        (course_id, recent_end),
    )
    recent_offering_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO student (student_number, first_name, last_name, email, anonymous_id)
        VALUES
          ('RET-OLD', 'Only', 'Old', 'only.old@example.com', 'SOLD001'),
          ('RET-BOTH', 'On', 'Both', 'on.both@example.com', 'SBOTH01')
        RETURNING student_id, student_number
        """
    )
    rows = db_cursor.fetchall()
    by_number = {number: sid for sid, number in rows}

    for number, offering_id in (
        ("RET-OLD", old_offering_id),
        ("RET-BOTH", old_offering_id),
        ("RET-BOTH", recent_offering_id),
    ):
        db_cursor.execute(
            """
            INSERT INTO offering_roster (offering_id, student_id)
            VALUES (%s, %s)
            """,
            (offering_id, by_number[number]),
        )
    db_cursor.connection.commit()

    try:
        dry = client.post(
            "/api/v1/admin/retention/scrub-offering",
            headers=_headers(),
            json={
                "offering_id": old_offering_id,
                "retention_months": 12,
                "dry_run": True,
            },
        )
        assert dry.status_code == 200
        dry_body = dry.json()
        assert dry_body["dry_run"] is True
        assert dry_body["eligible"] is True
        assert dry_body["students_considered"] == 2
        assert dry_body["students_scrubbed"] == 1
        assert dry_body["students_skipped_active_elsewhere"] == 1

        db_cursor.execute(
            "SELECT first_name FROM student WHERE student_number = 'RET-OLD'"
        )
        assert db_cursor.fetchone()[0] == "Only"

        real = client.post(
            "/api/v1/admin/retention/scrub-offering",
            headers=_headers(),
            json={
                "offering_id": old_offering_id,
                "retention_months": 12,
                "dry_run": False,
            },
        )
        assert real.status_code == 200
        real_body = real.json()
        assert real_body["students_scrubbed"] == 1
        assert real_body["students_skipped_active_elsewhere"] == 1

        db_cursor.execute(
            """
            SELECT first_name, email FROM student WHERE student_number = 'RET-OLD'
            """
        )
        assert db_cursor.fetchone() == (None, None)

        db_cursor.execute(
            """
            SELECT first_name, email FROM student WHERE student_number = 'RET-BOTH'
            """
        )
        assert db_cursor.fetchone() == ("On", "on.both@example.com")
    finally:
        db_cursor.execute(
            "DELETE FROM offering_roster WHERE offering_id IN (%s, %s)",
            (old_offering_id, recent_offering_id),
        )
        db_cursor.execute(
            "DELETE FROM student WHERE student_number IN ('RET-OLD', 'RET-BOTH')"
        )
        db_cursor.execute(
            "DELETE FROM course_offering WHERE offering_id IN (%s, %s)",
            (old_offering_id, recent_offering_id),
        )
        db_cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_cursor.connection.commit()


def test_scrub_offering_rejects_recent_without_force(client, db_cursor):
    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code)
        VALUES (1, 'Recent Course', 'RET102')
        RETURNING course_id
        """
    )
    course_id = db_cursor.fetchone()[0]
    db_cursor.execute(
        """
        INSERT INTO course_offering (course_id, section, term, year, status, end_date)
        VALUES (%s, '001', 'Summer', 2026, 'active', %s)
        RETURNING offering_id
        """,
        (course_id, date.today() - timedelta(days=5)),
    )
    offering_id = db_cursor.fetchone()[0]
    db_cursor.connection.commit()

    try:
        response = client.post(
            "/api/v1/admin/retention/scrub-offering",
            headers=_headers(),
            json={"offering_id": offering_id, "dry_run": True},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["eligible"] is False
        assert body["students_scrubbed"] == 0
        assert "retention window" in body["message"].lower()
    finally:
        db_cursor.execute(
            "DELETE FROM course_offering WHERE offering_id = %s", (offering_id,)
        )
        db_cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_cursor.connection.commit()

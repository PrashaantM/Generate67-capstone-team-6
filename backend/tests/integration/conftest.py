import os
import uuid

import pytest
from fastapi.testclient import TestClient
from jose import jwt


def auth_headers(user_id: int, role: str = "instructor") -> dict[str, str]:
    token = jwt.encode(
        {"sub": str(user_id), "role": role},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def create_exam_via_api(client, headers, offering_id, title="Integration Exam"):
    response = client.post(
        "/api/v1/exams",
        headers=headers,
        json={
            "offering_id": offering_id,
            "exam_title": title,
            "exam_date": "2026-10-15",
            "instructions": "Answer all questions.",
            "total_marks": 100,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


# backend/tests/integration/conftest.py
# --- add somewhere near other test helpers / stubs ---

def _stub_generate_response(count: int = 1, *, question_orders: list | None = None):
    """
    Minimal deterministic stub for the variant generator used by integration tests.

    The tests that failed only require:
      - response["count"] to equal the requested count
      - response["variants"] to be an array of objects with "variant_label" values like "A", "B", ...
    If other tests rely on more fields, expand this structure to match the app's generator contract.
    """
    variants = []
    for i in range(count):
        label = chr(65 + i)  # A, B, C, ...
        variant = {"variant_label": label}
        # Add optional fields if other tests / code expect them. Example placeholders:
        # variant["question_order"] = question_orders[i] if question_orders else []
        # variant["answer_mappings"] = []
        variants.append(variant)

    return {"count": count, "variants": variants}

@pytest.fixture(scope="session")
def api_client(db_connection):
    """FastAPI client backed by the real Postgres test database."""
    from app.main import app

    with TestClient(app) as client:
        yield client


@pytest.fixture
def instructor_user(db_connection):
    with db_connection.cursor() as cursor:
        cursor.execute(
            'SELECT user_id FROM "user" WHERE email = %s',
            ("instructor@example.com",),
        )
        row = cursor.fetchone()
    assert row is not None, "Seed instructor must exist (02_seed.sql)"
    return row[0]


@pytest.fixture
def other_instructor(db_connection):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user"
            (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            (
                "Other",
                "Instructor",
                f"other-{suffix}@example.com",
                "hashed_password_placeholder",
                "instructor",
            ),
        )
        user_id = cursor.fetchone()[0]
    db_connection.commit()
    return user_id


@pytest.fixture
def offering_id(db_connection, instructor_user):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO course (created_by_user_id, course_name, course_code)
            VALUES (%s, %s, %s)
            RETURNING course_id
            """,
            (instructor_user, f"Integration Course {suffix}", f"INT{suffix[:6].upper()}"),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO course_offering (course_id, section, term, year)
            VALUES (%s, %s, %s, %s)
            RETURNING offering_id
            """,
            (course_id, "001", "Winter", 2026),
        )
        offering_id = cursor.fetchone()[0]
    db_connection.commit()
    return offering_id

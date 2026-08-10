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


def test_admin_login(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@example.com",
            "password": "password123",
        },
    )

    assert response.status_code == 200

    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["role"] == "admin"
    assert body["user"]["email"] == "admin@example.com"
    assert body["user"]["role"] == "admin"
    assert "password_hash" not in body["user"]

    payload = jwt.decode(
        body["access_token"],
        os.environ["JWT_SECRET_KEY"],
        algorithms=["HS256"],
    )

    assert payload["sub"] == str(body["user"]["user_id"])
    assert payload["role"] == "admin"


def test_instructor_login(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "instructor@example.com",
            "password": "password123",
        },
    )

    assert response.status_code == 200

    body = response.json()
    assert body["role"] == "instructor"
    assert body["user"]["email"] == "instructor@example.com"
    assert body["user"]["role"] == "instructor"


def test_unknown_email(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "missing@example.com",
            "password": "password123",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_incorrect_password(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@example.com",
            "password": "wrong-password",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_deactivated_user(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "deactivated@example.com",
            "password": "password123",
        },
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "User account is inactive"


def test_pending_instructor_cannot_login(client, db_cursor):
    """An admin-created instructor who hasn't completed activation yet is blocked."""
    db_cursor.execute(
        """
        INSERT INTO "user" (first_name, last_name, email, password_hash, role, is_active, activated_at)
        VALUES ('Pending', 'Instructor', 'pending-login-test@example.com', %s, 'instructor', TRUE, NULL)
        """,
        (hash_password("password123"),),
    )
    db_cursor.connection.commit()

    try:
        response = client.post(
            "/api/v1/auth/login",
            json={
                "email": "pending-login-test@example.com",
                "password": "password123",
            },
        )

        assert response.status_code == 403
        assert "activat" in response.json()["detail"].lower()
    finally:
        db_cursor.execute(
            'DELETE FROM "user" WHERE email = %s',
            ("pending-login-test@example.com",),
        )
        db_cursor.connection.commit()


def test_invalid_email_format(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "not-an-email",
            "password": "password123",
        },
    )

    assert response.status_code == 422


def test_missing_required_fields(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@example.com",
        },
    )
    assert response.status_code == 422

    response = client.post(
        "/api/v1/auth/login",
        json={
            "password": "password123",
        },
    )
    assert response.status_code == 422

    response = client.post(
        "/api/v1/auth/login",
        json={},
    )
    assert response.status_code == 422
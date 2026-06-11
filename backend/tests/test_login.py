from fastapi.testclient import TestClient
from jose import jwt

from app.main import app
from app.security.tokens import SECRET_KEY, ALGORITHM


client = TestClient(app)


def test_login_seeded_admin_success():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@example.com",
            "password": "admin123",
        },
    )

    assert response.status_code == 200

    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "admin@example.com"
    assert body["user"]["role"] == "admin"
    assert "password_hash" not in body["user"]

    payload = jwt.decode(
        body["access_token"],
        SECRET_KEY,
        algorithms=[ALGORITHM],
    )

    assert payload["sub"] == str(body["user"]["user_id"])
    assert payload["role"] == "admin"


def test_login_seeded_instructor_success():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "instructor@example.com",
            "password": "instructor123",
        },
    )

    assert response.status_code == 200

    body = response.json()
    assert body["user"]["email"] == "instructor@example.com"
    assert body["user"]["role"] == "instructor"


def test_login_wrong_email_returns_401():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "missing@example.com",
            "password": "admin123",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_login_correct_email_wrong_password_returns_401():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@example.com",
            "password": "wrong-password",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_login_invalid_email_format_returns_422():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "not-an-email",
            "password": "admin123",
        },
    )

    assert response.status_code == 422
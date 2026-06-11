from fastapi.testclient import TestClient
from jose import jwt

from app.main import app
from app.security.tokens import SECRET_KEY, ALGORITHM


client = TestClient(app)


def test_admin_can_log_in():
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


def test_instructor_can_log_in():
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


def test_login_fails_for_unknown_email():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "missing@example.com",
            "password": "admin123",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_login_fails_for_incorrect_password():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@example.com",
            "password": "wrong-password",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_login_rejects_invalid_email_format():
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "not-an-email",
            "password": "admin123",
        },
    )

    assert response.status_code == 422
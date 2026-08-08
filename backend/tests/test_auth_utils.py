import datetime
import os

import pytest
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from jose import ExpiredSignatureError, JWTError, jwt

from app.auth_utils import (
    decode_token,
    get_current_user,
    require_admin,
    require_instructor,
    require_owner,
    require_owner_or_admin,
)

load_dotenv()

secret_key = os.getenv("JWT_SECRET_KEY")

valid_payload = {
    "sub": "1234567890",
    "firstName": "John",
    "lastName": "Doe",
    "role": "admin",
}

instructor_payload = {
    "sub": "9876543210",
    "firstName": "Jane",
    "lastName": "Instructor",
    "role": "instructor",
}

expired_payload = {
    "sub": "1234567890",
    "firstName": "John",
    "lastName": "Doe",
    "role": "admin",
    "exp": datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=10),
}


def create_token(payload, key):
    token = jwt.encode(payload, key, algorithm="HS256")
    return token


def test_decode_token_valid():
    token = create_token(valid_payload, secret_key)
    decoded_token = decode_token(token, secret_key)

    assert decoded_token == valid_payload


def test_decode_token_invalid():
    token = "thisisnotavalidtoken"

    with pytest.raises(JWTError):
        decode_token(token, secret_key)


def test_decode_token_expired():
    token = create_token(expired_payload, secret_key)

    with pytest.raises(ExpiredSignatureError):
        decode_token(token, secret_key)


def test_decode_token_signature_invalid():
    key = "wrong-key"
    token = create_token(valid_payload, key=key)

    with pytest.raises(JWTError):
        decode_token(token, secret_key)


app = FastAPI()
client = TestClient(app)


@app.get("/protected")
async def protected_route(user: dict = Depends(get_current_user)):
    return user


@app.get("/admin")
async def admin_route(admin: dict = Depends(require_admin)):
    return admin


@app.get("/instructor")
async def instructor_route(instructor: dict = Depends(require_instructor)):
    return instructor


def test_get_current_user():
    token = create_token(valid_payload, secret_key)
    response = client.get("/protected", headers={"Authorization": f"Bearer {token}"})
    response_json = response.json()

    assert response.status_code == 200
    assert response_json["sub"] == valid_payload["sub"]
    assert response_json["firstName"] == valid_payload["firstName"]
    assert response_json["lastName"] == valid_payload["lastName"]


def test_get_current_user_expired():
    token = create_token(expired_payload, secret_key)
    response = client.get("/protected", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["detail"] == "session is expired or invalid token"


def test_get_current_user_invalid():
    token = "thisisnotavalidtoken"
    response = client.get("/protected", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["detail"] == "session is expired or invalid token"


def test_get_current_user_no_header():
    response = client.get("/protected")

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authenticated"


def test_get_current_user_missing_sub():
    payload = {
        "firstName": "No",
        "lastName": "Subject",
        "role": "instructor",
    }

    token = create_token(payload, secret_key)
    response = client.get("/protected", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid token: missing user id"


def test_get_current_user_missing_role():
    payload = {
        "sub": "1234567890",
        "firstName": "No",
        "lastName": "Role",
    }

    token = create_token(payload, secret_key)
    response = client.get("/protected", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid token: missing role"


def test_require_admin_valid():
    token = create_token(valid_payload, secret_key)
    response = client.get("/admin", headers={"Authorization": f"Bearer {token}"})
    response_json = response.json()

    assert response.status_code == 200
    assert response_json["role"] == "admin"


def test_require_admin_invalid():
    token = create_token(instructor_payload, secret_key)
    response = client.get("/admin", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 403
    assert response.json()["detail"] == "Invalid role"


def test_require_admin_no_header():
    response = client.get("/admin")

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authenticated"


def test_require_admin_invalid_token():
    token = "invalid-token"
    response = client.get("/admin", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["detail"] == "session is expired or invalid token"


def test_require_instructor_valid():
    token = create_token(instructor_payload, secret_key)
    response = client.get("/instructor", headers={"Authorization": f"Bearer {token}"})
    response_json = response.json()

    assert response.status_code == 200
    assert response_json["role"] == "instructor"


def test_require_instructor_invalid_admin():
    token = create_token(valid_payload, secret_key)
    response = client.get("/instructor", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 403
    assert response.json()["detail"] == "Invalid role"


def test_require_instructor_no_header():
    response = client.get("/instructor")

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authenticated"


def test_require_instructor_invalid_token():
    token = "invalid-token"
    response = client.get("/instructor", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["detail"] == "session is expired or invalid token"


def test_require_owner_or_admin_allows_admin():
    require_owner_or_admin(
        owner_user_id=999,
        current_user={"sub": "123", "role": "admin"},
    )


def test_require_owner_or_admin_allows_owner():
    require_owner_or_admin(
        owner_user_id=123,
        current_user={"sub": "123", "role": "instructor"},
    )


def test_require_owner_or_admin_blocks_non_owner():
    with pytest.raises(HTTPException) as exc_info:
        require_owner_or_admin(
            owner_user_id=999,
            current_user={"sub": "123", "role": "instructor"},
        )

    assert exc_info.value.status_code == 404
    assert exc_info.value.detail == "Resource not found"


def test_require_owner_or_admin_blocks_missing_sub():
    with pytest.raises(HTTPException) as exc_info:
        require_owner_or_admin(
            owner_user_id=123,
            current_user={"role": "instructor"},
        )

    assert exc_info.value.status_code == 401
    assert exc_info.value.detail == "Invalid token: missing user id"


def test_require_owner_allows_owner():
    require_owner(
        owner_user_id=123,
        current_user={"sub": "123", "role": "instructor"},
    )


def test_require_owner_blocks_non_owner():
    with pytest.raises(HTTPException) as exc_info:
        require_owner(
            owner_user_id=999,
            current_user={"sub": "123", "role": "instructor"},
        )

    assert exc_info.value.status_code == 404
    assert exc_info.value.detail == "Resource not found"


def test_require_owner_blocks_admin():
    with pytest.raises(HTTPException) as exc_info:
        require_owner(
            owner_user_id=999,
            current_user={"sub": "123", "role": "admin"},
        )

    assert exc_info.value.status_code == 404
    assert exc_info.value.detail == "Resource not found"


def test_require_owner_blocks_missing_sub():
    with pytest.raises(HTTPException) as exc_info:
        require_owner(
            owner_user_id=123,
            current_user={"role": "instructor"},
        )

    assert exc_info.value.status_code == 401
    assert exc_info.value.detail == "Invalid token: missing user id"
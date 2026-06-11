# Toekn creation
# Token decoding
# expiry handling
from dotenv import load_dotenv
import os
load_dotenv()
secret_key = os.getenv("JWT_SECRET_KEY")

from app.jwt_utils import create_token, decode_token

import pytest

from jose import ExpiredSignatureError, JWTError, jwt

from datetime import datetime, timezone, timedelta


valid_admin_payload = {
    "sub": "1234567890", 
    "role": "admin",
    "exp":datetime.now(timezone.utc) + timedelta(hours=1)
    }
expired_admin_payload = {
    "sub": "1234567890",
    "role": "admin",
    "exp": datetime.now(timezone.utc) - timedelta(hours=10),
}


# create_token
def test_create_token_valid():
    user_id = valid_admin_payload.get("sub")
    role = valid_admin_payload.get("role")
    token = create_token(user_id, role)
    current_time = datetime.now(timezone.utc)
    payload = jwt.decode(token, secret_key, algorithms=["HS256"])
    assert payload.get("sub") == user_id and payload.get("role") == role and datetime.fromtimestamp(payload.get("exp"), tz = timezone.utc) > current_time 

@pytest.mark.parametrize("user_id, role", [
    (None, "admin"),
    ("12345", None),
    (None, None),
    ("",""),
    ("12345", "")
])
def test_create_token_invalid(user_id, role):
    with pytest.raises(JWTError):
        create_token(user_id, role)


# Token decoding
def test_decode_token_valid():
    token = jwt.encode(valid_admin_payload, secret_key, algorithm="HS256")
    payload = decode_token(token)
    assert payload.get("sub") == valid_admin_payload.get("sub") and payload.get("role") == valid_admin_payload.get("role") and datetime.fromtimestamp(payload.get("exp"), tz = timezone.utc) == valid_admin_payload.get("exp")
    
@pytest.mark.parametrize("token", [
    (None),
    (""),
    ("fjdiaoj"),
    ("fhdaihf.hfdaifh")
])
def test_decode_token_invalid(token):
    with pytest.raises(JWTError):
        decode_token(token)

def test_decode_token_expired():
    token = jwt.encode(expired_admin_payload, secret_key, algorithm="HS256")
    with pytest.raises(ExpiredSignatureError):
        decode_token(token)
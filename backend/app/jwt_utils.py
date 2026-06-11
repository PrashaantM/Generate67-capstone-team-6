# Token creation
# Token decoding
# expiry handling

from dotenv import load_dotenv
import os
import jose
from jose import JWTError, jwt

load_dotenv()
secret_key = os.getenv("JWT_SECRET_KEY")
if secret_key is None:
    raise RuntimeError("JWT_SECRET_KEY environment variable must be set")

from datetime import datetime, timezone, timedelta

def create_token(user_id, role):
    if user_id is None or role is None or user_id == "" or role == "":
        raise JWTError()
    expiry = datetime.now(timezone.utc) + timedelta(hours=1)
    payload = {"sub": user_id, "role": role, "exp": expiry}
    token = jwt.encode(payload, secret_key, algorithm="HS256")
    return token

def decode_token(token):
    if token is None or token == "":
        raise JWTError()
    # JWT format requires 3 parts: header.payload.signature
    if len(token.split(".")) < 3:
        raise JWTError()
    
    payload = jwt.decode(token, secret_key, algorithms=["HS256"])
    return payload
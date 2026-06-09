from fastapi import security, Depends, HTTPException, status
from jose import JWTError, jwt
from dotenv import load_dotenv
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import os

load_dotenv()
secret_key = os.getenv("JWT_SECRET_KEY")
security = HTTPBearer()

def decode_token(token, secret_key):
    decoded_token = jwt.decode(token=token, key=secret_key, algorithms=["HS256"])
    return decoded_token
    
def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        token = credentials.credentials
        payload = decode_token(token, secret_key)
        return payload
    except JWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="session is expired or invalid token") from exc

def require_admin(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        token = credentials.credentials
        payload = decode_token(token, secret_key)
    except JWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="session is expired or invalid token") from exc
    if payload.get("role") != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid role")
    else:
        return payload
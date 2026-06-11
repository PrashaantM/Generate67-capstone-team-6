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
    
def require_instructor(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        token = credentials.credentials
        payload = decode_token(token, secret_key)
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="session is expired or invalid token"
        ) from exc

    if payload.get("role") != "instructor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid role"
        )

    return payload


def require_owner_or_admin(owner_user_id: int, current_user: dict):
    """
    Allows admins to access any resource.
    Allows instructors only if they own the resource.
    """
    if current_user.get("role") == "admin":
        return

    if int(current_user.get("sub")) != int(owner_user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource not found"
        )
    
def require_owner(owner_user_id: int, current_user: dict):
    """
    Allows only the user/instructor who owns the resource.
    Admin override is not allowed here.
    """
    if int(current_user.get("sub")) != int(owner_user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource not found"
        )
"""
Authentication routes: registration, login, token refresh.

POST /api/v1/auth/register  — create a new instructor or admin account
POST /api/v1/auth/login     — exchange credentials for a JWT access token
POST /api/v1/auth/refresh   — issue a new access token from a refresh token

Implementation notes:
- Passwords must be hashed with passlib[bcrypt] before storing (never store plaintext)
- Access tokens: short-lived JWT signed with JWT_SECRET_KEY (HS256)
- Use python-jose for encoding/decoding tokens
- Protect downstream routes with a reusable `get_current_user` dependency
"""
from fastapi import APIRouter

router = APIRouter(prefix="/auth", tags=["auth"])


# TODO: implement POST /register
# TODO: implement POST /login
# TODO: implement POST /refresh

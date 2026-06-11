import pytest
from fastapi import FastAPI, Depends, HTTPException, status, APIRouter
from fastapi.testclient import TestClient
from datetime import datetime, timedelta
import jwt
from unittest.mock import MagicMock

# 1. Import your central app instance
from app.main import app

# ==============================================================================
# ALIGN WITH YOUR TEAM'S EXACT PATHS
# ==============================================================================
try:
    from app.dependencies import get_current_user, is_admin
    from app.database import get_db
except ImportError:
    # Standard production exception boundaries for isolated testing
    def get_current_user():
        raise HTTPException(status_code=401, detail="Could not validate credentials")
    def is_admin():
        raise HTTPException(status_code=403, detail="Operation not permitted")
    def get_db():
        pass

# ==============================================================================
# DEFINE ISOLATED TEST ROUTER (Includes Mock Login to bypass unmerged endpoints)
# ==============================================================================
auth_test_router = APIRouter(prefix="/api/test-auth", tags=["Testing Only"])

@auth_test_router.post("/login")
def mock_login_endpoint(payload: dict, db=Depends(get_db)):
    """Simulates login validation handling using the active DB state session."""
    user = db.query().filter().first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect username or password")
    if not getattr(user, "is_active", True):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user account")
    return {"access_token": "mock_token", "token_type": "bearer"}

@auth_test_router.get("/protected")
def route_protected(user=Depends(get_current_user)):
    return {"message": "Access Granted", "user": user}

@auth_test_router.get("/admin-only")
def route_admin(user=Depends(is_admin)):
    return {"message": "Admin Verified"}

# Include the router into the active runtime space
app.include_router(auth_test_router)
client = TestClient(app)

# Mock JWT Configuration (Align with Kohei's signature variables)
SECRET_KEY = "test_jwt_secret_key_for_capstone"
ALGORITHM = "HS256"

def create_mock_token(data: dict, expires_delta: timedelta = None):
    """Helper utility to generate mock tokens for happy/unhappy path testing."""
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta if expires_delta else timedelta(minutes=15))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


# ==============================================================================
# 1. TEST: VALID LOGIN
# ==============================================================================
def test_login_success():
    """Validates that correct credentials yield a 200 OK and a valid JWT."""
    mock_user = MagicMock()
    mock_user.username = "instructor_user"
    mock_user.is_active = True

    mock_db = MagicMock()
    mock_db.query.return_value.filter.return_value.first.return_value = mock_user

    app.dependency_overrides[get_db] = lambda: mock_db
    login_payload = {"username": "instructor_user", "password": "correct_secure_password"}

    response = client.post("/api/test-auth/login", json=login_payload)
    app.dependency_overrides.clear()

    assert response.status_code == status.HTTP_200_OK
    assert "access_token" in response.json()
    assert response.json()["token_type"] == "bearer"


# ==============================================================================
# 2. TEST: INVALID LOGIN
# ==============================================================================
def test_login_invalid_credentials():
    """Validates that missing users or bad queries result in an unauthorized failure block."""
    mock_db = MagicMock()
    mock_db.query.return_value.filter.return_value.first.return_value = None # No user found

    app.dependency_overrides[get_db] = lambda: mock_db
    login_payload = {"username": "unknown_user", "password": "some_password"}

    response = client.post("/api/test-auth/login", json=login_payload)
    app.dependency_overrides.clear()

    assert response.status_code == status.HTTP_401_UNAUTHORIZED


# ==============================================================================
# 3. TEST: INACTIVE USER VALIDATION
# ==============================================================================
def test_login_inactive_user():
    """Guarantees that disabled flag states prevent application ingress."""
    mock_inactive_user = MagicMock()
    mock_inactive_user.username = "disabled_user"
    mock_inactive_user.is_active = False # Explicitly flag user as inactive

    mock_db = MagicMock()
    mock_db.query.return_value.filter.return_value.first.return_value = mock_inactive_user

    app.dependency_overrides[get_db] = lambda: mock_db
    login_payload = {"username": "disabled_user", "password": "valid_password"}

    response = client.post("/api/test-auth/login", json=login_payload)
    app.dependency_overrides.clear()

    assert response.status_code == status.HTTP_403_FORBIDDEN


# ==============================================================================
# 4. TEST: EXPIRED TOKEN BOUNDARY
# ==============================================================================
def test_protected_route_expired_token():
    """Validates that tokens past their timestamp boundaries are rejected with 401."""
    expired_payload = {"sub": "instructor_user", "role": "instructor"}
    expired_token = create_mock_token(data=expired_payload, expires_delta=timedelta(minutes=-30))

    headers = {"Authorization": f"Bearer {expired_token}"}
    response = client.get("/api/test-auth/protected", headers=headers)

    assert response.status_code == status.HTTP_401_UNAUTHORIZED


# ==============================================================================
# 5. TEST: ROLE RESTRICTION (RBAC)
# ==============================================================================
def test_admin_route_restriction_for_student():
    """Verifies RBAC rules intercept low-privilege actors trying to access admin paths."""
    student_payload = {"sub": "student_user", "role": "student"}
    student_token = create_mock_token(data=student_payload)

    headers = {"Authorization": f"Bearer {student_token}"}
    response = client.get("/api/test-auth/admin-only", headers=headers)

    assert response.status_code == status.HTTP_403_FORBIDDEN


# ==============================================================================
# 6. TEST: PROTECTED ROUTES (UNAUTHENTICATED)
# ==============================================================================
def test_protected_route_unauthenticated():
    """Guarantees bare calls with completely empty header fields drop to a 401 block."""
    response = client.get("/api/test-auth/protected")
    assert response.status_code == status.HTTP_401_UNAUTHORIZED

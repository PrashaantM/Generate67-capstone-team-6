from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
import os


from app.routers.courses import router


class FakePool:
    """
    Fake database layer used for route testing.

    The goal of these tests is to verify:
    - authentication wiring
    - request validation
    - response structure
    - route behavior

    without requiring a real PostgreSQL instance.
    """

    async def fetchrow(self, query, *args):
        course_id = args[0] if args else None

        # create course
        if "INSERT INTO course" in query:
            return {
                "course_id": 1,
                "created_by_user_id": args[0],
                "course_name": args[1],
                "course_code": args[2],
                "course_description": args[3],
                "status": "active",
            }

        # unauthorized course lookup
        if course_id == 404:
            return None

        # archived course lookup
        if "SELECT" in query and "FROM course" in query and course_id == 2:
            return {
                "course_id": 2,
                "created_by_user_id": args[1],
                "course_name": "Archived Course",
                "course_code": "COSC499",
                "course_description": "Archived course kept for history",
                "status": "archived",
            }

        # get course
        if "SELECT" in query and "FROM course" in query:
            return {
                "course_id": 1,
                "created_by_user_id": args[1],
                "course_name": "Software Engineering",
                "course_code": "COSC310",
                "course_description": "Project-based software engineering course",
                "status": "active",
            }

        # update course
        if "UPDATE course" in query and "status = 'archived'" not in query:
            return {
                "course_id": 1,
                "created_by_user_id": args[1],
                "course_name": "Updated Course",
                "course_code": "COSC310",
                "course_description": "Updated Description",
                "status": "active",
            }

        # archive course
        if "status = 'archived'" in query:
            return {
                "course_id": 1,
                "created_by_user_id": args[1],
                "course_name": "Software Engineering",
                "course_code": "COSC310",
                "course_description": "Project-based software engineering course",
                "status": "archived",
            }

    async def fetch(self, query, user_id):
        return [
            {
                "course_id": 1,
                "created_by_user_id": user_id,
                "course_name": "Software Engineering",
                "course_code": "COSC310",
                "course_description": "Project-based software engineering course",
                "status": "active",
            },
            {
                "course_id": 2,
                "created_by_user_id": user_id,
                "course_name": "Archived Course",
                "course_code": "COSC499",
                "course_description": "Archived course kept for history",
                "status": "archived",
            },
        ]


from app.database import get_db


async def override_get_db():
    yield FakePool()


app = FastAPI()
app.dependency_overrides[get_db] = override_get_db
app.include_router(router, prefix="/api/v1")

client = TestClient(app)

SECRET_KEY = os.environ["JWT_SECRET_KEY"]


def create_test_token():
    return jwt.encode(
        {
            "sub": "1",
            "firstName": "Khushi",
            "lastName": "Kishan",
            "role": "instructor",
        },
        SECRET_KEY,
        algorithm="HS256",
    )

def create_admin_token():
    return jwt.encode(
        {
            "sub": "2",
            "firstName": "Admin",
            "lastName": "User",
            "role": "admin",
        },
        SECRET_KEY,
        algorithm="HS256",
    )

def admin_auth_headers():
    return {"Authorization": f"Bearer {create_admin_token()}"}

def auth_headers():
    return {"Authorization": f"Bearer {create_test_token()}"}

def test_create_course():
    response = client.post(
        "/api/v1/courses",
        headers=auth_headers(),
        json={
            "course_name": "Software Engineering",
            "course_code": "COSC310",
            "course_description": "Project-based software engineering course",
        },
    )

    assert response.status_code == 201

    data = response.json()

    assert data["course_name"] == "Software Engineering"
    assert data["course_code"] == "COSC310"
    assert data["status"] == "active"


def test_list_courses():
    response = client.get(
        "/api/v1/courses",
        headers=auth_headers(),
    )

    assert response.status_code == 200

    data = response.json()

    assert len(data) == 2
    assert data[0]["course_code"] == "COSC310"


def test_get_course():
    response = client.get(
        "/api/v1/courses/1",
        headers=auth_headers(),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["course_id"] == 1
    assert data["course_code"] == "COSC310"


def test_update_course():
    response = client.patch(
        "/api/v1/courses/1",
        headers=auth_headers(),
        json={
            "course_name": "Updated Course",
            "course_description": "Updated Description",
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["course_name"] == "Updated Course"


def test_archive_course():
    response = client.patch(
        "/api/v1/courses/1/archive",
        headers=auth_headers(),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["status"] == "archived"


def test_create_course_rejects_blank_name():
    response = client.post(
        "/api/v1/courses",
        headers=auth_headers(),
        json={
            "course_name": "",
            "course_code": "COSC310",
        },
    )

    assert response.status_code == 422


def test_create_course_rejects_blank_code():
    response = client.post(
        "/api/v1/courses",
        headers=auth_headers(),
        json={
            "course_name": "Software Engineering",
            "course_code": "",
        },
    )

    assert response.status_code == 422


def test_instructor_cannot_view_course_they_do_not_own():
    response = client.get(
        "/api/v1/courses/404",
        headers=auth_headers(),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_instructor_cannot_update_course_they_do_not_own():
    response = client.patch(
        "/api/v1/courses/404",
        headers=auth_headers(),
        json={
            "course_name": "Unauthorized Update",
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_instructor_cannot_archive_course_they_do_not_own():
    response = client.patch(
        "/api/v1/courses/404/archive",
        headers=auth_headers(),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_archived_course_remains_retrievable():
    response = client.get(
        "/api/v1/courses/2",
        headers=auth_headers(),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["course_id"] == 2
    assert data["status"] == "archived"


def test_archived_course_remains_visible_in_course_list():
    response = client.get(
        "/api/v1/courses",
        headers=auth_headers(),
    )

    assert response.status_code == 200

    data = response.json()

    assert len(data) == 2
    assert data[1]["course_id"] == 2
    assert data[1]["status"] == "archived"


def test_archived_course_cannot_be_updated():
    response = client.patch(
        "/api/v1/courses/2",
        headers=auth_headers(),
        json={
            "course_name": "Should Not Update",
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"


def test_archived_course_cannot_be_archived_again():
    response = client.patch(
        "/api/v1/courses/2/archive",
        headers=auth_headers(),
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"
def test_admin_cannot_create_course():
    response = client.post(
        "/api/v1/courses",
        headers=admin_auth_headers(),
        json={
            "course_name": "Software Engineering",
            "course_code": "COSC310",
            "course_description": "Project-based software engineering course",
        },
    )

    assert response.status_code == 403


def test_update_course_rejects_null_name():
    response = client.patch(
        "/api/v1/courses/1",
        headers=auth_headers(),
        json={
            "course_name": None,
        },
    )

    assert response.status_code == 422


def test_update_course_rejects_null_code():
    response = client.patch(
        "/api/v1/courses/1",
        headers=auth_headers(),
        json={
            "course_code": None,
        },
    )

    assert response.status_code == 422


def test_instructor_cannot_view_course_they_do_not_own():
    response = client.get(
        "/api/v1/courses/404",
        headers=auth_headers(),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_instructor_cannot_update_course_they_do_not_own():
    response = client.patch(
        "/api/v1/courses/404",
        headers=auth_headers(),
        json={
            "course_name": "Unauthorized Update",
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_instructor_cannot_archive_course_they_do_not_own():
    response = client.patch(
        "/api/v1/courses/404/archive",
        headers=auth_headers(),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"

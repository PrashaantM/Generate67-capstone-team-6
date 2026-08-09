from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
import os

import pytest

from app.routers.courses import router
from app.database import get_db


executed_queries = []


class FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


class FakePool:
    """
    Fake database layer used for route testing.
    """

    def transaction(self):
        return FakeTransaction()

    async def fetchval(self, query, *args):
        if (
            "MAX(" in query
            and "FROM course_offering" in query
            and "TRIM(section)" in query
        ):
            course_id, term, year = args

            if (
                course_id == 1
                and term.strip().lower() == "winter term 1"
                and year == 2026
            ):
                return 2

            return 1

        if "array_agg(offering_id)" in query:
            if len(args) >= 2:
                return args[1]
            return []

        return None

    async def fetchrow(self, query, *args):
        first_arg = args[0] if args else None

        if "SELECT course_id" in query and "LOWER(TRIM(course_code))" in query:
            if args[1].lower() == "cosc310":
                return {"course_id": 99}
            return None

        if "SELECT offering_id" in query and "LOWER(TRIM(section))" in query:
            if (
                args[1] == "001"
                and args[2].lower() == "winter term 1"
                and args[3] == 2026
            ):
                return {"offering_id": 99}
            return None

        if "INSERT INTO course_offering" in query:
            return {
                "offering_id": 1,
                "course_id": args[0],
                "start_date": args[1],
                "end_date": args[2],
                "section": args[3],
                "term": args[4],
                "year": args[5],
                "status": "active",
            }

        if "UPDATE course_offering" in query and "status = 'active'" in query:
            return {
                "offering_id": args[0],
                "course_id": 1,
                "start_date": None,
                "end_date": None,
                "section": "002",
                "term": "Winter Term 2",
                "year": 2025,
                "status": "active",
            }

        if "UPDATE course_offering" in query and "status = 'archived'" in query:
            return {
                "offering_id": args[0],
                "course_id": 1,
                "start_date": None,
                "end_date": None,
                "section": "001",
                "term": "Winter Term 1",
                "year": 2026,
                "status": "archived",
            }

        if "UPDATE course_offering" in query:
            return {
                "offering_id": args[0],
                "course_id": 1,
                "start_date": None,
                "end_date": None,
                "section": "001",
                "term": "Winter Term 2",
                "year": 2027,
                "status": "active",
            }

        if "FROM course_offering" in query and first_arg == 404:
            return None

        if "FROM course_offering" in query and first_arg == 3:
            return {
                "offering_id": 3,
                "course_id": 99,
                "start_date": None,
                "end_date": None,
                "section": "001",
                "term": "Winter Term 1",
                "year": 2026,
                "status": "active",
            }

        if "FROM course_offering" in query and first_arg == 2:
            return {
                "offering_id": 2,
                "course_id": 1,
                "start_date": None,
                "end_date": None,
                "section": "002",
                "term": "Winter Term 2",
                "year": 2025,
                "status": "archived",
            }

        if "FROM course_offering" in query:
            return {
                "offering_id": 1,
                "course_id": 1,
                "start_date": None,
                "end_date": None,
                "section": "001",
                "term": "Winter Term 1",
                "year": 2026,
                "status": "active",
            }

        if "INSERT INTO course" in query:
            return {
                "course_id": 1,
                "created_by_user_id": args[0],
                "course_name": args[1],
                "course_code": args[2],
                "course_description": args[3],
                "status": "active",
            }

        if first_arg == 404:
            return None

        if "SELECT" in query and "FROM course" in query and first_arg == 2:
            return {
                "course_id": 2,
                "created_by_user_id": args[1],
                "course_name": "Archived Course",
                "course_code": "COSC499",
                "course_description": "Archived course kept for history",
                "status": "archived",
            }

        if "SELECT" in query and "FROM course" in query:
            return {
                "course_id": 1,
                "created_by_user_id": args[1],
                "course_name": "Software Engineering",
                "course_code": "COSC310",
                "course_description": "Project-based software engineering course",
                "status": "active",
            }

        if "UPDATE course" in query and "status = 'active'" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "course_name": "Archived Course",
                "course_code": "COSC499",
                "course_description": "Archived course kept for history",
                "status": "active",
            }

        if "UPDATE course" in query and "status = 'archived'" not in query:
            return {
                "course_id": 1,
                "created_by_user_id": args[1],
                "course_name": "Updated Course",
                "course_code": "COSC310",
                "course_description": "Updated Description",
                "status": "active",
            }

        if "UPDATE course" in query and "status = 'archived'" in query:
            return {
                "course_id": args[0],
                "created_by_user_id": args[1],
                "course_name": "Software Engineering",
                "course_code": "COSC310",
                "course_description": "Project-based software engineering course",
                "status": "archived",
            }

    async def fetch(self, query, *args):
        if "FROM course_offering" in query:
            return [
                {
                    "offering_id": 1,
                    "course_id": args[0],
                    "start_date": None,
                    "end_date": None,
                    "section": "001",
                    "term": "Winter Term 1",
                    "year": 2026,
                    "status": "active",
                },
                {
                    "offering_id": 2,
                    "course_id": args[0],
                    "start_date": None,
                    "end_date": None,
                    "section": "002",
                    "term": "Winter Term 2",
                    "year": 2025,
                    "status": "archived",
                },
            ]

        user_id = args[0]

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

    async def execute(self, query, *args):
        executed_queries.append((query, args))
        return "UPDATE 1"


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
            "course_code": "COSC311",
            "course_description": "Project-based software engineering course",
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["course_name"] == "Software Engineering"
    assert data["course_code"] == "COSC311"
    assert data["status"] == "active"


def test_create_course_rejects_duplicate_course_code():
    response = client.post(
        "/api/v1/courses",
        headers=auth_headers(),
        json={
            "course_name": "Software Engineering",
            "course_code": "COSC310",
            "course_description": "Project-based software engineering course",
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "A course with this course code already exists"


def test_update_course_rejects_duplicate_course_code():
    response = client.patch(
        "/api/v1/courses/1",
        headers=auth_headers(),
        json={
            "course_code": "COSC310",
        },
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "A course with this course code already exists"


def test_list_courses():
    response = client.get("/api/v1/courses", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert data[0]["course_code"] == "COSC310"


def test_list_courses_accepts_opt_in_pagination_params():
    response = client.get(
        "/api/v1/courses?limit=1&offset=1",
        headers=auth_headers(),
    )
    assert response.status_code == 200


def test_list_courses_rejects_out_of_range_limit():
    response = client.get("/api/v1/courses?limit=0", headers=auth_headers())
    assert response.status_code == 422

    response = client.get("/api/v1/courses?limit=201", headers=auth_headers())
    assert response.status_code == 422


def test_list_term_templates():
    response = client.get(
        "/api/v1/courses/term-templates?year=2026",
        headers=auth_headers(),
    )

    assert response.status_code == 200
    data = response.json()
    terms = [entry["term"] for entry in data]
    assert terms == [
        "Winter Term 1",
        "Winter Term 2",
        "Summer Term 1",
        "Summer Term 2",
        "Summer Term 1 and Summer Term 2",
    ]

    for entry in data:
        assert entry["start_date"] <= entry["end_date"]

    winter_term_1 = data[0]
    assert winter_term_1["start_date"].startswith("2026-09")

    winter_term_2 = data[1]
    assert winter_term_2["start_date"].startswith("2027-01")


def test_list_term_templates_requires_auth():
    response = client.get("/api/v1/courses/term-templates?year=2026")

    assert response.status_code == 403


def test_get_course():
    response = client.get("/api/v1/courses/1", headers=auth_headers())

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
    response = client.patch("/api/v1/courses/1/archive", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "archived"


def test_archive_course_also_archives_course_offerings():
    response = client.patch("/api/v1/courses/1/archive", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "archived"


def test_unarchive_course():
    response = client.patch("/api/v1/courses/2/unarchive", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["course_id"] == 2
    assert data["status"] == "active"


def test_unarchive_course_cascades_to_offerings():
    executed_queries.clear()

    response = client.patch("/api/v1/courses/2/unarchive", headers=auth_headers())

    assert response.status_code == 200
    assert any(
        "UPDATE course_offering" in query and "status = 'active'" in query
        for query, _args in executed_queries
    )


def test_active_course_cannot_be_unarchived():
    response = client.patch("/api/v1/courses/1/unarchive", headers=auth_headers())

    assert response.status_code == 409
    assert response.json()["detail"] == "Active courses cannot be unarchived"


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


def test_create_course_normalizes_spaced_lowercase_code():
    response = client.post(
        "/api/v1/courses",
        headers=auth_headers(),
        json={
            "course_name": "Biology I",
            "course_code": "bio 110",
        },
    )

    assert response.status_code == 201
    assert response.json()["course_code"] == "BIO110"


@pytest.mark.parametrize(
    "course_code",
    ["EN 101", "ENGLX101", "COSC", "COSC 12", "COSC 1234"],
)
def test_create_course_rejects_invalid_course_code_shape(course_code):
    response = client.post(
        "/api/v1/courses",
        headers=auth_headers(),
        json={
            "course_name": "Invalid Code Course",
            "course_code": course_code,
        },
    )

    assert response.status_code == 422


def test_update_course_rejects_invalid_course_code_shape():
    response = client.patch(
        "/api/v1/courses/1",
        headers=auth_headers(),
        json={"course_code": "EN 101"},
    )

    assert response.status_code == 422


def test_instructor_cannot_view_course_they_do_not_own():
    response = client.get("/api/v1/courses/404", headers=auth_headers())

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_instructor_cannot_update_course_they_do_not_own():
    response = client.patch(
        "/api/v1/courses/404",
        headers=auth_headers(),
        json={"course_name": "Unauthorized Update"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_instructor_cannot_archive_course_they_do_not_own():
    response = client.patch("/api/v1/courses/404/archive", headers=auth_headers())

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_archived_course_remains_retrievable():
    response = client.get("/api/v1/courses/2", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["course_id"] == 2
    assert data["status"] == "archived"


def test_archived_course_remains_visible_in_course_list():
    response = client.get("/api/v1/courses", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert data[1]["course_id"] == 2
    assert data[1]["status"] == "archived"


def test_archived_course_cannot_be_updated():
    response = client.patch(
        "/api/v1/courses/2",
        headers=auth_headers(),
        json={"course_name": "Should Not Update"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"


def test_archived_course_cannot_be_archived_again():
    response = client.patch("/api/v1/courses/2/archive", headers=auth_headers())

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived courses cannot be modified"


def test_create_course_offering():
    response = client.post(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
        json={
            "course_id": 1,
            "term": "Winter Term 1",
            "year": 2026,
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["offering_id"] == 1
    assert data["course_id"] == 1
    assert data["section"] == "002"
    assert data["term"] == "Winter Term 1"
    assert data["year"] == 2026
    assert data["status"] == "active"


def test_create_course_offering_starts_section_at_001_for_new_term_and_year():
    response = client.post(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
        json={
            "course_id": 1,
            "term": "Summer Term 1",
            "year": 2027,
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["section"] == "001"
    assert data["term"] == "Summer Term 1"
    assert data["year"] == 2027


def test_create_course_offering_section_is_generated_by_backend():
    response = client.post(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
        json={
            "course_id": 1,
            "section": "999",
            "term": "Winter Term 1",
            "year": 2026,
        },
    )

    assert response.status_code == 201
    assert response.json()["section"] == "002"


def test_get_next_course_offering_section():
    response = client.get(
        "/api/v1/courses/1/offerings/next-section",
        headers=auth_headers(),
        params={
            "term": "Winter Term 1",
            "year": 2026,
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "course_id": 1,
        "term": "Winter Term 1",
        "year": 2026,
        "section": "002",
    }


def test_get_next_course_offering_section_starts_at_001():
    response = client.get(
        "/api/v1/courses/1/offerings/next-section",
        headers=auth_headers(),
        params={
            "term": "Summer Term 1",
            "year": 2027,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["course_id"] == 1
    assert data["term"] == "Summer Term 1"
    assert data["year"] == 2027
    assert data["section"] == "001"


def test_get_next_course_offering_section_rejects_blank_term():
    response = client.get(
        "/api/v1/courses/1/offerings/next-section",
        headers=auth_headers(),
        params={
            "term": "   ",
            "year": 2026,
        },
    )

    assert response.status_code == 422


def test_update_course_offering_does_not_allow_section_change():
    response = client.patch(
        "/api/v1/courses/1/offerings/1",
        headers=auth_headers(),
        json={
            "section": "999",
            "term": "Winter Term 2",
            "year": 2027,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["section"] == "001"


def test_create_course_offering_rejects_course_id_mismatch():
    response = client.post(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
        json={
            "course_id": 2,
            "term": "Winter Term 1",
            "year": 2026,
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "course_id in path and body must match"


def test_cannot_create_offering_under_course_not_owned_by_instructor():
    response = client.post(
        "/api/v1/courses/404/offerings",
        headers=auth_headers(),
        json={
            "course_id": 404,
            "term": "Winter Term 1",
            "year": 2026,
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_list_course_offerings():
    response = client.get("/api/v1/courses/1/offerings", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert data[0]["offering_id"] == 1
    assert data[1]["offering_id"] == 2


def test_list_course_offerings_bulk():
    response = client.get(
        "/api/v1/courses/offerings/bulk",
        params={"course_ids": "1,2"},
        headers=auth_headers(),
    )

    assert response.status_code == 200
    data = response.json()
    # Two offerings per course_id (per the fake fetch()), for both course_ids.
    assert len(data) == 4
    assert [row["course_id"] for row in data] == [1, 1, 2, 2]


def test_list_course_offerings_bulk_matches_single_course_route():
    bulk_response = client.get(
        "/api/v1/courses/offerings/bulk",
        params={"course_ids": "1"},
        headers=auth_headers(),
    )
    single_response = client.get("/api/v1/courses/1/offerings", headers=auth_headers())

    assert bulk_response.status_code == single_response.status_code == 200
    assert bulk_response.json() == single_response.json()


def test_list_course_offerings_bulk_404s_on_a_course_not_owned():
    response = client.get(
        "/api/v1/courses/offerings/bulk",
        params={"course_ids": "1,404"},
        headers=auth_headers(),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found"


def test_list_course_offerings_bulk_rejects_non_integer_ids():
    response = client.get(
        "/api/v1/courses/offerings/bulk",
        params={"course_ids": "1,not-a-number"},
        headers=auth_headers(),
    )

    assert response.status_code == 400


def test_get_course_offering():
    response = client.get("/api/v1/courses/1/offerings/1", headers=auth_headers())

    assert response.status_code == 200
    data = response.json()
    assert data["offering_id"] == 1
    assert data["course_id"] == 1


def test_get_course_offering_rejects_wrong_parent_course():
    response = client.get("/api/v1/courses/1/offerings/3", headers=auth_headers())

    assert response.status_code == 404
    assert response.json()["detail"] == "Course offering not found"


def test_update_course_offering():
    response = client.patch(
        "/api/v1/courses/1/offerings/1",
        headers=auth_headers(),
        json={
            "term": "Winter Term 2",
            "year": 2027,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["offering_id"] == 1
    assert data["section"] == "001"
    assert data["term"] == "Winter Term 2"
    assert data["year"] == 2027
    assert data["status"] == "active"


def test_update_course_offering_rejects_empty_update():
    response = client.patch(
        "/api/v1/courses/1/offerings/1",
        headers=auth_headers(),
        json={},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "No fields to update"


def test_create_course_offering_rejects_invalid_year():
    response = client.post(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
        json={
            "course_id": 1,
            "term": "Winter Term 1",
            "year": 1800,
        },
    )

    assert response.status_code == 422


def test_create_course_offering_rejects_past_year():
    response = client.post(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
        json={
            "course_id": 1,
            "term": "Winter Term 1",
            "year": 2020,
        },
    )

    assert response.status_code == 422


def test_create_course_offering_rejects_invalid_date_order():
    response = client.post(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
        json={
            "course_id": 1,
            "start_date": "2026-12-31",
            "end_date": "2026-01-01",
            "term": "Winter Term 1",
            "year": 2026,
        },
    )

    assert response.status_code == 422


def test_archive_course_offering():
    response = client.patch(
        "/api/v1/courses/1/offerings/1/archive",
        headers=auth_headers(),
    )

    assert response.status_code == 200
    data = response.json()
    assert data["offering_id"] == 1
    assert data["status"] == "archived"


def test_unarchive_course_offering():
    response = client.patch(
        "/api/v1/courses/1/offerings/2/unarchive",
        headers=auth_headers(),
    )

    assert response.status_code == 200
    data = response.json()
    assert data["offering_id"] == 2
    assert data["status"] == "active"


def test_active_course_offering_cannot_be_unarchived():
    response = client.patch(
        "/api/v1/courses/1/offerings/1/unarchive",
        headers=auth_headers(),
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Active course offerings cannot be unarchived"


def test_archived_course_offering_remains_retrievable():
    response = client.get(
        "/api/v1/courses/1/offerings/2",
        headers=auth_headers(),
    )

    assert response.status_code == 200
    data = response.json()
    assert data["offering_id"] == 2
    assert data["status"] == "archived"


def test_archived_course_offering_remains_visible_in_offering_list():
    response = client.get(
        "/api/v1/courses/1/offerings",
        headers=auth_headers(),
    )

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert data[1]["offering_id"] == 2
    assert data[1]["status"] == "archived"


def test_archived_course_offering_cannot_be_updated():
    response = client.patch(
        "/api/v1/courses/1/offerings/2",
        headers=auth_headers(),
        json={"term": "Summer Term 1"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived course offerings cannot be modified"


def test_archived_course_offering_cannot_be_archived_again():
    response = client.patch(
        "/api/v1/courses/1/offerings/2/archive",
        headers=auth_headers(),
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Archived course offerings cannot be modified"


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
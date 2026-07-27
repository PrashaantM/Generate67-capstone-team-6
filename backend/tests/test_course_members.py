"""UR2.20 course collaborator API tests (fake DB)."""

from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers import courses


class FakeDB:
    def __init__(self):
        self.course = {
            "course_id": 10,
            "created_by_user_id": 1,
            "course_name": "Capstone",
            "course_code": "COSC 499",
            "course_description": "desc",
            "status": "active",
        }
        self.members = []
        self.users = {
            1: {
                "user_id": 1,
                "email": "owner@example.com",
                "first_name": "Owner",
                "last_name": "One",
                "role": "instructor",
                "is_active": True,
            },
            2: {
                "user_id": 2,
                "email": "collab@example.com",
                "first_name": "Collab",
                "last_name": "Two",
                "role": "instructor",
                "is_active": True,
            },
        }
        self.executed = []

    async def fetchrow(self, query, *args):
        q = " ".join(query.split())
        if "FROM course" in q and "user_can_access_course" in q and "course_id = $1" in q:
            course_id, user_id = args
            if course_id != self.course["course_id"]:
                return None
            if user_id == self.course["created_by_user_id"] or any(
                m["user_id"] == user_id for m in self.members
            ):
                return dict(self.course)
            return None
        if 'FROM "user" WHERE user_id = $1' in q:
            return self.users.get(args[0])
        if 'FROM "user"' in q and "LOWER(email)" in q:
            email = str(args[0]).lower()
            for user in self.users.values():
                if user["email"].lower() == email:
                    return user
            return None
        if "FROM course_member" in q and "SELECT 1" in q:
            course_id, user_id = args
            return {"exists": True} if any(
                m["course_id"] == course_id and m["user_id"] == user_id for m in self.members
            ) else None
        if "DELETE FROM course_member" in q:
            course_id, user_id = args
            before = len(self.members)
            self.members = [
                m for m in self.members if not (m["course_id"] == course_id and m["user_id"] == user_id)
            ]
            if len(self.members) == before:
                return None
            return {"course_member_id": 1}
        return None

    async def fetch(self, query, *args):
        q = " ".join(query.split())
        if "FROM course_member cm" in q:
            return [
                {
                    "user_id": self.users[m["user_id"]]["user_id"],
                    "email": self.users[m["user_id"]]["email"],
                    "first_name": self.users[m["user_id"]]["first_name"],
                    "last_name": self.users[m["user_id"]]["last_name"],
                }
                for m in self.members
                if m["course_id"] == args[0]
            ]
        return []

    async def execute(self, query, *args):
        self.executed.append((query, args))
        q = " ".join(query.split())
        if "INSERT INTO course_member" in q:
            self.members.append(
                {"course_id": args[0], "user_id": args[1], "role": "co_instructor"}
            )
        if "INSERT INTO audit_log" in q or "audit_log" in q.lower():
            return "OK"
        return "OK"


@pytest.fixture
def app_and_db():
    db = FakeDB()
    app = FastAPI()
    app.include_router(courses.router)

    async def override_db():
        yield db

    def owner_user():
        return {"sub": "1", "role": "instructor"}

    def collab_user():
        return {"sub": "2", "role": "instructor"}

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[require_instructor] = owner_user
    return app, db, owner_user, collab_user


def test_owner_can_add_and_list_member(app_and_db):
    app, db, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post("/courses/10/members", json={"email": "collab@example.com"})
    assert response.status_code == 201
    assert response.json()["role"] == "co_instructor"
    assert db.members[0]["user_id"] == 2

    listed = client.get("/courses/10/members")
    assert listed.status_code == 200
    roles = [row["role"] for row in listed.json()]
    assert roles == ["owner", "co_instructor"]


def test_member_can_view_course_after_add(app_and_db):
    app, db, owner_user, collab_user = app_and_db
    db.members.append({"course_id": 10, "user_id": 2, "role": "co_instructor"})
    app.dependency_overrides[require_instructor] = collab_user
    client = TestClient(app)

    response = client.get("/courses/10")
    assert response.status_code == 200
    assert response.json()["course_code"] == "COSC 499"


def test_non_member_cannot_view_course(app_and_db):
    app, db, _, _ = app_and_db

    def stranger():
        return {"sub": "99", "role": "instructor"}

    app.dependency_overrides[require_instructor] = stranger
    client = TestClient(app)
    assert client.get("/courses/10").status_code == 404


def test_member_cannot_add_collaborators(app_and_db):
    app, db, _, collab_user = app_and_db
    db.members.append({"course_id": 10, "user_id": 2, "role": "co_instructor"})
    app.dependency_overrides[require_instructor] = collab_user
    client = TestClient(app)

    response = client.post("/courses/10/members", json={"email": "owner@example.com"})
    assert response.status_code == 404


def test_owner_can_remove_member(app_and_db):
    app, db, owner_user, _ = app_and_db
    db.members.append({"course_id": 10, "user_id": 2, "role": "co_instructor"})
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.delete("/courses/10/members/2")
    assert response.status_code == 204
    assert db.members == []

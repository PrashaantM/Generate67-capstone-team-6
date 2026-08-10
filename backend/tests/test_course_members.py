"""UR2.20 course collaborator API tests (fake DB)."""

from datetime import datetime, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_course_staff, require_instructor
from app.database import get_db
from app.routers import courses

ACTIVATED = datetime(2026, 1, 1, tzinfo=timezone.utc)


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
        self.offerings = [
            {
                "offering_id": 100,
                "course_id": 10,
                "section": "A",
                "term": "Fall",
                "year": 2026,
            }
        ]
        self.ta_assignments = []
        self.users = {
            1: {
                "user_id": 1,
                "email": "owner@example.com",
                "first_name": "Owner",
                "last_name": "One",
                "role": "instructor",
                "is_active": True,
                "activated_at": ACTIVATED,
            },
            2: {
                "user_id": 2,
                "email": "collab@example.com",
                "first_name": "Collab",
                "last_name": "Two",
                "role": "instructor",
                "is_active": True,
                "activated_at": ACTIVATED,
            },
            3: {
                "user_id": 3,
                "email": "ta@example.com",
                "first_name": "Teaching",
                "last_name": "Assistant",
                "role": "ta",
                "is_active": True,
                "activated_at": ACTIVATED,
            },
            4: {
                "user_id": 4,
                "email": "pending@example.com",
                "first_name": "Pending",
                "last_name": "User",
                "role": "instructor",
                "is_active": True,
                "activated_at": None,
            },
            5: {
                "user_id": 5,
                "email": "inactive@example.com",
                "first_name": "Inactive",
                "last_name": "User",
                "role": "instructor",
                "is_active": False,
                "activated_at": ACTIVATED,
            },
        }
        self.executed = []
        self.audit_rows = []

    def transaction(self):
        class Transaction:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

        return Transaction()

    def _member_ids(self, course_id: int) -> set[int]:
        return {m["user_id"] for m in self.members if m["course_id"] == course_id}

    def _can_access(self, course_id: int, user_id: int) -> bool:
        if course_id != self.course["course_id"]:
            return False
        return (
            user_id == self.course["created_by_user_id"]
            or user_id in self._member_ids(course_id)
        )

    def _can_manage(self, course_id: int, user_id: int) -> bool:
        if not self._can_access(course_id, user_id):
            return False
        if user_id == self.course["created_by_user_id"]:
            return True
        return any(
            m["course_id"] == course_id
            and m["user_id"] == user_id
            and m["role"] == "co_instructor"
            for m in self.members
        )

    async def fetchval(self, query, *args):
        q = " ".join(query.split())
        if "user_can_manage_course" in q:
            return self._can_manage(args[0], args[1])
        if "FROM course_offering" in q and "array_agg" in q:
            course_id, offering_ids = args
            return [
                offering["offering_id"]
                for offering in self.offerings
                if offering["course_id"] == course_id
                and offering["offering_id"] in set(offering_ids)
            ]
        return None

    async def fetchrow(self, query, *args):
        q = " ".join(query.split())
        if "FROM course" in q and "user_can_access_course" in q and "course_id = $1" in q:
            course_id, user_id = args
            if self._can_access(course_id, user_id):
                return dict(self.course)
            return None
        if 'FROM "user" WHERE user_id = $1' in q or 'SELECT email FROM "user" WHERE user_id = $1' in q:
            return self.users.get(args[0])
        if 'FROM "user"' in q and "LOWER(email)" in q:
            email = str(args[0]).lower()
            for user in self.users.values():
                if user["email"].lower() == email:
                    return user
            return None
        if "FROM course_member cm" in q and "cm.role = 'ta'" in q:
            course_id, ta_user_id = args
            member = next(
                (
                    m
                    for m in self.members
                    if m["course_id"] == course_id
                    and m["user_id"] == ta_user_id
                    and m["role"] == "ta"
                ),
                None,
            )
            user = self.users.get(ta_user_id)
            if member and user and user["role"] == "ta":
                return {"exists": True}
            return None
        if "FROM course_member" in q and "SELECT 1" in q:
            course_id, user_id = args
            return {"exists": True} if any(
                m["course_id"] == course_id and m["user_id"] == user_id for m in self.members
            ) else None
        if "SELECT role FROM course_member" in q:
            course_id, user_id = args
            for member in self.members:
                if member["course_id"] == course_id and member["user_id"] == user_id:
                    return {"role": member["role"]}
            return None
        if 'INSERT INTO "user"' in q:
            user_id = max(self.users) + 1
            row = {
                "user_id": user_id,
                "first_name": args[0],
                "last_name": args[1],
                "email": args[2],
                "role": "ta",
                "is_active": True,
                "activated_at": None,
            }
            self.users[user_id] = row
            return row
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
        if 'FROM "user" u' in q and "role IN ('instructor', 'ta')" in q:
            owner_id, course_id, pattern = args
            pattern_text = str(pattern).strip("%").lower()
            member_ids = self._member_ids(course_id)
            rows = []
            for user in self.users.values():
                if user["user_id"] == owner_id:
                    continue
                if not user["is_active"] or user["role"] not in ("instructor", "ta"):
                    continue
                if user.get("activated_at") is None:
                    continue
                if user["user_id"] in member_ids:
                    continue
                haystack = " ".join(
                    [
                        user["email"],
                        user["first_name"],
                        user["last_name"],
                        f"{user['first_name']} {user['last_name']}",
                    ]
                ).lower()
                if pattern_text and pattern_text not in haystack:
                    continue
                rows.append(
                    {
                        "user_id": user["user_id"],
                        "email": user["email"],
                        "first_name": user["first_name"],
                        "last_name": user["last_name"],
                        "role": user["role"],
                    }
                )
            rows.sort(key=lambda row: (row["role"], row["last_name"], row["first_name"], row["email"]))
            return rows[:50]
        if "FROM course_member cm" in q and "JOIN" in q:
            return [
                {
                    "user_id": self.users[m["user_id"]]["user_id"],
                    "email": self.users[m["user_id"]]["email"],
                    "first_name": self.users[m["user_id"]]["first_name"],
                    "last_name": self.users[m["user_id"]]["last_name"],
                    "role": m["role"],
                }
                for m in self.members
                if m["course_id"] == args[0]
            ]
        if 'FROM "user"' in q and "user_id = ANY" in q:
            user_ids = set(args[0])
            return [
                {
                    "user_id": user["user_id"],
                    "email": user["email"],
                    "first_name": user["first_name"],
                    "last_name": user["last_name"],
                    "role": user["role"],
                    "is_active": user["is_active"],
                    "activated_at": user.get("activated_at"),
                }
                for user in self.users.values()
                if user["user_id"] in user_ids
            ]
        if "FROM offering_ta_assignment ota" in q:
            course_id, ta_user_id = args
            rows = []
            for assignment in self.ta_assignments:
                if assignment["ta_user_id"] != ta_user_id:
                    continue
                offering = next(
                    (
                        item
                        for item in self.offerings
                        if item["offering_id"] == assignment["offering_id"]
                        and item["course_id"] == course_id
                    ),
                    None,
                )
                if offering is None:
                    continue
                rows.append(
                    {
                        **assignment,
                        "section": offering["section"],
                        "term": offering["term"],
                        "year": offering["year"],
                    }
                )
            return rows
        if "FROM audit_log" in q and "course.member.add" in q:
            course_id = args[0]
            limit = args[1] if len(args) > 1 else 25
            rows = [
                row for row in self.audit_rows
                if row["target_id"] == course_id
            ][:limit]
            return rows
        return []

    async def execute(self, query, *args):
        self.executed.append((query, args))
        q = " ".join(query.split())
        if "INSERT INTO course_member" in q:
            role = args[2] if len(args) >= 3 else ("ta" if "'ta'" in query else "co_instructor")
            self.members.append(
                {
                    "course_id": args[0],
                    "user_id": args[1],
                    "role": role,
                }
            )
        if "DELETE FROM offering_ta_assignment" in q:
            course_id, ta_user_id = args
            offering_ids = {
                offering["offering_id"]
                for offering in self.offerings
                if offering["course_id"] == course_id
            }
            self.ta_assignments = [
                row
                for row in self.ta_assignments
                if not (
                    row["ta_user_id"] == ta_user_id
                    and row["offering_id"] in offering_ids
                )
            ]
        if "INSERT INTO offering_ta_assignment" in q:
            offering_id, ta_user_id, actor_id = args[:3]
            flags = {
                "can_view_exams": args[3],
                "can_view_roster": args[4],
                "can_view_results": args[5],
                "can_view_analytics": args[6],
                "can_grade": args[7],
            }
            existing = next(
                (
                    row
                    for row in self.ta_assignments
                    if row["offering_id"] == offering_id and row["ta_user_id"] == ta_user_id
                ),
                None,
            )
            if existing:
                existing.update(flags)
                existing["assigned_by_user_id"] = actor_id
            else:
                self.ta_assignments.append(
                    {
                        "offering_id": offering_id,
                        "ta_user_id": ta_user_id,
                        "assigned_by_user_id": actor_id,
                        **flags,
                    }
                )
        if "INSERT INTO audit_log" in q:
            self.audit_rows.insert(
                0,
                {
                    "audit_id": len(self.audit_rows) + 1,
                    "action": args[2],
                    "actor_email": args[1],
                    "details": args[7],
                    "success": args[6],
                    "created_at": "2026-08-04T12:00:00Z",
                    "target_id": args[4],
                },
            )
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
    app.dependency_overrides[require_course_staff] = owner_user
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
    app.dependency_overrides[require_course_staff] = collab_user
    client = TestClient(app)

    response = client.get("/courses/10")
    assert response.status_code == 200
    assert response.json()["course_code"] == "COSC 499"


def test_non_member_cannot_view_course(app_and_db):
    app, db, _, _ = app_and_db

    def stranger():
        return {"sub": "99", "role": "instructor"}

    app.dependency_overrides[require_instructor] = stranger
    app.dependency_overrides[require_course_staff] = stranger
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


def test_member_history_readable_by_owner_and_collab(app_and_db):
    app, db, owner_user, collab_user = app_and_db
    db.members.append({"course_id": 10, "user_id": 2, "role": "co_instructor"})
    db.audit_rows = [
        {
            "audit_id": 5,
            "action": "course.member.add",
            "actor_email": "owner@example.com",
            "details": "added collab@example.com",
            "success": True,
            "created_at": "2026-08-04T12:00:00Z",
            "target_id": 10,
        }
    ]

    app.dependency_overrides[require_instructor] = owner_user
    owner_client = TestClient(app)
    owner_history = owner_client.get("/courses/10/members/history")
    assert owner_history.status_code == 200
    assert owner_history.json()[0]["details"] == "added collab@example.com"
    assert owner_history.json()[0]["actor_email"] == "owner@example.com"

    app.dependency_overrides[require_instructor] = collab_user
    collab_client = TestClient(app)
    collab_history = collab_client.get("/courses/10/members/history")
    assert collab_history.status_code == 200
    assert len(collab_history.json()) == 1


def test_stranger_cannot_read_member_history(app_and_db):
    app, db, _, _ = app_and_db

    def stranger():
        return {"sub": "99", "role": "instructor"}

    app.dependency_overrides[require_instructor] = stranger
    client = TestClient(app)
    assert client.get("/courses/10/members/history").status_code == 404


def test_add_member_audit_uses_emails(app_and_db):
    app, db, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post("/courses/10/members", json={"email": "collab@example.com"})
    assert response.status_code == 201
    assert db.audit_rows[0]["action"] == "course.member.add"
    assert db.audit_rows[0]["actor_email"] == "owner@example.com"
    assert db.audit_rows[0]["details"] == "added collab@example.com"


def test_owner_can_invite_teaching_assistant(app_and_db):
    app, db, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post(
        "/courses/10/ta-invites",
        json={"first_name": "New", "last_name": "TA", "email": "new.ta@example.com"},
    )

    assert response.status_code == 201
    assert response.json()["role"] == "ta"
    created = next(user for user in db.users.values() if user["email"] == "new.ta@example.com")
    assert created["role"] == "ta"
    assert db.members[-1]["role"] == "ta"
    assert any("account_activation_token" in query for query, _ in db.executed)


def test_teaching_assistant_can_read_course(app_and_db):
    app, db, _, _ = app_and_db

    def ta_user():
        return {"sub": "3", "role": "ta"}

    db.members.append({"course_id": 10, "user_id": 3, "role": "ta"})
    app.dependency_overrides[require_course_staff] = ta_user
    client = TestClient(app)

    assert client.get("/courses/10").status_code == 200


def test_instructor_invites_route_removed(app_and_db):
    app, _, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post(
        "/courses/10/instructor-invites",
        json={"first_name": "New", "last_name": "Instructor", "email": "new@example.com"},
    )
    assert response.status_code == 404


def test_owner_lists_collaborator_candidates(app_and_db):
    app, db, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.get("/courses/10/collaborator-candidates")
    assert response.status_code == 200
    emails = {row["email"] for row in response.json()}
    assert emails == {"collab@example.com", "ta@example.com"}
    assert "pending@example.com" not in emails
    assert "inactive@example.com" not in emails
    assert "owner@example.com" not in emails

    db.members.append({"course_id": 10, "user_id": 2, "role": "co_instructor"})
    filtered = client.get("/courses/10/collaborator-candidates", params={"q": "Teaching"})
    assert filtered.status_code == 200
    assert [row["email"] for row in filtered.json()] == ["ta@example.com"]


def test_co_instructor_cannot_list_collaborator_candidates(app_and_db):
    app, db, _, collab_user = app_and_db
    db.members.append({"course_id": 10, "user_id": 2, "role": "co_instructor"})
    app.dependency_overrides[require_instructor] = collab_user
    client = TestClient(app)

    assert client.get("/courses/10/collaborator-candidates").status_code == 404


def test_owner_batch_invites_instructor_and_ta_with_assignments(app_and_db):
    app, db, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post(
        "/courses/10/collaborator-invites",
        json={
            "user_ids": [2, 3],
            "assignments": [
                {
                    "offering_id": 100,
                    "can_view_exams": True,
                    "can_view_roster": False,
                    "can_view_results": True,
                    "can_view_analytics": False,
                }
            ],
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["added_count"] == 2
    assert body["error_count"] == 0
    roles = {row["user_id"]: row["role"] for row in body["results"]}
    assert roles == {2: "co_instructor", 3: "ta"}
    assert {m["user_id"]: m["role"] for m in db.members} == {2: "co_instructor", 3: "ta"}
    assert db.ta_assignments == [
        {
            "offering_id": 100,
            "ta_user_id": 3,
            "assigned_by_user_id": 1,
            "can_view_exams": True,
            "can_view_roster": False,
            "can_view_results": True,
            "can_view_analytics": False,
            "can_grade": False,
        }
    ]


def test_co_instructor_cannot_batch_invite(app_and_db):
    app, db, _, collab_user = app_and_db
    db.members.append({"course_id": 10, "user_id": 2, "role": "co_instructor"})
    app.dependency_overrides[require_instructor] = collab_user
    client = TestClient(app)

    response = client.post(
        "/courses/10/collaborator-invites",
        json={"user_ids": [3]},
    )
    assert response.status_code == 404


def test_batch_invite_rejects_pending_and_inactive_alone(app_and_db):
    app, _, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post(
        "/courses/10/collaborator-invites",
        json={"user_ids": [4, 5]},
    )
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert detail["message"] == "No collaborators were invited"
    by_id = {row["user_id"]: row for row in detail["results"]}
    assert by_id[4]["detail"] == "Account is pending activation"
    assert by_id[5]["detail"] == "Account is inactive"


def test_batch_invite_partial_success_mixed_results(app_and_db):
    app, db, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post(
        "/courses/10/collaborator-invites",
        json={"user_ids": [3, 4, 999]},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["added_count"] == 1
    assert body["error_count"] == 2
    by_id = {row["user_id"]: row for row in body["results"]}
    assert by_id[3]["status"] == "added"
    assert by_id[4]["status"] == "error"
    assert by_id[4]["detail"] == "Account is pending activation"
    assert by_id[999]["status"] == "error"
    assert by_id[999]["detail"] == "User not found"
    assert db.members == [{"course_id": 10, "user_id": 3, "role": "ta"}]


def test_batch_invite_rejects_bad_offering_before_member_insert(app_and_db):
    app, db, owner_user, _ = app_and_db
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.post(
        "/courses/10/collaborator-invites",
        json={
            "user_ids": [3],
            "assignments": [
                {
                    "offering_id": 404,
                    "can_view_exams": True,
                    "can_view_roster": False,
                    "can_view_results": False,
                    "can_view_analytics": False,
                }
            ],
        },
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Course offering not found"
    assert db.members == []


def test_owner_can_replace_ta_assignments(app_and_db):
    app, db, owner_user, _ = app_and_db
    db.members.append({"course_id": 10, "user_id": 3, "role": "ta"})
    app.dependency_overrides[require_instructor] = owner_user
    client = TestClient(app)

    response = client.put(
        "/courses/10/tas/3/assignments",
        json={
            "assignments": [
                {
                    "offering_id": 100,
                    "can_view_exams": True,
                    "can_view_roster": True,
                    "can_view_results": False,
                    "can_view_analytics": False,
                }
            ]
        },
    )
    assert response.status_code == 200
    assert response.json() == [
        {
            "offering_id": 100,
            "can_view_exams": True,
            "can_view_roster": True,
            "can_view_results": False,
            "can_view_analytics": False,
            "can_grade": False,
            "section": "A",
            "term": "Fall",
            "year": 2026,
        }
    ]


def test_co_instructor_cannot_replace_ta_assignments(app_and_db):
    app, db, _, collab_user = app_and_db
    db.members.extend(
        [
            {"course_id": 10, "user_id": 2, "role": "co_instructor"},
            {"course_id": 10, "user_id": 3, "role": "ta"},
        ]
    )
    app.dependency_overrides[require_instructor] = collab_user
    client = TestClient(app)

    response = client.put(
        "/courses/10/tas/3/assignments",
        json={
            "assignments": [
                {
                    "offering_id": 100,
                    "can_view_exams": True,
                    "can_view_roster": False,
                    "can_view_results": False,
                    "can_view_analytics": False,
                }
            ]
        },
    )
    assert response.status_code == 404
    assert db.ta_assignments == []


def test_ta_cannot_replace_ta_assignments(app_and_db):
    app, db, _, _ = app_and_db

    def ta_user():
        return {"sub": "3", "role": "ta"}

    db.members.append({"course_id": 10, "user_id": 3, "role": "ta"})
    app.dependency_overrides[require_instructor] = ta_user
    client = TestClient(app)

    response = client.put(
        "/courses/10/tas/3/assignments",
        json={"assignments": []},
    )
    # TA auth dependency normally blocks before the route; with the override
    # the owner gate still rejects the mutation.
    assert response.status_code == 404


def test_non_member_cannot_replace_ta_assignments(app_and_db):
    app, db, _, _ = app_and_db
    db.members.append({"course_id": 10, "user_id": 3, "role": "ta"})

    def stranger():
        return {"sub": "99", "role": "instructor"}

    app.dependency_overrides[require_instructor] = stranger
    client = TestClient(app)

    response = client.put(
        "/courses/10/tas/3/assignments",
        json={"assignments": []},
    )
    assert response.status_code == 404

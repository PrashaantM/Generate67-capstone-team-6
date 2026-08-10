"""UR2.27 question bank sharing API tests (fake DB)."""

from contextlib import asynccontextmanager

import asyncpg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers import question_bank_shares


@asynccontextmanager
async def _fake_transaction():
    yield


class FakeDB:
    def __init__(self):
        self.bank = {
            "bank_id": 5,
            "course_id": 10,
            "created_by_user_id": 1,
            "bank_name": "Midterm Bank",
        }
        self.shares = []
        self.raise_on_share_insert = None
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
                "email": "viewer@example.com",
                "first_name": "View",
                "last_name": "Two",
                "role": "instructor",
                "is_active": True,
            },
            3: {
                "user_id": 3,
                "email": "manager@example.com",
                "first_name": "Manage",
                "last_name": "Three",
                "role": "instructor",
                "is_active": True,
            },
            4: {
                "user_id": 4,
                "email": "inactive@example.com",
                "first_name": "In",
                "last_name": "Active",
                "role": "instructor",
                "is_active": False,
            },
        }
        self.executed = []

    def transaction(self):
        return _fake_transaction()

    def _permission_for(self, bank_id, user_id):
        if bank_id != self.bank["bank_id"]:
            return None
        for share in self.shares:
            if share["bank_id"] == bank_id and share["user_id"] == user_id:
                return share["permission"]
        return None

    async def fetchrow(self, query, *args):
        q = " ".join(query.split())

        if "SELECT * FROM question_bank WHERE bank_id" in q:
            bank_id = args[0]
            return dict(self.bank) if bank_id == self.bank["bank_id"] else None

        if 'FROM "user"' in q and "LOWER(email)" in q:
            email = str(args[0]).lower()
            for user in self.users.values():
                if user["email"].lower() == email:
                    return user
            return None

        if 'FROM "user" WHERE user_id = $1' in q:
            return self.users.get(args[0])

        if "SELECT permission, can_manage_shares FROM question_bank_share" in q and "FOR UPDATE" in q:
            bank_id, user_id = args
            for share in self.shares:
                if share["bank_id"] == bank_id and share["user_id"] == user_id:
                    return {
                        "permission": share["permission"],
                        "can_manage_shares": share.get("can_manage_shares", False),
                    }
            return None

        if "SELECT 1 FROM question_bank_share" in q:
            bank_id, user_id = args
            return (
                {"exists": True}
                if any(s["bank_id"] == bank_id and s["user_id"] == user_id for s in self.shares)
                else None
            )

        if "UPDATE question_bank_share" in q and "RETURNING user_id" in q:
            bank_id, user_id, permission, can_manage_shares = args
            for share in self.shares:
                if share["bank_id"] == bank_id and share["user_id"] == user_id:
                    share["permission"] = permission
                    if can_manage_shares is not None:
                        share["can_manage_shares"] = can_manage_shares
                    return {
                        "user_id": user_id,
                        "permission": share["permission"],
                        "can_manage_shares": share.get("can_manage_shares", False),
                    }
            return None

        if "DELETE FROM question_bank_share" in q and "RETURNING share_id" in q:
            bank_id, user_id = args
            deleted_share = next(
                (s for s in self.shares if s["bank_id"] == bank_id and s["user_id"] == user_id),
                None,
            )
            if deleted_share is None:
                return None
            self.shares = [
                s for s in self.shares if not (s["bank_id"] == bank_id and s["user_id"] == user_id)
            ]
            return {
                "share_id": 1,
                "permission": deleted_share["permission"],
                "can_manage_shares": deleted_share.get("can_manage_shares", False),
            }

        return None

    async def fetchval(self, query, *args):
        q = " ".join(query.split())

        if "SELECT created_by_user_id FROM question_bank" in q:
            bank_id = args[0]
            return self.bank["created_by_user_id"] if bank_id == self.bank["bank_id"] else None

        if "SELECT permission FROM question_bank_share" in q:
            bank_id, user_id = args
            return self._permission_for(bank_id, user_id)

        if "SELECT can_manage_shares FROM question_bank_share" in q:
            bank_id, user_id = args
            for share in self.shares:
                if share["bank_id"] == bank_id and share["user_id"] == user_id:
                    return share.get("can_manage_shares", False)
            return None

        return None

    async def fetch(self, query, *args):
        q = " ".join(query.split())

        if "FROM question_bank_share qbs" in q and "JOIN \"user\" u" in q:
            bank_id = args[0]
            return [
                {
                    **self.users[s["user_id"]],
                    "permission": s["permission"],
                    "can_manage_shares": s.get("can_manage_shares", False),
                }
                for s in self.shares
                if s["bank_id"] == bank_id
            ]

        if "FROM question_bank_share qbs" in q and "INNER JOIN question_bank qb" in q:
            user_id = args[0]
            return [
                {
                    **self.bank,
                    "question_count": 0,
                    "permission": s["permission"],
                    "can_manage_shares": s.get("can_manage_shares", False),
                }
                for s in self.shares
                if s["user_id"] == user_id
            ]

        return []

    async def execute(self, query, *args):
        self.executed.append((query, args))
        q = " ".join(query.split())
        if "INSERT INTO question_bank_share" in q:
            if self.raise_on_share_insert is not None:
                raise self.raise_on_share_insert
            bank_id, user_id, permission, can_manage_shares = args
            self.shares.append({
                "bank_id": bank_id,
                "user_id": user_id,
                "permission": permission,
                "can_manage_shares": can_manage_shares,
            })
        return "OK"


@pytest.fixture
def app_and_db():
    db = FakeDB()
    app = FastAPI()
    app.include_router(question_bank_shares.router)

    async def override_db():
        yield db

    def owner_user():
        return {"sub": "1", "role": "instructor"}

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[require_instructor] = owner_user
    return app, db, owner_user


def _as(app, user_id: int):
    def actor():
        return {"sub": str(user_id), "role": "instructor"}

    app.dependency_overrides[require_instructor] = actor


def test_owner_can_add_and_list_share(app_and_db):
    app, db, _ = app_and_db
    client = TestClient(app)

    response = client.post("/banks/5/shares", json={"email": "viewer@example.com", "permission": "view"})
    assert response.status_code == 201
    assert response.json()["permission"] == "view"

    listed = client.get("/banks/5/shares")
    assert listed.status_code == 200
    assert [row["permission"] for row in listed.json()] == ["view"]


def test_add_share_rejects_unknown_email(app_and_db):
    app, db, _ = app_and_db
    client = TestClient(app)

    response = client.post("/banks/5/shares", json={"email": "nobody@example.com", "permission": "view"})
    assert response.status_code == 404
    assert response.json()["detail"] == (
        "No active instructor was found with this email. "
        "Check the spelling and use their registered login email."
    )


def test_add_share_rejects_inactive_instructor(app_and_db):
    app, db, _ = app_and_db
    client = TestClient(app)

    response = client.post("/banks/5/shares", json={"email": "inactive@example.com", "permission": "view"})
    assert response.status_code == 404
    assert response.json()["detail"] == (
        "No active instructor was found with this email. "
        "Check the spelling and use their registered login email."
    )


def test_add_share_rejects_self_share(app_and_db):
    app, db, _ = app_and_db
    client = TestClient(app)

    response = client.post("/banks/5/shares", json={"email": "owner@example.com", "permission": "edit"})
    assert response.status_code == 400
    assert response.json()["detail"] == "You already own this question bank"


def test_add_share_rejects_duplicate(app_and_db):
    app, db, _ = app_and_db
    client = TestClient(app)

    client.post("/banks/5/shares", json={"email": "viewer@example.com", "permission": "view"})
    response = client.post("/banks/5/shares", json={"email": "viewer@example.com", "permission": "edit"})
    assert response.status_code == 409
    assert response.json()["detail"] == "This instructor already has access to this question bank"


def test_add_share_rejects_conflict_from_a_concurrent_insert(app_and_db):
    """The pre-check SELECT finds nothing (no visible share yet), but the
    INSERT itself hits the DB-level unique constraint because another
    request shared the same bank with the same instructor in the race
    window between the two."""
    app, db, _ = app_and_db
    client = TestClient(app)

    exc = asyncpg.UniqueViolationError("duplicate key value violates unique constraint")
    exc.constraint_name = "question_bank_share_bank_id_user_id_key"
    db.raise_on_share_insert = exc

    response = client.post("/banks/5/shares", json={"email": "viewer@example.com", "permission": "view"})

    assert response.status_code == 409
    assert response.json()["detail"] == "This instructor already has access to this question bank"


def test_edit_share_holder_cannot_manage_shares(app_and_db):
    """Edit permission on a share does not let the recipient manage the share list."""
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 3, "permission": "edit"})
    _as(app, 3)
    client = TestClient(app)

    response = client.post("/banks/5/shares", json={"email": "viewer@example.com", "permission": "view"})
    assert response.status_code == 404
    assert response.json()["detail"] == "Question bank not found"


@pytest.mark.parametrize("permission", ["view", "edit"])
def test_non_creator_share_holder_cannot_manage_shares(app_and_db, permission):
    """Only the bank creator may add or remove shares."""
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 2, "permission": permission})
    _as(app, 2)
    client = TestClient(app)

    response = client.post("/banks/5/shares", json={"email": "manager@example.com", "permission": "view"})
    assert response.status_code == 404
    assert response.json()["detail"] == "Question bank not found"


def test_stranger_cannot_manage_shares(app_and_db):
    app, db, _ = app_and_db
    _as(app, 99)
    client = TestClient(app)

    response = client.get("/banks/5/shares")
    assert response.status_code == 404
    assert response.json()["detail"] == "Question bank not found"


def test_creator_can_grant_manage_shares_when_adding(app_and_db):
    app, db, _ = app_and_db
    client = TestClient(app)

    response = client.post(
        "/banks/5/shares",
        json={"email": "manager@example.com", "permission": "edit", "can_manage_shares": True},
    )
    assert response.status_code == 201
    assert response.json()["can_manage_shares"] is True

    listed = client.get("/banks/5/shares")
    assert listed.json()[0]["can_manage_shares"] is True


def test_non_creator_cannot_grant_manage_shares_when_adding(app_and_db):
    """A delegated share manager can add shares, but can't create new managers."""
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 3, "permission": "edit", "can_manage_shares": True})
    _as(app, 3)
    client = TestClient(app)

    response = client.post(
        "/banks/5/shares",
        json={"email": "viewer@example.com", "permission": "view", "can_manage_shares": True},
    )
    assert response.status_code == 403
    assert response.json()["detail"] == (
        "Only the bank creator can grant another instructor manage-shares access"
    )


def test_delegated_share_manager_can_add_and_remove_other_shares(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 3, "permission": "edit", "can_manage_shares": True})
    _as(app, 3)
    client = TestClient(app)

    added = client.post(
        "/banks/5/shares", json={"email": "viewer@example.com", "permission": "view"}
    )
    assert added.status_code == 201
    assert added.json()["can_manage_shares"] is False

    removed = client.delete("/banks/5/shares/2")
    assert removed.status_code == 204


def test_creator_can_toggle_can_manage_shares_on_update(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 2, "permission": "edit", "can_manage_shares": False})
    client = TestClient(app)

    response = client.patch(
        "/banks/5/shares/2", json={"permission": "edit", "can_manage_shares": True}
    )
    assert response.status_code == 200
    assert response.json()["can_manage_shares"] is True


def test_non_creator_cannot_toggle_can_manage_shares_on_update(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 3, "permission": "edit", "can_manage_shares": True})
    db.shares.append({"bank_id": 5, "user_id": 2, "permission": "view", "can_manage_shares": False})
    _as(app, 3)
    client = TestClient(app)

    response = client.patch(
        "/banks/5/shares/2", json={"permission": "view", "can_manage_shares": True}
    )
    assert response.status_code == 403
    assert response.json()["detail"] == (
        "Only the bank creator can change this instructor's manage-shares access"
    )


def test_non_creator_share_manager_can_update_permission_without_touching_flag(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 3, "permission": "edit", "can_manage_shares": True})
    db.shares.append({"bank_id": 5, "user_id": 2, "permission": "view", "can_manage_shares": False})
    _as(app, 3)
    client = TestClient(app)

    response = client.patch("/banks/5/shares/2", json={"permission": "edit"})
    assert response.status_code == 200
    assert response.json()["permission"] == "edit"
    assert response.json()["can_manage_shares"] is False


def test_delegated_share_manager_cannot_self_promote_permission(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 3, "permission": "view", "can_manage_shares": True})
    _as(app, 3)
    client = TestClient(app)

    response = client.patch("/banks/5/shares/3", json={"permission": "edit"})
    assert response.status_code == 403
    assert response.json()["detail"] == "You cannot change your own share permissions"
    assert db.shares[0]["permission"] == "view"


def test_creator_can_update_own_share_permission(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 1, "permission": "view", "can_manage_shares": False})
    client = TestClient(app)

    response = client.patch("/banks/5/shares/1", json={"permission": "edit"})
    assert response.status_code == 200
    assert db.shares[0]["permission"] == "edit"


def test_update_share_permission(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 2, "permission": "view"})
    client = TestClient(app)

    response = client.patch("/banks/5/shares/2", json={"permission": "edit"})
    assert response.status_code == 200
    assert response.json()["permission"] == "edit"
    assert db.shares[0]["permission"] == "edit"


def test_update_share_rejects_unknown_share(app_and_db):
    app, db, _ = app_and_db
    client = TestClient(app)

    response = client.patch("/banks/5/shares/2", json={"permission": "edit"})
    assert response.status_code == 404
    assert response.json()["detail"] == "This instructor does not have access to this question bank"


def test_remove_share(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 2, "permission": "view"})
    client = TestClient(app)

    response = client.delete("/banks/5/shares/2")
    assert response.status_code == 204
    assert db.shares == []


def test_shared_with_me_lists_banks_at_caller_permission(app_and_db):
    app, db, _ = app_and_db
    db.shares.append({"bank_id": 5, "user_id": 2, "permission": "edit"})
    _as(app, 2)
    client = TestClient(app)

    response = client.get("/banks/shared-with-me")
    assert response.status_code == 200
    body = response.json()
    assert len(body) == 1
    assert body[0]["bank_id"] == 5
    assert body[0]["permission"] == "edit"
    assert body[0]["can_edit"] is True
    assert body[0]["can_copy"] is True
    assert body[0]["can_manage_shares"] is False


def test_shared_with_me_empty_for_user_with_no_shares(app_and_db):
    app, db, _ = app_and_db
    _as(app, 2)
    client = TestClient(app)

    response = client.get("/banks/shared-with-me")
    assert response.status_code == 200
    assert response.json() == []

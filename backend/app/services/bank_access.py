"""
UR2.27: Shared helpers for question-bank sharing access control.

A question bank is accessible to its creator (question_bank.created_by_user_id)
and to any instructor granted a row in question_bank_share at one of two
permission levels:

- view: can see the bank and its questions.
- edit: can view and directly edit the bank's questions (and copy it).

Only the bank creator may manage the share list. Archiving/deleting the bank
itself stays creator-only.
"""

from fastapi import HTTPException, status

from app.services.course_access import is_course_owner, user_can_access_course

PERMISSION_RANK = {"view": 1, "edit": 2}


def normalize_bank_permission(permission: str | None) -> str | None:
    """Map legacy share levels (copy/manage) onto the current view/edit model."""
    if permission is None:
        return None
    if permission in ("copy", "manage", "edit"):
        return "edit"
    return permission


async def is_bank_creator(db, bank_id: int, user_id: int) -> bool:
    owner_id = await db.fetchval(
        "SELECT created_by_user_id FROM question_bank WHERE bank_id = $1",
        bank_id,
    )
    return owner_id is not None and int(owner_id) == int(user_id)


async def get_bank_permission(db, bank_id: int, user_id: int) -> str | None:
    """Returns the caller's share-row permission, or None if not shared."""
    if await is_bank_creator(db, bank_id, user_id):
        return None
    permission = await db.fetchval(
        "SELECT permission FROM question_bank_share WHERE bank_id = $1 AND user_id = $2",
        bank_id,
        user_id,
    )
    return normalize_bank_permission(permission)


async def get_bank_share_can_manage(db, bank_id: int, user_id: int) -> bool:
    """True if user_id's own share row on bank_id has can_manage_shares set."""
    return bool(
        await db.fetchval(
            "SELECT can_manage_shares FROM question_bank_share "
            "WHERE bank_id = $1 AND user_id = $2",
            bank_id,
            user_id,
        )
    )


async def can_view_bank(db, bank_id: int, user_id: int, course_id: int | None = None) -> bool:
    if await is_bank_creator(db, bank_id, user_id):
        return True

    if course_id is None:
        course_id = await db.fetchval(
            "SELECT course_id FROM question_bank WHERE bank_id = $1",
            bank_id,
        )
        if course_id is None:
            return False

    if await user_can_access_course(db, course_id, user_id):
        return True

    permission = await get_bank_permission(db, bank_id, user_id)
    return permission in ("view", "edit")


async def can_edit_bank(db, bank_id: int, user_id: int, course_id: int) -> bool:
    if await is_bank_creator(db, bank_id, user_id):
        return True
    permission = await get_bank_permission(db, bank_id, user_id)
    if permission is not None:
        return permission == "edit"
    return await user_can_access_course(db, course_id, user_id)


async def can_copy_bank(db, bank_id: int, user_id: int, course_id: int) -> bool:
    if await is_bank_creator(db, bank_id, user_id):
        return True
    permission = await get_bank_permission(db, bank_id, user_id)
    if permission is not None:
        return permission == "edit"
    if await is_course_owner(db, course_id, user_id):
        return True
    return False


async def can_delete_bank(db, bank_id: int, user_id: int, course_id: int) -> bool:
    """Archive/delete the bank shell — blocked for any share recipient (UR2.27)."""
    if await get_bank_permission(db, bank_id, user_id) is not None:
        return False
    if await is_bank_creator(db, bank_id, user_id):
        return True
    return await user_can_access_course(db, course_id, user_id)


def share_access_from_permission(
    permission: str | None, can_manage_shares: bool = False
) -> dict[str, bool]:
    """Access flags for a bank reached only through a share row (UR2.27)."""
    perm = normalize_bank_permission(permission)
    return {
        "can_view": perm in ("view", "edit"),
        "can_edit": perm == "edit",
        "can_copy": perm == "edit",
        "can_manage_shares": can_manage_shares,
        "can_delete_bank": False,
    }


async def can_manage_bank_shares(db, bank_id: int, user_id: int) -> bool:
    """True if user_id may add/remove/change shares on bank_id.

    The creator always can. A share holder can too, but only if their own
    share row has can_manage_shares set (delegated by the creator -- see
    module docstring; this flag itself can only be granted by the creator).
    """
    if await is_bank_creator(db, bank_id, user_id):
        return True
    return await get_bank_share_can_manage(db, bank_id, user_id)


async def get_bank_access_summary(
    db, bank_id: int, user_id: int, course_id: int
) -> dict[str, bool]:
    is_creator = await is_bank_creator(db, bank_id, user_id)
    if is_creator:
        return {
            "can_view": True,
            "can_edit": True,
            "can_copy": True,
            "can_manage_shares": True,
            "can_delete_bank": True,
        }

    permission = await get_bank_permission(db, bank_id, user_id)
    if permission is not None:
        can_manage_shares = await get_bank_share_can_manage(db, bank_id, user_id)
        caps = share_access_from_permission(permission, can_manage_shares)
        caps["can_view"] = True
        return caps

    has_course_access = await user_can_access_course(db, course_id, user_id)
    is_owner = has_course_access and await is_course_owner(db, course_id, user_id)

    return {
        "can_view": has_course_access,
        "can_edit": has_course_access,
        "can_copy": is_owner,
        "can_manage_shares": False,
        "can_delete_bank": has_course_access,
    }


async def require_bank_creator(db, bank_id: int, user_id: int) -> dict:
    bank = await db.fetchrow(
        "SELECT * FROM question_bank WHERE bank_id = $1",
        bank_id,
    )
    if not bank:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")
    if not await is_bank_creator(db, bank_id, user_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")
    return dict(bank)


async def require_bank_share_manager(db, bank_id: int, user_id: int) -> dict:
    """Raises 404 unless user_id is the bank creator or a delegated share manager."""
    bank = await db.fetchrow(
        "SELECT * FROM question_bank WHERE bank_id = $1",
        bank_id,
    )
    if not bank:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")
    if not await can_manage_bank_shares(db, bank_id, user_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")
    return dict(bank)


async def require_bank_permission(db, bank_id: int, user_id: int, min_permission: str) -> dict:
    """Raises 404 unless user_id has at least min_permission on bank_id."""
    bank = await db.fetchrow(
        "SELECT * FROM question_bank WHERE bank_id = $1",
        bank_id,
    )
    if not bank:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")

    if await is_bank_creator(db, bank_id, user_id):
        return dict(bank)

    permission = await get_bank_permission(db, bank_id, user_id)
    if permission is None or PERMISSION_RANK[permission] < PERMISSION_RANK[min_permission]:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")

    return dict(bank)

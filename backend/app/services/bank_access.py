"""
UR2.27: Shared helpers for question-bank sharing access control.

A question bank is accessible to its creator (question_bank.created_by_user_id,
implicitly at "manage" level) and to any instructor granted a row in
question_bank_share (see
infrastructure/database/init/19_question_bank_share.sql) at one of four
cumulative permission levels: view < copy < edit < manage.

- view:   can see the bank and its questions.
- copy:   view + can duplicate the bank into one of their own courses.
- edit:   copy + can directly edit the original bank's questions.
- manage: edit + can manage the bank's share list (invite/revoke/change level).

Archiving/deleting the bank itself stays owner-only, mirroring the
course-level pattern where owner-only actions stay owner-gated
(see app/services/course_access.py).
"""

from fastapi import HTTPException, status

from app.services.course_access import is_course_owner, user_can_access_course

PERMISSION_RANK = {"view": 1, "copy": 2, "edit": 3, "manage": 4}


async def get_bank_permission(db, bank_id: int, user_id: int) -> str | None:
    """Returns the caller's effective permission on bank_id, or None.

    The bank creator always resolves to "manage" without needing a
    question_bank_share row.
    """
    owner_id = await db.fetchval(
        "SELECT created_by_user_id FROM question_bank WHERE bank_id = $1",
        bank_id,
    )
    if owner_id is None:
        return None
    if int(owner_id) == int(user_id):
        return "manage"
    return await db.fetchval(
        "SELECT permission FROM question_bank_share WHERE bank_id = $1 AND user_id = $2",
        bank_id,
        user_id,
    )


async def can_view_bank(db, bank_id: int, user_id: int, course_id: int | None = None) -> bool:
    """True if user_id can view bank_id, either via course access or a share.

    Covers both existing readers (course owner/co-instructor, unrelated to
    sharing) and instructors who only have a question_bank_share row on this
    specific bank.
    """
    if course_id is None:
        course_id = await db.fetchval(
            "SELECT course_id FROM question_bank WHERE bank_id = $1",
            bank_id,
        )
        if course_id is None:
            return False

    if await user_can_access_course(db, course_id, user_id):
        return True

    return await get_bank_permission(db, bank_id, user_id) is not None


async def can_edit_bank(db, bank_id: int, user_id: int, course_id: int) -> bool:
    """True if user_id can edit bank_id's questions directly.

    Course access (owner/co-instructor) covers the existing case; a
    question_bank_share row at edit/manage permission covers a recipient
    who isn't otherwise a member of the bank's course (UR2.27).
    """
    if await user_can_access_course(db, course_id, user_id):
        return True
    permission = await get_bank_permission(db, bank_id, user_id)
    return permission in ("edit", "manage")


async def can_copy_bank(db, bank_id: int, user_id: int, course_id: int) -> bool:
    """True if user_id can duplicate bank_id into another course (FR3.8).

    Mirrors duplicate_question_bank's source-bank check: course ownership
    (not just course access) covers the existing case; a copy/edit/manage
    share covers a recipient who doesn't own the bank's course.
    """
    if await is_course_owner(db, course_id, user_id):
        return True
    permission = await get_bank_permission(db, bank_id, user_id)
    return permission in ("copy", "edit", "manage")


async def can_manage_bank_shares(db, bank_id: int, user_id: int) -> bool:
    """True if user_id may administer bank_id's share list (add/remove/change).

    Narrower than course access: only the bank owner or an explicit
    "manage"-level share holder may do this, per require_bank_permission.
    """
    permission = await get_bank_permission(db, bank_id, user_id)
    return permission == "manage"


async def get_bank_access_summary(
    db, bank_id: int, user_id: int, course_id: int
) -> dict[str, bool]:
    """Returns the caller's {can_view, can_edit, can_copy, can_manage_shares}
    rights on bank_id.

    Fetches course access, course ownership, and the bank's own permission
    level once each and derives all four flags from them, instead of
    calling can_view_bank/can_edit_bank/can_copy_bank/can_manage_bank_shares
    separately -- each of which re-queries the same underlying rows.
    """
    has_course_access = await user_can_access_course(db, course_id, user_id)
    is_owner = has_course_access and await is_course_owner(db, course_id, user_id)
    permission = await get_bank_permission(db, bank_id, user_id)

    return {
        "can_view": has_course_access or permission is not None,
        "can_edit": has_course_access or permission in ("edit", "manage"),
        "can_copy": is_owner or permission in ("copy", "edit", "manage"),
        "can_manage_shares": permission == "manage",
    }


async def require_bank_permission(db, bank_id: int, user_id: int, min_permission: str) -> dict:
    """Raises 404 unless user_id has at least min_permission on bank_id.

    Returns the question_bank row on success so callers avoid a second
    round trip.
    """
    bank = await db.fetchrow(
        "SELECT * FROM question_bank WHERE bank_id = $1",
        bank_id,
    )
    if not bank:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")

    permission = await get_bank_permission(db, bank_id, user_id)
    if permission is None or PERMISSION_RANK[permission] < PERMISSION_RANK[min_permission]:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question bank not found")

    return dict(bank)

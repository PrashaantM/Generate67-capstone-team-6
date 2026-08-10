"""
UR2.20: Shared helpers for course-collaboration access control.

A course is accessible to its creator (course.created_by_user_id) and to any
instructor added as a course_member (see
infrastructure/database/init/18_course_member_and_anonymous_id.sql). Most
course/offering/exam/etc. resources should be readable and manageable by
anyone with course access, not only the creator.

Ownership-gated actions stay restricted to the creator: renaming/archiving a
course, creating a new offering, and managing the collaborator list itself.
Use `require_course_owner`/`is_course_owner` for those.
"""

from fastapi import HTTPException, status

from app.services.audit_log import write_audit_log

#: Must stay in step with the permission branches in user_can_access_offering
#: (see migrations/0029_manual_grading.sql). "grading" is the one write in the
#: set: the others gate reads, and it is kept separate from "results" so that
#: showing a TA the results does not by itself let them change scores.
TA_PERMISSIONS = frozenset({"exams", "roster", "results", "analytics", "grading"})

#: Drop-in WHERE-clause fragment for queries that already join a `course c`
#: (or otherwise have a course_id in scope) and want to allow both the
#: course owner and any course_member instructor through. `{param}` is the
#: caller's positional parameter placeholder holding the current user's id,
#: e.g. COURSE_ACCESS_PREDICATE.format(param="$2") -> "user_can_access_course(c.course_id, $2)".
COURSE_ACCESS_PREDICATE = "user_can_access_course(c.course_id, {param})"


async def user_can_access_course(db, course_id: int, user_id: int) -> bool:
    """True when user_id owns course_id or is a course_member on it."""
    return bool(
        await db.fetchval(
            "SELECT user_can_access_course($1, $2)",
            course_id,
            user_id,
        )
    )


async def require_course_access(db, course_id: int, user_id: int) -> None:
    """Raises 404 (not 403) so non-members cannot tell the course exists."""
    if not await user_can_access_course(db, course_id, user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )


async def user_can_manage_course(db, course_id: int, user_id: int) -> bool:
    """True for a course owner or co-instructor, never a teaching assistant."""
    return bool(
        await db.fetchval(
            "SELECT user_can_manage_course($1, $2)",
            course_id,
            user_id,
        )
    )


async def require_course_manage(db, course_id: int, user_id: int) -> None:
    """Raises 404 unless the user owns or co-instructs the course."""
    if not await user_can_manage_course(db, course_id, user_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")


async def user_can_access_offering(
    db,
    offering_id: int,
    user_id: int,
    permission: str | None = None,
) -> bool:
    """Return whether a manager or assigned TA can read an offering workflow."""
    if permission is not None and permission not in TA_PERMISSIONS:
        raise ValueError(f"Unsupported TA permission: {permission}")
    return bool(
        await db.fetchval(
            "SELECT user_can_access_offering($1, $2, $3)",
            offering_id,
            user_id,
            permission,
        )
    )


async def require_offering_access(
    db,
    offering_id: int,
    user_id: int,
    permission: str | None = None,
) -> None:
    """Raise 404 for unassigned offerings or denied workflow permissions."""
    if not await user_can_access_offering(db, offering_id, user_id, permission):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )


async def require_exam_access(
    db,
    exam_id: int,
    user_id: int,
    permission: str,
) -> None:
    """Resolve an exam to its offering and enforce a TA workflow permission."""
    offering_id = await db.fetchval(
        "SELECT offering_id FROM exam WHERE exam_id = $1",
        exam_id,
    )
    if offering_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam not found")
    try:
        await require_offering_access(db, int(offering_id), user_id, permission)
    except HTTPException as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam not found") from exc


async def record_ta_access(
    db,
    current_user: dict,
    *,
    action: str,
    target_type: str,
    target_id: int | None = None,
) -> None:
    """Audit successful TA reads without adding noise for instructor reads."""
    if current_user.get("role") != "ta":
        return
    await write_audit_log(
        db,
        action=action,
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type=target_type,
        target_id=target_id,
    )


async def is_course_owner(db, course_id: int, user_id: int) -> bool:
    owner_id = await db.fetchval(
        "SELECT created_by_user_id FROM course WHERE course_id = $1",
        course_id,
    )
    return owner_id is not None and int(owner_id) == int(user_id)


async def require_course_owner(db, course_id: int, user_id: int) -> None:
    """Raises 404 unless user_id is the course creator.

    Used for actions reserved for the owner even though co-instructors can
    otherwise access the course: archiving/renaming the course, creating
    offerings, and managing the collaborator list.
    """
    if not await is_course_owner(db, course_id, user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )


def ensure_course_owner(course, user_id: int) -> None:
    """Owner-only gate for a course row that was already loaded.

    Prefer this after get_owned_course_or_404 so we avoid a second DB round
    trip. Raises 404 (not 403) for the same reason as require_course_owner.
    """
    if int(course["created_by_user_id"]) != int(user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )

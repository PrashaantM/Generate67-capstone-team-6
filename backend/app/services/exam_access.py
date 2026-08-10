"""
Shared "does this instructor own (has course access to) this exam" check.

Previously duplicated with minor drift across exams.py, exam_questions.py,
and variant_assignments.py -- each with a slightly different column set,
and variant_assignments.py alone with an extra require_mutable archived
check. Unified here with the union of every caller's needed columns, plus
the require_mutable/lock options gated behind their opt-in kwargs so
callers that don't need them are unaffected.
"""

from fastapi import HTTPException, status

EXAM_OWNER_SELECT = """
    SELECT
        e.exam_id,
        e.offering_id,
        e.created_by_user_id,
        e.exam_title,
        e.exam_date,
        e.instructions,
        e.standard_rules,
        e.integrity_statement,
        e.total_marks,
        e.status,
        e.previous_status,
        e.created_at,
        c.course_id,
        co.status AS offering_status,
        c.status AS course_status
    FROM exam e
    JOIN course_offering co ON co.offering_id = e.offering_id
    JOIN course c ON c.course_id = co.course_id
    WHERE e.exam_id = $1
      AND user_can_access_course(c.course_id, $2)
"""

_EXAM_OWNER_SELECT_FOR_UPDATE = EXAM_OWNER_SELECT + " FOR UPDATE OF e"


async def require_owned_exam(
    db,
    exam_id: int,
    current_user: dict,
    *,
    require_mutable: bool = False,
    lock: bool = False,
) -> dict:
    """
    Fetch an exam, requiring the current instructor can access its course
    (UR2.20: owner or course_member) rather than requiring they created the
    exam itself -- exams are shared collaboration territory like the rest
    of the course. Feature 11 should not reveal whether another
    instructor's exam exists, so missing exams and inaccessible exams both
    end up as 404 responses.

    require_mutable=True additionally 409s if the exam, its offering, or
    its course is archived (variant_assignments.py's mutation endpoints).

    lock=True additionally locks the exam row (FOR UPDATE OF e, not the
    joined course/offering rows) until the caller's transaction ends --
    only call with lock=True from inside `async with db.transaction():`.
    Without the lock, a status/metadata update is validated against a
    snapshot that a concurrent request can invalidate before the write
    lands -- e.g. two requests both read "ready", one archives it, then
    the other's now-stale "ready -> archived" write overwrites that
    archive. See exam_history_lock.lock_exam_history for the same pattern
    applied to variant history mutations.
    """
    query = _EXAM_OWNER_SELECT_FOR_UPDATE if lock else EXAM_OWNER_SELECT
    row = await db.fetchrow(query, exam_id, int(current_user["sub"]))
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam not found",
        )

    exam = dict(row)

    if require_mutable:
        if exam["course_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Variant assignments cannot be modified under an archived course",
            )
        if exam["offering_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Variant assignments cannot be modified under an archived course offering",
            )
        if exam["status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived exam variant assignments are read-only",
            )

    return exam

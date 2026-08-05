"""
Course management endpoints.

This router handles:
- creating a course
- listing courses owned by the current instructor
- viewing one course
- updating a course
- archiving a course instead of deleting it
- managing course offerings
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.courses import (
    CourseCreate,
    CourseMemberAdd,
    CourseMemberHistoryEntry,
    CourseMemberResponse,
    CourseOfferingCreate,
    CourseOfferingResponse,
    CourseOfferingUpdate,
    CourseResponse,
    CourseUpdate,
    NextCourseOfferingSectionResponse,
    TermTemplateResponse,
)
from app.services.audit_log import write_audit_log
from app.services.course_access import ensure_course_owner
from app.services.term_dates import CANONICAL_TERMS, compute_term_dates

router = APIRouter(prefix="/courses", tags=["courses"])


def get_current_user_id(current_user: dict) -> int:
    """
    Converts the JWT subject claim into an integer user id.
    Keeping this helper here avoids repeating int(current_user["sub"]) in every route.
    """
    return int(current_user["sub"])


async def get_owned_course_or_404(course_id: int, user_id: int, db):
    """
    Finds a course only if the current instructor can access it — either
    because they created it, or because the owner added them as a
    course_member (UR2.20 course collaboration).

    Despite the name (kept to avoid touching every call site), this is an
    *access* check, not an ownership check. Routes that must stay
    owner-only (renaming/archiving the course, creating offerings, managing
    collaborators) additionally call `ensure_course_owner` on the row this
    returns.

    Returning 404 instead of 403 avoids revealing whether another instructor's
    course exists.
    """
    course = await db.fetchrow(
        """
        SELECT
            course_id,
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        FROM course
        WHERE course_id = $1
          AND user_can_access_course(course_id, $2)
        """,
        course_id,
        user_id,
    )

    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )

    return course


async def ensure_course_code_is_unique(
    user_id: int,
    course_code: str,
    db,
    course_id: int | None = None,
) -> None:
    """
    Prevents instructors from creating or updating duplicate active course codes.
    """
    if course_id is None:
        existing_course = await db.fetchrow(
            """
            SELECT course_id
            FROM course
            WHERE created_by_user_id = $1
              AND LOWER(TRIM(course_code)) = LOWER(TRIM($2))
              AND status != 'archived'
            """,
            user_id,
            course_code,
        )
    else:
        existing_course = await db.fetchrow(
            """
            SELECT course_id
            FROM course
            WHERE created_by_user_id = $1
              AND LOWER(TRIM(course_code)) = LOWER(TRIM($2))
              AND course_id != $3
              AND status != 'archived'
            """,
            user_id,
            course_code,
            course_id,
        )

    if existing_course is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A course with this course code already exists",
        )


def ensure_course_is_active(course) -> None:
    """
    Blocks management actions on archived courses.

    Archived courses stay viewable for history, but instructors should not keep
    editing records that are meant to preserve past course data.
    """
    if course["status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived courses cannot be modified",
        )


def ensure_course_is_archived(course) -> None:
    """
    Allows unarchive only when a course is currently archived.
    """
    if course["status"] == "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Active courses cannot be unarchived",
        )


@router.post("", response_model=CourseResponse, status_code=status.HTTP_201_CREATED)
async def create_course(
    payload: CourseCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Creates a new active course for the logged-in instructor.
    """
    user_id = get_current_user_id(current_user)

    await ensure_course_code_is_unique(user_id, payload.course_code, db)

    row = await db.fetchrow(
        """
        INSERT INTO course (
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        )
        VALUES ($1, $2, $3, $4, 'active')
        RETURNING
            course_id,
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        """,
        user_id,
        payload.course_name,
        payload.course_code,
        payload.course_description,
    )

    await write_audit_log(
        db,
        action="course.create",
        success=True,
        actor_user_id=user_id,
        target_type="course",
        target_id=row["course_id"],
        target_label=row["course_code"],
    )

    return dict(row)


@router.get("", response_model=list[CourseResponse])
async def list_courses(
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Lists all courses the logged-in instructor can access — either as the
    owner, or as a co-instructor added via UR2.20 course collaboration.

    Archived courses are included because historical course data should stay
    visible for future comparison and record keeping.
    """
    user_id = get_current_user_id(current_user)

    rows = await db.fetch(
        """
        SELECT
            course_id,
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        FROM course
        WHERE user_can_access_course(course_id, $1)
        ORDER BY course_code ASC, course_name ASC
        """,
        user_id,
    )

    return [dict(row) for row in rows]


@router.get("/term-templates", response_model=list[TermTemplateResponse])
async def list_term_templates(
    year: int,
    current_user: dict = Depends(require_instructor),
):
    """
    Returns the platform's 5 canonical course offering terms with their
    auto-computed Start/End dates for the given `year`, so the New Offering
    UI can auto-fill dates instead of requiring instructors to type them.
    See app.services.term_dates for `year`'s per-term-family semantics (it
    means a different thing for Winter vs. Summer terms). Declared ahead of
    GET /{course_id} since it's a literal path.
    """
    try:
        templates = []
        for term in CANONICAL_TERMS:
            start_date, end_date = compute_term_dates(term, year)
            templates.append(
                TermTemplateResponse(
                    term=term,
                    start_date=start_date,
                    end_date=end_date,
                )
            )
        return templates
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )


@router.get("/{course_id}", response_model=CourseResponse)
async def get_course(
    course_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Returns one course if it belongs to the logged-in instructor.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)

    return dict(course)


@router.patch("/{course_id}", response_model=CourseResponse)
async def update_course(
    course_id: int,
    payload: CourseUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Updates course details for the logged-in instructor.

    The route rejects empty update requests so accidental no-op requests do not
    look like successful changes.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_owner(course, user_id)
    ensure_course_is_active(course)

    updates = payload.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields to update",
        )

    if "course_code" in updates:
        await ensure_course_code_is_unique(
            user_id,
            updates["course_code"],
            db,
            course_id,
        )

    set_parts = [
        f"{field} = ${index + 3}"
        for index, field in enumerate(updates.keys())
    ]

    row = await db.fetchrow(
        f"""
        UPDATE course
        SET {", ".join(set_parts)}
        WHERE course_id = $1
          AND created_by_user_id = $2
        RETURNING
            course_id,
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        """,
        course_id,
        user_id,
        *updates.values(),
    )

    await write_audit_log(
        db,
        action="course.update",
        success=True,
        actor_user_id=user_id,
        target_type="course",
        target_id=row["course_id"],
        target_label=row["course_code"],
    )

    return dict(row)


@router.patch("/{course_id}/archive", response_model=CourseResponse)
async def archive_course(
    course_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Archives a course instead of deleting it.

    This preserves historical links for offerings, exams, rosters, question banks,
    results, and future analytics.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_owner(course, user_id)
    ensure_course_is_active(course)

    row = await db.fetchrow(
        """
        UPDATE course
        SET status = 'archived'
        WHERE course_id = $1
          AND created_by_user_id = $2
        RETURNING
            course_id,
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        """,
        course_id,
        user_id,
    )

    # Only offerings that were active get flagged as cascade-archived, so
    # unarchiving the course later restores exactly these and leaves any
    # offering that was already archived on its own untouched.
    await db.execute(
        """
        UPDATE course_offering
        SET status = 'archived',
            archived_by_course_archive = TRUE
        WHERE course_id = $1
          AND status = 'active'
        """,
        course_id,
    )

    await write_audit_log(
        db,
        action="course.archive",
        success=True,
        actor_user_id=user_id,
        target_type="course",
        target_id=row["course_id"],
        target_label=row["course_code"],
    )

    return dict(row)


@router.patch("/{course_id}/unarchive", response_model=CourseResponse)
async def unarchive_course(
    course_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_owner(course, user_id)
    ensure_course_is_archived(course)

    row = await db.fetchrow(
        """
        UPDATE course
        SET status = 'active'
        WHERE course_id = $1
          AND created_by_user_id = $2
        RETURNING
            course_id,
            created_by_user_id,
            course_name,
            course_code,
            course_description,
            status
        """,
        course_id,
        user_id,
    )

    # Only restore offerings that this course's own archive action cascaded
    # onto -- an offering archived independently beforehand stays archived.
    await db.execute(
        """
        UPDATE course_offering
        SET status = 'active',
            archived_by_course_archive = FALSE
        WHERE course_id = $1
          AND archived_by_course_archive = TRUE
        """,
        course_id,
    )

    await write_audit_log(
        db,
        action="course.unarchive",
        success=True,
        actor_user_id=user_id,
        target_type="course",
        target_id=row["course_id"],
        target_label=row["course_code"],
    )

    return dict(row)


async def get_owned_offering_or_404(offering_id: int, user_id: int, db):
    """
    Finds a course offering only if the current instructor can access its
    parent course (owner or UR2.20 co-instructor).
    """
    offering = await db.fetchrow(
        """
        SELECT
            co.offering_id,
            co.course_id,
            co.start_date,
            co.end_date,
            co.section,
            co.term,
            co.year,
            co.status
        FROM course_offering co
        JOIN course c ON c.course_id = co.course_id
        WHERE co.offering_id = $1
          AND user_can_access_course(c.course_id, $2)
        """,
        offering_id,
        user_id,
    )

    if offering is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )

    return offering


async def get_next_course_offering_section(
    course_id: int,
    term: str,
    year: int,
    db,
) -> str:
    """
    Returns the next sequential three-digit section for a course, term, and year.

    Archived offerings are included so historical section identifiers are never
    reused. Non-numeric legacy section values are ignored when calculating the
    next automatically generated numeric section.
    """
    next_section_number = await db.fetchval(
        """
        SELECT COALESCE(
            MAX(
                CASE
                    WHEN TRIM(section) ~ '^[0-9]+$'
                    THEN TRIM(section)::INTEGER
                    ELSE NULL
                END
            ),
            0
        ) + 1
        FROM course_offering
        WHERE course_id = $1
          AND LOWER(TRIM(term)) = LOWER(TRIM($2))
          AND year = $3
        """,
        course_id,
        term,
        year,
    )

    return f"{next_section_number:03d}"


async def lock_course_offering_section_sequence(
    course_id: int,
    term: str,
    year: int,
    db,
) -> None:
    """
    Serializes automatic section assignment for the same course, term, and year.

    Without this transaction-scoped advisory lock, two concurrent requests could
    both calculate the same next section before either offering is inserted.
    """
    lock_key = f"course-offering-section:{course_id}:{term.strip().lower()}:{year}"

    await db.execute(
        "SELECT pg_advisory_xact_lock(hashtext($1))",
        lock_key,
    )


async def ensure_course_offering_is_unique(
    course_id: int,
    section: str,
    term: str,
    year: int,
    db,
    offering_id: int | None = None,
) -> None:
    """
    Prevents instructors from creating or updating duplicate course offerings.

    Archived offerings are included because a historical section identifier should
    remain reserved and should not be reused for another offering in the same
    course, term, and year.
    """
    if offering_id is None:
        existing_offering = await db.fetchrow(
            """
            SELECT offering_id
            FROM course_offering
            WHERE course_id = $1
              AND LOWER(TRIM(section)) = LOWER(TRIM($2))
              AND LOWER(TRIM(term)) = LOWER(TRIM($3))
              AND year = $4
            """,
            course_id,
            section,
            term,
            year,
        )
    else:
        existing_offering = await db.fetchrow(
            """
            SELECT offering_id
            FROM course_offering
            WHERE course_id = $1
              AND LOWER(TRIM(section)) = LOWER(TRIM($2))
              AND LOWER(TRIM(term)) = LOWER(TRIM($3))
              AND year = $4
              AND offering_id != $5
            """,
            course_id,
            section,
            term,
            year,
            offering_id,
        )

    if existing_offering is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A course offering with these details already exists",
        )


def ensure_offering_is_active(offering) -> None:
    """
    Blocks management actions on archived offerings.
    """
    if offering["status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived course offerings cannot be modified",
        )


def ensure_offering_is_archived(offering) -> None:
    if offering["status"] == "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Active course offerings cannot be unarchived",
        )


def validate_offering_update_dates(existing_offering, updates: dict) -> None:
    """
    Validates date order for partial updates.
    """
    start_date = updates.get("start_date", existing_offering["start_date"])
    end_date = updates.get("end_date", existing_offering["end_date"])

    if (
        start_date is not None
        and end_date is not None
        and end_date < start_date
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="end_date must not be before start_date",
        )


@router.get(
    "/{course_id}/offerings/next-section",
    response_model=NextCourseOfferingSectionResponse,
)
async def get_next_offering_section(
    course_id: int,
    term: str = Query(..., min_length=1, max_length=50),
    year: int = Query(..., ge=2000, le=2100),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Returns the next section that would be assigned for the selected course,
    term, and year.

    This endpoint is intended for the offering form so the automatically
    generated section can be displayed before the offering is submitted.
    The creation endpoint calculates the value again inside a transaction and
    remains the source of truth.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_owner(course, user_id)
    ensure_course_is_active(course)

    normalized_term = term.strip()
    if not normalized_term:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="term must not be blank",
        )

    section = await get_next_course_offering_section(
        course_id,
        normalized_term,
        year,
        db,
    )

    return {
        "course_id": course_id,
        "term": normalized_term,
        "year": year,
        "section": section,
    }


@router.post(
    "/{course_id}/offerings",
    response_model=CourseOfferingResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_course_offering(
    course_id: int,
    payload: CourseOfferingCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Creates an active course offering.

    When no section is supplied, the backend assigns the next sequential section
    for the same course, term, and year. The assignment and insert happen inside
    one transaction with an advisory lock to prevent concurrent requests from
    receiving the same section.
    """
    user_id = get_current_user_id(current_user)

    if payload.course_id != course_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="course_id in path and body must match",
        )

    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_owner(course, user_id)
    ensure_course_is_active(course)

    async with db.transaction():
        await lock_course_offering_section_sequence(
            course_id,
            payload.term,
            payload.year,
            db,
        )

        section = payload.section

        if section is None:
            section = await get_next_course_offering_section(
                course_id,
                payload.term,
                payload.year,
                db,
            )

        await ensure_course_offering_is_unique(
            course_id,
            section,
            payload.term,
            payload.year,
            db,
        )

        row = await db.fetchrow(
            """
            INSERT INTO course_offering (
                course_id,
                start_date,
                end_date,
                section,
                term,
                year,
                status
            )
            VALUES ($1, $2, $3, $4, $5, $6, 'active')
            RETURNING
                offering_id,
                course_id,
                start_date,
                end_date,
                section,
                term,
                year,
                status
            """,
            course_id,
            payload.start_date,
            payload.end_date,
            section,
            payload.term,
            payload.year,
        )

        await write_audit_log(
            db,
            action="course_offering.create",
            success=True,
            actor_user_id=user_id,
            target_type="course_offering",
            target_id=row["offering_id"],
            target_label=(
                f"{row['term']} {row['year']} {row['section']}"
            ),
        )

    return dict(row)


@router.get(
    "/{course_id}/offerings",
    response_model=list[CourseOfferingResponse],
)
async def list_course_offerings(
    course_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = get_current_user_id(current_user)
    await get_owned_course_or_404(course_id, user_id, db)

    rows = await db.fetch(
        """
        SELECT
            offering_id,
            course_id,
            start_date,
            end_date,
            section,
            term,
            year,
            status
        FROM course_offering
        WHERE course_id = $1
        ORDER BY
            year DESC,
            start_date DESC NULLS LAST,
            term ASC,
            CASE
                WHEN TRIM(section) ~ '^[0-9]+$'
                THEN TRIM(section)::INTEGER
                ELSE NULL
            END ASC NULLS LAST,
            section ASC
        """,
        course_id,
    )

    return [dict(row) for row in rows]


@router.get(
    "/{course_id}/offerings/{offering_id}",
    response_model=CourseOfferingResponse,
)
async def get_course_offering(
    course_id: int,
    offering_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = get_current_user_id(current_user)
    offering = await get_owned_offering_or_404(offering_id, user_id, db)

    if offering["course_id"] != course_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )

    return dict(offering)


@router.patch(
    "/{course_id}/offerings/{offering_id}",
    response_model=CourseOfferingResponse,
)
async def update_course_offering(
    course_id: int,
    offering_id: int,
    payload: CourseOfferingUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = get_current_user_id(current_user)
    offering = await get_owned_offering_or_404(offering_id, user_id, db)

    if offering["course_id"] != course_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )

    ensure_offering_is_active(offering)

    updates = payload.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields to update",
        )

    validate_offering_update_dates(offering, updates)

    duplicate_section = updates.get("section", offering["section"])
    duplicate_term = updates.get("term", offering["term"])
    duplicate_year = updates.get("year", offering["year"])

    await ensure_course_offering_is_unique(
        course_id,
        duplicate_section,
        duplicate_term,
        duplicate_year,
        db,
        offering_id,
    )

    set_parts = [
        f"{field} = ${index + 2}"
        for index, field in enumerate(updates.keys())
    ]

    row = await db.fetchrow(
        f"""
        UPDATE course_offering
        SET {", ".join(set_parts)}
        WHERE offering_id = $1
        RETURNING
            offering_id,
            course_id,
            start_date,
            end_date,
            section,
            term,
            year,
            status
        """,
        offering_id,
        *updates.values(),
    )

    await write_audit_log(
        db,
        action="course_offering.update",
        success=True,
        actor_user_id=user_id,
        target_type="course_offering",
        target_id=row["offering_id"],
        target_label=f"{row['term']} {row['year']} {row['section']}",
    )

    return dict(row)


@router.patch(
    "/{course_id}/offerings/{offering_id}/archive",
    response_model=CourseOfferingResponse,
)
async def archive_course_offering(
    course_id: int,
    offering_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = get_current_user_id(current_user)
    offering = await get_owned_offering_or_404(offering_id, user_id, db)

    if offering["course_id"] != course_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )

    ensure_offering_is_active(offering)

    row = await db.fetchrow(
        """
        UPDATE course_offering
        SET status = 'archived',
            archived_by_course_archive = FALSE
        WHERE offering_id = $1
        RETURNING
            offering_id,
            course_id,
            start_date,
            end_date,
            section,
            term,
            year,
            status
        """,
        offering_id,
    )

    await write_audit_log(
        db,
        action="course_offering.archive",
        success=True,
        actor_user_id=user_id,
        target_type="course_offering",
        target_id=row["offering_id"],
        target_label=f"{row['term']} {row['year']} {row['section']}",
    )

    return dict(row)


@router.patch(
    "/{course_id}/offerings/{offering_id}/unarchive",
    response_model=CourseOfferingResponse,
)
async def unarchive_course_offering(
    course_id: int,
    offering_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = get_current_user_id(current_user)
    offering = await get_owned_offering_or_404(offering_id, user_id, db)

    if offering["course_id"] != course_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )

    ensure_offering_is_archived(offering)

    row = await db.fetchrow(
        """
        UPDATE course_offering
        SET status = 'active',
            archived_by_course_archive = FALSE
        WHERE offering_id = $1
        RETURNING
            offering_id,
            course_id,
            start_date,
            end_date,
            section,
            term,
            year,
            status
        """,
        offering_id,
    )

    await write_audit_log(
        db,
        action="course_offering.unarchive",
        success=True,
        actor_user_id=user_id,
        target_type="course_offering",
        target_id=row["offering_id"],
        target_label=f"{row['term']} {row['year']} {row['section']}",
    )

    return dict(row)


# --- UR2.20: Course collaborator management (owner only) -------------------


@router.get(
    "/{course_id}/members",
    response_model=list[CourseMemberResponse],
)
async def list_course_members(
    course_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Lists the course owner plus every co-instructor added to the course.

    Any instructor with course access (owner or member) can view this list;
    only the owner can add or remove collaborators.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)

    owner = await db.fetchrow(
        """
        SELECT user_id, email, first_name, last_name
        FROM "user"
        WHERE user_id = $1
        """,
        course["created_by_user_id"],
    )

    member_rows = await db.fetch(
        """
        SELECT u.user_id, u.email, u.first_name, u.last_name
        FROM course_member cm
        JOIN "user" u ON u.user_id = cm.user_id
        WHERE cm.course_id = $1
        ORDER BY u.last_name, u.first_name
        """,
        course_id,
    )

    members = [{**dict(owner), "role": "owner"}]
    members.extend(
        {**dict(row), "role": "co_instructor"}
        for row in member_rows
    )
    return members


@router.get(
    "/{course_id}/members/history",
    response_model=list[CourseMemberHistoryEntry],
)
async def list_course_member_history(
    course_id: int,
    limit: int = 25,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    UR2.20 — recent collaborator add/remove events for this course.

    Readable by any instructor with course access (owner or co-instructor).
    Backed by existing audit_log rows written on member add/remove.
    """
    user_id = get_current_user_id(current_user)
    await get_owned_course_or_404(course_id, user_id, db)

    bounded_limit = max(1, min(limit, 100))
    rows = await db.fetch(
        """
        SELECT
            a.audit_id,
            a.action,
            COALESCE(a.actor_email, u.email) AS actor_email,
            a.details,
            a.success,
            a.created_at
        FROM audit_log a
        LEFT JOIN "user" u ON u.user_id = a.actor_user_id
        WHERE a.target_type = 'course'
          AND a.target_id = $1
          AND a.action IN (
              'course.member.add',
              'course.member.remove'
          )
        ORDER BY a.created_at DESC, a.audit_id DESC
        LIMIT $2
        """,
        course_id,
        bounded_limit,
    )
    return [
        CourseMemberHistoryEntry(**dict(row))
        for row in rows
    ]


@router.post(
    "/{course_id}/members",
    response_model=CourseMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_course_member(
    course_id: int,
    payload: CourseMemberAdd,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Adds an active instructor as a co-instructor on this course. Owner only.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_owner(course, user_id)

    invitee = await db.fetchrow(
        """
        SELECT user_id, email, first_name, last_name, role, is_active
        FROM "user"
        WHERE LOWER(email) = LOWER($1)
        """,
        str(payload.email),
    )

    if (
        invitee is None
        or invitee["role"] != "instructor"
        or not invitee["is_active"]
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active instructor was found with this email",
        )

    if invitee["user_id"] == user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You already own this course",
        )

    existing_member = await db.fetchrow(
        """
        SELECT 1
        FROM course_member
        WHERE course_id = $1
          AND user_id = $2
        """,
        course_id,
        invitee["user_id"],
    )
    if existing_member is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "This instructor is already a collaborator on this course"
            ),
        )

    await db.execute(
        """
        INSERT INTO course_member (course_id, user_id, role)
        VALUES ($1, $2, 'co_instructor')
        """,
        course_id,
        invitee["user_id"],
    )

    actor = await db.fetchrow(
        """
        SELECT email
        FROM "user"
        WHERE user_id = $1
        """,
        user_id,
    )
    await write_audit_log(
        db,
        action="course.member.add",
        success=True,
        actor_user_id=user_id,
        actor_email=actor["email"] if actor else None,
        target_type="course",
        target_id=course_id,
        target_label=course["course_code"],
        details=f"added {invitee['email']}",
    )

    return {
        "user_id": invitee["user_id"],
        "email": invitee["email"],
        "first_name": invitee["first_name"],
        "last_name": invitee["last_name"],
        "role": "co_instructor",
    }


@router.delete(
    "/{course_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_course_member(
    course_id: int,
    user_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Removes a co-instructor from this course. Owner only; the owner
    themselves cannot be removed this way (they would need to archive or
    transfer the course instead, which is out of scope here).
    """
    owner_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(
        course_id,
        owner_id,
        db,
    )
    ensure_course_owner(course, owner_id)

    if user_id == course["created_by_user_id"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The course owner cannot be removed as a collaborator",
        )

    removed_user = await db.fetchrow(
        """
        SELECT email
        FROM "user"
        WHERE user_id = $1
        """,
        user_id,
    )

    deleted = await db.fetchrow(
        """
        DELETE FROM course_member
        WHERE course_id = $1
          AND user_id = $2
        RETURNING course_member_id
        """,
        course_id,
        user_id,
    )

    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Collaborator not found on this course",
        )

    actor = await db.fetchrow(
        """
        SELECT email
        FROM "user"
        WHERE user_id = $1
        """,
        owner_id,
    )
    removed_label = (
        removed_user["email"]
        if removed_user
        else f"user_id={user_id}"
    )

    await write_audit_log(
        db,
        action="course.member.remove",
        success=True,
        actor_user_id=owner_id,
        actor_email=actor["email"] if actor else None,
        target_type="course",
        target_id=course_id,
        target_label=course["course_code"],
        details=f"removed {removed_label}",
    )

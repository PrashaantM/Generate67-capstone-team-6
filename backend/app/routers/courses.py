"""
Course management endpoints.

This router handles:
- creating a course
- listing courses owned by the current instructor
- viewing one course
- updating a course
- archiving a course instead of deleting it
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import get_current_user
from app.database import get_db
from app.schemas.courses import (
    CourseCreate,
    CourseOfferingCreate,
    CourseOfferingResponse,
    CourseOfferingUpdate,
    CourseResponse,
    CourseUpdate,
)

router = APIRouter(prefix="/courses", tags=["courses"])


def get_current_user_id(current_user: dict) -> int:
    """
    Converts the JWT subject claim into an integer user id.
    Keeping this helper here avoids repeating int(current_user["sub"]) in every route.
    """
    return int(current_user["sub"])


async def get_owned_course_or_404(course_id: int, user_id: int, db):
    """
    Finds a course only if it belongs to the current instructor.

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
          AND created_by_user_id = $2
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


async def get_owned_offering_or_404(offering_id: int, user_id: int, db):
    """
    Finds a course offering only if its parent course belongs to the current instructor.

    This protects offerings using the same ownership rule as courses.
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
          AND c.created_by_user_id = $2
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


def ensure_offering_is_active(offering) -> None:
    """
    Blocks management actions on archived offerings.

    Archived offerings stay viewable for history, but should not be edited once
    they represent a past or closed course run.
    """
    if offering["status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived course offerings cannot be modified",
        )


def ensure_offering_is_archived(offering) -> None:
    """
    Allows unarchive only when a course offering is currently archived.
    """
    if offering["status"] == "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Active course offerings cannot be unarchived",
        )


def validate_offering_update_dates(existing_offering, updates: dict) -> None:
    """
    Validates date order for partial updates.

    The schema validates dates when both are sent together. This helper also
    handles cases where only one date is updated and the other date already
    exists in the database.
    """
    start_date = updates.get("start_date", existing_offering["start_date"])
    end_date = updates.get("end_date", existing_offering["end_date"])

    if start_date is not None and end_date is not None and end_date < start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="end_date must not be before start_date",
        )


@router.post("", response_model=CourseResponse, status_code=status.HTTP_201_CREATED)
async def create_course(
    payload: CourseCreate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Creates a new active course for the logged-in instructor.
    """
    user_id = get_current_user_id(current_user)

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

    return dict(row)


@router.get("", response_model=list[CourseResponse])
async def list_courses(
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Lists all courses owned by the logged-in instructor.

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
        WHERE created_by_user_id = $1
        ORDER BY course_code ASC, course_name ASC
        """,
        user_id,
    )

    return [dict(row) for row in rows]


@router.get("/{course_id}", response_model=CourseResponse)
async def get_course(
    course_id: int,
    current_user: dict = Depends(get_current_user),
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
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Updates course details for the logged-in instructor.

    The route rejects empty update requests so accidental no-op requests do not
    look like successful changes.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_is_active(course)

    updates = payload.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields to update",
        )

    set_parts = [f"{field} = ${index + 3}" for index, field in enumerate(updates.keys())]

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

    return dict(row)


@router.patch("/{course_id}/archive", response_model=CourseResponse)
async def archive_course(
    course_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Archives a course instead of deleting it.

    This preserves historical links for offerings, exams, rosters, question banks,
    results, and future analytics.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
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

    return dict(row)


@router.patch("/{course_id}/unarchive", response_model=CourseResponse)
async def unarchive_course(
    course_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Restores an archived course so it can be managed again.
    """
    user_id = get_current_user_id(current_user)
    course = await get_owned_course_or_404(course_id, user_id, db)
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

    return dict(row)


@router.post(
    "/{course_id}/offerings",
    response_model=CourseOfferingResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_course_offering(
    course_id: int,
    payload: CourseOfferingCreate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Creates a course offering for a course owned by the logged-in instructor.
    """
    user_id = get_current_user_id(current_user)

    if payload.course_id != course_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="course_id in path and body must match",
        )

    course = await get_owned_course_or_404(course_id, user_id, db)
    ensure_course_is_active(course)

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
        payload.section,
        payload.term,
        payload.year,
    )

    return dict(row)


@router.get("/{course_id}/offerings", response_model=list[CourseOfferingResponse])
async def list_course_offerings(
    course_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Lists all offerings for a course owned by the logged-in instructor.

    This includes previous offerings so historical course runs remain available.
    """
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
        ORDER BY year DESC, start_date DESC NULLS LAST, term ASC, section ASC
        """,
        course_id,
    )

    return [dict(row) for row in rows]


@router.get("/{course_id}/offerings/{offering_id}", response_model=CourseOfferingResponse)
async def get_course_offering(
    course_id: int,
    offering_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Returns one course offering if its parent course belongs to the instructor.
    """
    user_id = get_current_user_id(current_user)
    offering = await get_owned_offering_or_404(offering_id, user_id, db)

    if offering["course_id"] != course_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )

    return dict(offering)


@router.patch("/{course_id}/offerings/{offering_id}", response_model=CourseOfferingResponse)
async def update_course_offering(
    course_id: int,
    offering_id: int,
    payload: CourseOfferingUpdate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Updates a course offering if its parent course belongs to the instructor.
    """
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

    set_parts = [f"{field} = ${index + 2}" for index, field in enumerate(updates.keys())]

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

    return dict(row)


@router.patch(
    "/{course_id}/offerings/{offering_id}/archive",
    response_model=CourseOfferingResponse,
)
async def archive_course_offering(
    course_id: int,
    offering_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Archives a course offering instead of deleting it.

    This keeps past term/section records available for future analytics and
    cross-offering comparison.
    """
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
        SET status = 'archived'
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

    return dict(row)


@router.patch(
    "/{course_id}/offerings/{offering_id}/unarchive",
    response_model=CourseOfferingResponse,
)
async def unarchive_course_offering(
    course_id: int,
    offering_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Restores an archived course offering so it can be managed again.
    """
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
        SET status = 'active'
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

    return dict(row)
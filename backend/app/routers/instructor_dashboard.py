from datetime import date

from fastapi import APIRouter, Depends

from app.auth_utils import require_course_staff
from app.database import get_db
from app.schemas.exams import UpcomingExamsResponse
from app.schemas.instructor_dashboard import InstructorDashboardResponse
from app.services.course_access import record_ta_access

router = APIRouter(prefix="/instructor", tags=["instructor"])

# Single CTE query hits the database in one round-trip, avoiding four sequential
# fetches that would hold the connection open longer than necessary.
_DASHBOARD_QUERY = """
WITH
  course_counts AS (
    SELECT COUNT(*) AS course_count
    FROM course
    WHERE user_can_access_course(course_id, $1)
  ),
  bank_counts AS (
    SELECT COUNT(*) AS question_bank_count
    FROM question_bank
    WHERE created_by_user_id = $1
      AND status = 'active'
  ),
  question_counts AS (
    SELECT COUNT(qbq.question_bank_question_id) AS total_question_count
    FROM question_bank_question qbq
    JOIN question_bank qb ON qbq.bank_id = qb.bank_id
    JOIN question q ON q.question_id = qbq.question_id
    WHERE user_can_access_course(qb.course_id, $1)
      AND qb.status = 'active'
      AND q.status != 'archived'
  ),
  exam_counts AS (
    SELECT COUNT(*) AS upcoming_exam_count
    FROM exam e
    JOIN course_offering co ON e.offering_id = co.offering_id
    JOIN course c ON co.course_id = c.course_id
    WHERE user_can_access_offering(e.offering_id, $1, 'exams')
      AND e.exam_date >= CURRENT_DATE
      AND e.status != 'archived'
  )
SELECT
  (SELECT course_count    FROM course_counts)   AS course_count,
  (SELECT question_bank_count FROM bank_counts) AS question_bank_count,
  (SELECT total_question_count FROM question_counts) AS total_question_count,
  (SELECT upcoming_exam_count  FROM exam_counts) AS upcoming_exam_count
"""

_COURSES_QUERY = """
SELECT course_id, course_name, course_code, status
FROM course
WHERE user_can_access_course(course_id, $1)
  AND status = 'active'
ORDER BY course_name ASC
LIMIT 5
"""

_BANKS_QUERY = """
SELECT
    qb.bank_id,
    qb.bank_name,
    qb.status,
    COUNT(qbq.question_bank_question_id) FILTER (
        WHERE q.status != 'archived'
    ) AS question_count
FROM question_bank qb
LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
LEFT JOIN question q ON q.question_id = qbq.question_id
WHERE user_can_access_course(qb.course_id, $1)
  AND qb.status = 'active'
GROUP BY qb.bank_id, qb.bank_name, qb.status
ORDER BY qb.bank_name ASC
LIMIT 5
"""

_UPCOMING_EXAMS_QUERY = """
SELECT e.exam_id, e.exam_title, e.exam_date, e.status
FROM exam e
JOIN course_offering co ON e.offering_id = co.offering_id
JOIN course c ON co.course_id = c.course_id
WHERE user_can_access_offering(e.offering_id, $1, 'exams')
  AND e.exam_date >= CURRENT_DATE
  AND e.status != 'archived'
ORDER BY e.exam_date ASC
LIMIT 5
"""


_UPCOMING_EXAMS_QUERY = """
SELECT
    e.exam_id,
    e.exam_title,
    e.exam_date,
    e.status        AS db_status,
    e.offering_id,
    e.created_at
FROM exam e
JOIN course_offering co ON e.offering_id = co.offering_id
JOIN course c           ON co.course_id  = c.course_id
WHERE user_can_access_offering(e.offering_id, $1, 'exams')
  AND e.exam_date >= CURRENT_DATE
  AND e.status != 'archived'
ORDER BY e.exam_date ASC, e.exam_id ASC
"""


def _derive_display_status(exam_date: date | None, today: date) -> str:
    if exam_date is None:
        return "scheduled"
    if exam_date < today:
        return "completed"
    if exam_date == today:
        return "in-progress"
    return "scheduled"


@router.get("/exams/upcoming", response_model=UpcomingExamsResponse)
async def get_upcoming_exams(
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    user_id = int(current_user["sub"])
    rows = await db.fetch(_UPCOMING_EXAMS_QUERY, user_id)
    today = await db.fetchval("SELECT CURRENT_DATE")
    exams = [
        {**dict(r), "display_status": _derive_display_status(r["exam_date"], today)}
        for r in rows
    ]
    await record_ta_access(
        db,
        current_user,
        action="ta.dashboard.upcoming_exams.view",
        target_type="dashboard",
    )
    return {"exams": exams}


@router.get("/dashboard", response_model=InstructorDashboardResponse)
async def get_instructor_dashboard(
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    user_id = int(current_user["sub"])

    row = await db.fetchrow(_DASHBOARD_QUERY, user_id)
    course_rows = await db.fetch(_COURSES_QUERY, user_id)
    is_ta = current_user.get("role") == "ta"
    bank_rows = [] if is_ta else await db.fetch(_BANKS_QUERY, user_id)
    exam_rows = await db.fetch(_UPCOMING_EXAMS_QUERY, user_id)
    await record_ta_access(
        db,
        current_user,
        action="ta.dashboard.view",
        target_type="dashboard",
    )

    return {
        "course_count": row["course_count"],
        "question_bank_count": 0 if is_ta else row["question_bank_count"],
        "total_question_count": 0 if is_ta else row["total_question_count"],
        "upcoming_exam_count": row["upcoming_exam_count"],
        "courses": [dict(r) for r in course_rows],
        "question_banks": [dict(r) for r in bank_rows],
        "upcoming_exams": [
            {
                **dict(r),
                "status": dict(r).get("status", dict(r).get("db_status")),
            }
            for r in exam_rows
        ],
    }

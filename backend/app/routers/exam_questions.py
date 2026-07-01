from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_instructor, require_owner
from app.database import get_db
from app.schemas.exam_questions import AvailableQuestionResponse, ExamQuestionResponse


router = APIRouter(prefix="/exams", tags=["exam-questions"])


_EXAM_OWNER_SELECT = """
    SELECT
        exam_id,
        created_by_user_id
    FROM exam
    WHERE exam_id = $1
"""


async def _require_owned_exam(db, exam_id: int, current_user: dict) -> dict:
    """
    Return an exam only when it exists and belongs to the current instructor.

    Feature 11 should not reveal whether another instructor's exam exists, so
    missing exams and non-owned exams both end up as 404 responses.
    """
    exam = await db.fetchrow(_EXAM_OWNER_SELECT, exam_id)

    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam not found",
        )

    require_owner(exam["created_by_user_id"], current_user)
    return dict(exam)


@router.get(
    "/{exam_id}/available-questions",
    response_model=list[AvailableQuestionResponse],
)
async def list_available_questions(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    List active questions eligible for manual exam construction.

    Issue #222 only loads candidate questions for the frontend selection UI.
    It intentionally does not attach questions, assign marks, reorder questions,
    generate variants, or create answer keys.

    Eligibility rules:
    - the authenticated user must be an instructor
    - the instructor must own the exam
    - the exam's offering determines the course
    - only active question banks for that same course are searched
    - only active questions are returned
    """
    instructor_id = int(current_user["sub"])

    await _require_owned_exam(db, exam_id, current_user)

    rows = await db.fetch(
        """
        SELECT
            q.question_id,
            qb.bank_id,
            qb.bank_name,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            COUNT(ao.answer_option_id)::int AS option_count
        FROM exam e
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN question_bank qb
          ON qb.course_id = co.course_id
        JOIN question_bank_question qbq
          ON qbq.bank_id = qb.bank_id
        JOIN question q
          ON q.question_id = qbq.question_id
        LEFT JOIN answer_option ao
          ON ao.question_id = q.question_id
        WHERE e.exam_id = $1
          AND e.created_by_user_id = $2
          AND qb.created_by_user_id = $2
          AND qb.status = 'active'
          AND q.status = 'active'
        GROUP BY
            q.question_id,
            qb.bank_id,
            qb.bank_name,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status
        ORDER BY qb.bank_name, q.question_id
        """,
        exam_id,
        instructor_id,
    )

    return [dict(row) for row in rows]



@router.get(
    "/{exam_id}/questions",
    response_model=list[ExamQuestionResponse],
)
async def list_exam_questions(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    List questions already attached to an instructor-owned exam.

    Questions are returned in exam order and include their source bank metadata
    so the frontend can show where each attached question came from.
    """
    instructor_id = int(current_user["sub"])

    await _require_owned_exam(db, exam_id, current_user)

    rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            eq.exam_id,
            eq.question_id,
            eq.question_number,
            eq.marks::float AS marks,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            qb.bank_id,
            qb.bank_name
        FROM exam_question eq
        JOIN exam e
          ON e.exam_id = eq.exam_id
        JOIN question q
          ON q.question_id = eq.question_id
        JOIN question_bank_question qbq
          ON qbq.question_id = q.question_id
        JOIN question_bank qb
          ON qb.bank_id = qbq.bank_id
        JOIN course_offering co
          ON co.offering_id = e.offering_id
         AND co.course_id = qb.course_id
        WHERE eq.exam_id = $1
          AND e.created_by_user_id = $2
        ORDER BY eq.question_number
        """,
        exam_id,
        instructor_id,
    )

    return [dict(row) for row in rows]

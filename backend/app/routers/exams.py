from fastapi import APIRouter, Depends, Request
from app.auth_utils import get_current_user

from app.schemas.exams import ExamCreate, ExamResponse


router = APIRouter(prefix="/exams", tags=["exams"])





@router.get("", response_model=list[ExamResponse])
async def list_exams(request: Request, current_user: dict = Depends(get_current_user)):
    """
    Gets all exams created by the current user.
    """
    user_id = int(current_user["sub"])
    pool = request.app.state.pool

    rows = await pool.fetch(
        """
        SELECT
            exam_id,
            offering_id,
            created_by_user_id,
            exam_title,
            exam_date,
            instructions,
            total_marks,
            status,
            created_at
        FROM exam
        WHERE created_by_user_id = $1
        ORDER BY created_at DESC
        """,
        user_id,
    )

    return [dict(row) for row in rows]


@router.post("", response_model=ExamResponse, status_code=201)
async def create_exam(exam: ExamCreate, request: Request, current_user: dict = Depends(get_current_user)):
    """
    Create a new exam with draft status.
    """
    user_id = int(current_user["sub"])
    pool = request.app.state.pool

    row = await pool.fetchrow(
        """
        INSERT INTO exam (
            offering_id, 
            created_by_user_id, 
            exam_title, 
            exam_date, 
            instructions, 
            total_marks,
            status
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'draft')
        RETURNING
            exam_id,
            offering_id,
            created_by_user_id,
            exam_title,
            exam_date,
            instructions,
            total_marks,
            status,
            created_at
        """,
        exam.offering_id,
        user_id,
        exam.exam_title,
        exam.exam_date,
        exam.instructions,
        exam.total_marks,
    )

    return dict(row)
from fastapi import APIRouter, Request

from backend.app.schemas.exams import ExamCreate, ExamResponse


router = APIRouter(prefix="/exams", tags=["exams"])

# TODO: Replace with get_current_user from auth_utils.py
# once Pair 1 authentication is merged into dev.
def get_temporary_user_id() -> int:
    """
    Temporary Phase 1 helper.

    Pair 1 is implementing authentication separately.
    Until auth_utils.py is ready on dev, we use user_id = 1
    so the exam endpoints can still be built and tested.
    """
    return 1


@router.get("", response_model=list[ExamResponse])
async def list_exams(request: Request):
    """
    returns all exams created by the current user. 
    
    for this phase, we will be using temporary user_id 
    until authentication is implemented by pair 1.
    """
    user_id = get_temporary_user_id()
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
async def create_exam(exam: ExamCreate, request: Request):
    """
    creates a new exam with status : in draft.
    """
    user_id = get_temporary_user_id()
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
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import get_current_user, require_instructor, require_owner
from app.database import get_db
from app.schemas.exams import ExamCreate, ExamResponse, ExamUpdate
from app.schemas.variants import (
    GenerateVariantsRequest,
    GenerateVariantsResponse,
    RegenerateVariantsRequest,
    RegenerateVariantsResponse,
    VariantResponse,
)
from app.services.variant_generation import (
    ExamNotFinalizedError,
    NoExamQuestionsError,
    VariantsAlreadyExistError,
    generate_variants_for_exam,
)
from fastapi import HTTPException, status


router = APIRouter(prefix="/exams", tags=["exams"])

_EXAM_OWNER_SELECT = """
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
    WHERE exam_id = $1
"""

_VARIANT_SELECT = """
    SELECT
        variant_id,
        exam_id,
        variant_label,
        status,
        generated_at
    FROM exam_variant
    WHERE exam_id = $1
    ORDER BY variant_label
"""


async def _require_owned_exam(db, exam_id: int, current_user: dict) -> dict:
    row = await db.fetchrow(_EXAM_OWNER_SELECT, exam_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam not found",
        )
    require_owner(row["created_by_user_id"], current_user)
    return dict(row)


def _variants_response(
    exam_id: int,
    count: int,
    strategy: str,
    variants: list[VariantResponse],
):
    payload = {
        "exam_id": exam_id,
        "count": count,
        "strategy": strategy,
        "variants": variants,
    }
    return payload


@router.get("", response_model=list[ExamResponse])
async def list_exams(
    status: Optional[Literal["draft", "finalized", "archived"]] = None,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Gets all exams created by the current user, optionally filtered by status.
    """
    user_id = int(current_user["sub"])

    if status is None:
        rows = await db.fetch(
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
    else:
        rows = await db.fetch(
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
            WHERE created_by_user_id = $1 AND status = $2
            ORDER BY created_at DESC
            """,
            user_id,
            status,
        )

    return [dict(row) for row in rows]


@router.post("", response_model=ExamResponse, status_code=201)
async def create_exam(
    exam: ExamCreate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Create a new exam with draft status.
    """
    user_id = int(current_user["sub"])

    row = await db.fetchrow(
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


#add get to get a specific exam by its ID, ensuring it belongs to the current user.
# This will be useful for the frontend when viewing or editing an exam.
@router.get("/{exam_id}", response_model=ExamResponse)
async def get_exam(
    exam_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Get a specific exam by its ID.
    """
    user_id = int(current_user["sub"])

    row = await db.fetchrow(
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
        WHERE exam_id = $1 AND created_by_user_id = $2
        """,
        exam_id,
        user_id,
    )

    if not row:
        raise HTTPException(status_code=404, detail="Exam not found")

    return dict(row)


# This endpoint allows updating an existing exam.
# It checks that the exam belongs to the current user and then updates the provided fields.

@router.patch("/{exam_id}", response_model=ExamResponse)
async def update_exam(
    exam_id: int,
    exam_update: ExamUpdate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Update an existing exam.
    """
    user_id = int(current_user["sub"])

    # Example logic: will be adapted to dynamically update fields
    # based on what is provided in the exam_update schema

    row = await db.fetchrow(
        """
        UPDATE exam
        SET
            exam_title = COALESCE($1, exam_title),
            total_marks = COALESCE($2, total_marks),
            instructions = COALESCE($3, instructions),
            status = COALESCE($4, status)
        WHERE exam_id = $5 AND created_by_user_id = $6
        RETURNING *
        """,
        exam_update.exam_title,
        exam_update.total_marks,
        exam_update.instructions,
        exam_update.status,
        exam_id,
        user_id
    )

    if not row:
        raise HTTPException(status_code=404, detail="Exam not found or you do not have permission")

    return dict(row)


@router.post(
    "/{exam_id}/generate-variants",
    response_model=GenerateVariantsResponse,
    status_code=status.HTTP_201_CREATED,
)
async def generate_exam_variants(
    exam_id: int,
    payload: GenerateVariantsRequest,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Generate randomized exam variants (FR13.1–FR13.5).

    Persists rows to exam_variant, variant_question, and variant_answer_option.
    """
    await _require_owned_exam(db, exam_id, current_user)
    try:
        variants = await generate_variants_for_exam(
            db,
            exam_id,
            payload.count,
            payload.strategy,
            replace_existing=False,
        )
    except ExamNotFinalizedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except NoExamQuestionsError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except VariantsAlreadyExistError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    return GenerateVariantsResponse(
        **_variants_response(exam_id, payload.count, payload.strategy, variants)
    )


@router.get("/{exam_id}/variants", response_model=list[VariantResponse])
async def list_exam_variants(
    exam_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """List generated variants for an owned exam."""
    await _require_owned_exam(db, exam_id, current_user)
    rows = await db.fetch(_VARIANT_SELECT, exam_id)
    return [dict(row) for row in rows]


@router.patch(
    "/{exam_id}/variants",
    response_model=RegenerateVariantsResponse,
)
async def regenerate_exam_variants(
    exam_id: int,
    payload: RegenerateVariantsRequest,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """Delete existing variants and generate a fresh set."""
    await _require_owned_exam(db, exam_id, current_user)
    stub = _stub_generate_response(exam_id, payload.count, payload.strategy)
    return RegenerateVariantsResponse(**stub.model_dump())
# This endpoint allows duplicating an existing exam.
# The new exam will be created with a "draft" status and have " (Copy)" appended to its title.

@router.post("/{exam_id}/duplicate", response_model=ExamResponse, status_code=status.HTTP_201_CREATED)
async def duplicate_exam(
    exam_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Duplicate an existing exam. The new exam will be set to 'draft' status
    and have ' (Copy)' appended to its title.
    """
    user_id = int(current_user["sub"])

    # Fetch the existing exam, ensuring the user owns it
    existing = await db.fetchrow(
        """
        SELECT
            offering_id, exam_title, exam_date, instructions, total_marks
        FROM exam
        WHERE exam_id = $1 AND created_by_user_id = $2
        """,
        exam_id,
        user_id
    )

    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam not found or you do not have permission to duplicate it."
        )

    new_title = f"{existing['exam_title']} (Copy)"

    if len(new_title) > 255:
        new_title = new_title[:255]

    # Insert the duplicate as a draft
    new_row = await db.fetchrow(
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
        existing["offering_id"],
        user_id,
        new_title,
        existing["exam_date"],
        existing["instructions"],
        existing["total_marks"]
    )

    return dict(new_row)
    try:
        variants = await generate_variants_for_exam(
            db,
            exam_id,
            payload.count,
            payload.strategy,
            replace_existing=True,
        )
    except ExamNotFinalizedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except NoExamQuestionsError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    return RegenerateVariantsResponse(
        **_variants_response(exam_id, payload.count, payload.strategy, variants)
    )

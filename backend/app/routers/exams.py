import string
from datetime import datetime, timezone, date, timedelta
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
    VariantStrategy,
)

router = APIRouter(prefix="/exams", tags=["exams"])

_VARIANT_LABELS = string.ascii_uppercase[:26]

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


def _build_stub_variants(
    exam_id: int,
    count: int,
    strategy: VariantStrategy,
) -> list[VariantResponse]:
    now = datetime.now(timezone.utc)
    return [
        VariantResponse(
            variant_id=index,
            exam_id=exam_id,
            variant_label=_VARIANT_LABELS[index - 1],
            status="generated",
            generated_at=now,
        )
        for index in range(1, count + 1)
    ]


def _stub_generate_response(
    exam_id: int,
    count: int,
    strategy: VariantStrategy,
) -> GenerateVariantsResponse:
    return GenerateVariantsResponse(
        exam_id=exam_id,
        count=count,
        strategy=strategy,
        variants=_build_stub_variants(exam_id, count, strategy),
        stub=True,
    )



def _validate_exam_date_not_before_tomorrow(exam_date: date | None) -> None:
    if exam_date is None:
        return

    tomorrow = date.today() + timedelta(days=1)
    if exam_date < tomorrow:
        raise HTTPException(
            status_code=400,
            detail="Exam date must be tomorrow or later.",
        )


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

    _validate_exam_date_not_before_tomorrow(exam.exam_date)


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
    fields_set = exam_update.model_fields_set

    if "exam_date" in fields_set:
        _validate_exam_date_not_before_tomorrow(exam_update.exam_date)


    if "offering_id" in fields_set:
        raise HTTPException(
            status_code=400,
            detail="Offering cannot be changed after exam creation.",
        )

    row = await db.fetchrow(
        """
        UPDATE exam
        SET
            exam_title = CASE
                WHEN $1::boolean THEN $2::text
                ELSE exam_title
            END,
            exam_date = CASE
                WHEN $3::boolean THEN $4::date
                ELSE exam_date
            END,
            total_marks = CASE
                WHEN $5::boolean THEN $6::numeric
                ELSE total_marks
            END,
            instructions = CASE
                WHEN $7::boolean THEN $8::text
                ELSE instructions
            END,
            status = CASE
                WHEN $9::boolean THEN $10::text
                ELSE status
            END
        WHERE exam_id = $11 AND created_by_user_id = $12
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
        "exam_title" in fields_set,
        exam_update.exam_title,
        "exam_date" in fields_set,
        exam_update.exam_date,
        "total_marks" in fields_set,
        exam_update.total_marks,
        "instructions" in fields_set,
        exam_update.instructions,
        "status" in fields_set,
        exam_update.status,
        exam_id,
        user_id,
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
    FR13.6 scaffold — validates input and returns stub variant labels (A–Z).

    Real shuffle and persistence land in Feature 13 PR #166.
    """
    await _require_owned_exam(db, exam_id, current_user)
    return _stub_generate_response(exam_id, payload.count, payload.strategy)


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
    """
    FR13.6 scaffold — validates regenerate input and returns stub variants.

    PR #166 will delete existing generated variants and write new rows.
    """
    await _require_owned_exam(db, exam_id, current_user)
    stub = _stub_generate_response(exam_id, payload.count, payload.strategy)
    return RegenerateVariantsResponse(**stub.model_dump())

"""Admin-only application controls for FR12.1 student PII retention."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_admin
from app.database import get_db
from app.schemas.admin_retention import (
    OfferingRetentionExecuteRequest,
    OfferingRetentionExecuteResponse,
    OfferingRetentionPreview,
    OfferingRetentionRequest,
    RetentionInventory,
    RetentionOverviewResponse,
    StudentRetentionExecuteRequest,
    StudentRetentionExecuteResponse,
    StudentRetentionPreview,
    StudentRetentionRequest,
)
from app.services.student_pii_retention import (
    OfferingRetentionIneligibleError,
    OfferingRetentionNotFoundError,
    StudentRetentionIneligibleError,
    StudentRetentionNotFoundError,
    execute_offering_retention,
    execute_student_retention,
    preview_offering_retention,
    preview_student_retention,
    retention_overview,
)


router = APIRouter(prefix="/admin/retention", tags=["admin-retention"])


@router.get("/overview", response_model=RetentionOverviewResponse)
async def get_retention_overview(
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    del current_user
    inventory = await retention_overview(db)
    return RetentionOverviewResponse(inventory=RetentionInventory(**inventory))


@router.post("/student/preview", response_model=StudentRetentionPreview)
async def preview_student_pii_retention(
    payload: StudentRetentionRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    del current_user
    try:
        return StudentRetentionPreview(
            **await preview_student_retention(db, payload.anonymous_id)
        )
    except StudentRetentionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except StudentRetentionIneligibleError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.post("/student/execute", response_model=StudentRetentionExecuteResponse)
async def execute_student_pii_retention(
    payload: StudentRetentionExecuteRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    if not payload.confirm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Explicit confirmation is required before PII is scrubbed.",
        )

    try:
        result = await execute_student_retention(
            db,
            anonymous_id=payload.anonymous_id,
            actor_user_id=int(current_user["sub"]),
        )
        return StudentRetentionExecuteResponse(**result)
    except StudentRetentionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except StudentRetentionIneligibleError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.post("/offering/preview", response_model=OfferingRetentionPreview)
async def preview_offering_pii_retention(
    payload: OfferingRetentionRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    del current_user
    try:
        return OfferingRetentionPreview(
            **await preview_offering_retention(db, payload.offering_id)
        )
    except OfferingRetentionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.post("/offering/execute", response_model=OfferingRetentionExecuteResponse)
async def execute_offering_pii_retention(
    payload: OfferingRetentionExecuteRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    if not payload.confirm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Explicit confirmation is required before PII is scrubbed.",
        )

    try:
        return OfferingRetentionExecuteResponse(
            **await execute_offering_retention(
                db,
                offering_id=payload.offering_id,
                actor_user_id=int(current_user["sub"]),
            )
        )
    except OfferingRetentionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except OfferingRetentionIneligibleError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

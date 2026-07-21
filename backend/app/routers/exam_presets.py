import json

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.exam_questions import (
    _require_owned_exam,
    _require_draft_exam,
    save_exam_construction_config,
)
from app.schemas.exam_presets import ExamPresetCreate, ExamPresetResponse
from app.schemas.exam_questions import ExamConstructionConfigUpdate
from app.services.audit_log import write_audit_log


router = APIRouter(prefix="/exam-presets", tags=["exam-presets"])
exam_router = APIRouter(prefix="/exams", tags=["exam-presets"])


def _preset_row_to_dict(row) -> dict:
    # asyncpg returns jsonb columns as JSON-encoded strings, not dicts —
    # decode before handing off to the dict-typed response schema.
    data = dict(row)
    if isinstance(data.get("configuration"), str):
        data["configuration"] = json.loads(data["configuration"])
    return data


@router.post("", response_model=ExamPresetResponse, status_code=status.HTTP_201_CREATED)
async def create_exam_preset(
    payload: ExamPresetCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    configuration = ExamConstructionConfigUpdate(**payload.configuration).model_dump()
    row = await db.fetchrow(
        """
        INSERT INTO exam_parameter_preset (created_by_user_id, name, configuration)
        VALUES ($1, $2, $3::jsonb)
        ON CONFLICT (created_by_user_id, name) DO NOTHING
        RETURNING preset_id, created_by_user_id, name, configuration, created_at, updated_at
        """,
        int(current_user["sub"]), payload.name.strip(), json.dumps(configuration),
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A preset with this name already exists",
        )
    await write_audit_log(
        db,
        action="preset.create",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="exam_parameter_preset",
        target_id=row["preset_id"],
        target_label=row["name"],
    )
    return _preset_row_to_dict(row)


@router.get("", response_model=list[ExamPresetResponse])
async def list_exam_presets(
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    rows = await db.fetch(
        """
        SELECT preset_id, created_by_user_id, name, configuration, created_at, updated_at
        FROM exam_parameter_preset
        WHERE created_by_user_id = $1
        ORDER BY name, preset_id
        """,
        int(current_user["sub"]),
    )
    return [_preset_row_to_dict(row) for row in rows]


@router.delete("/{preset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_exam_preset(
    preset_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    row = await db.fetchrow(
        """
        DELETE FROM exam_parameter_preset
        WHERE preset_id = $1 AND created_by_user_id = $2
        RETURNING preset_id, name
        """,
        preset_id, int(current_user["sub"]),
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preset not found")
    await write_audit_log(
        db,
        action="preset.delete",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="exam_parameter_preset",
        target_id=row["preset_id"],
        target_label=row["name"],
    )


@exam_router.post("/{exam_id}/apply-preset/{preset_id}")
async def apply_exam_preset(
    exam_id: int,
    preset_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)
    row = await db.fetchrow(
        "SELECT name, configuration FROM exam_parameter_preset WHERE preset_id = $1 AND created_by_user_id = $2",
        preset_id, int(current_user["sub"]),
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preset not found")
    configuration = row["configuration"]
    if isinstance(configuration, str):
        configuration = json.loads(configuration)
    payload = ExamConstructionConfigUpdate(**configuration)
    result = await save_exam_construction_config(exam_id, payload, current_user, db)
    await write_audit_log(
        db,
        action="preset.apply",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="exam",
        target_id=exam_id,
        target_label=row["name"],
        details=f"preset_id={preset_id}",
    )
    return result

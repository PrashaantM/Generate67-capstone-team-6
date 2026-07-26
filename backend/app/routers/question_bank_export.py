"""
Question bank export — download a bank's questions as AIKEN, Blackboard, or
Respondus (txt/rtf/docx/csv).

Endpoint
--------
GET /banks/{bank_id}/export
"""
import io
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.questions import list_questions
from app.services.question_export_builders import (
    build_aiken,
    build_blackboard,
    build_respondus_csv,
    build_respondus_docx,
    build_respondus_rtf,
    build_respondus_txt,
)

router = APIRouter(prefix="/banks", tags=["questions"])

_MEDIA_TYPES = {
    "txt": "text/plain",
    "rtf": "application/rtf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "csv": "text/csv",
}

_UNSAFE_FILENAME_CHARS_RE = re.compile(r"[^A-Za-z0-9 _.-]")


def _safe_filename_part(value: str) -> str:
    return _UNSAFE_FILENAME_CHARS_RE.sub("_", value).strip() or "question_bank"


@router.get("/{bank_id}/export")
async def export_question_bank(
    bank_id: int,
    export_format: Literal["aiken", "blackboard", "respondus"] = Query(alias="format"),
    status_filter: Literal["active", "archived", "all"] = Query(
        default="active", alias="status"
    ),
    extension: Literal["txt", "rtf", "docx", "csv"] = "txt",
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download a question bank's questions in the requested format.

    AIKEN and Blackboard are always .txt. Respondus accepts txt/rtf/docx/csv.
    Works on archived banks -- exporting isn't a mutation.
    """
    if export_format in ("aiken", "blackboard") and extension != "txt":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{export_format} exports are always .txt",
        )

    instructor_id = int(current_user["sub"])

    bank_row = await db.fetchrow(
        """
        SELECT bank_name
        FROM question_bank
        WHERE bank_id = $1
          AND user_can_access_course(course_id, $2)
        """,
        bank_id,
        instructor_id,
    )
    if bank_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question bank not found",
        )

    questions = await list_questions(
        bank_id=bank_id,
        tag=None,
        status_filter=status_filter,
        current_user=current_user,
        db=db,
    )

    if export_format == "aiken":
        content, _skipped_count = build_aiken(questions)
        body: str | bytes = content
    elif export_format == "blackboard":
        body = build_blackboard(questions)
    elif extension == "txt":
        body = build_respondus_txt(questions)
    elif extension == "rtf":
        body = build_respondus_rtf(questions)
    elif extension == "docx":
        body = build_respondus_docx(questions)
    else:
        body = build_respondus_csv(questions)

    content_bytes = body.encode("utf-8") if isinstance(body, str) else body

    filename = f"{_safe_filename_part(bank_row['bank_name'])}_{export_format}.{extension}"
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}

    return StreamingResponse(
        io.BytesIO(content_bytes),
        media_type=_MEDIA_TYPES[extension],
        headers=headers,
    )

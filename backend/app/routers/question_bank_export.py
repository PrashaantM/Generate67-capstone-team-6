"""
Question bank export — download a bank's questions as AIKEN, Blackboard, or
Respondus (txt/rtf/docx/csv), or download every bank in a course as one zip.

Endpoints
---------
GET /banks/{bank_id}/export
GET /banks/exports/bulk
"""
import io
import re
import zipfile
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.questions import list_questions
from app.services.question_export_builders import render_export

router = APIRouter(prefix="/banks", tags=["questions"])

_MEDIA_TYPES = {
    "txt": "text/plain",
    "rtf": "application/rtf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "csv": "text/csv",
}

_UNSAFE_FILENAME_CHARS_RE = re.compile(r"[^A-Za-z0-9 _.-]")


def _safe_filename_part(value: str) -> str:
    return _UNSAFE_FILENAME_CHARS_RE.sub("_", value).strip() or "export"


def _export_filename(name: str, included_count: int, export_format: str, extension: str) -> str:
    question_word = "question" if included_count == 1 else "questions"
    return (
        f"{_safe_filename_part(name)}_{included_count}_{question_word}"
        f"_{export_format.upper()}.{extension}"
    )


def _validate_format_extension(export_format: str, extension: str) -> None:
    if export_format in ("aiken", "blackboard") and extension != "txt":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{export_format} exports are always .txt",
        )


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
    _validate_format_extension(export_format, extension)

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

    content_bytes, included_count = render_export(export_format, extension, questions)

    filename = _export_filename(bank_row["bank_name"], included_count, export_format, extension)
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}

    return StreamingResponse(
        io.BytesIO(content_bytes),
        media_type=_MEDIA_TYPES[extension],
        headers=headers,
    )


@router.get("/exports/bulk")
async def export_question_banks_bulk(
    course_id: int,
    bank_ids: str,
    export_format: Literal["aiken", "blackboard", "respondus"] = Query(alias="format"),
    status_filter: Literal["active", "archived", "all"] = Query(
        default="active", alias="status"
    ),
    extension: Literal["txt", "rtf", "docx", "csv"] = "txt",
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download every listed question bank's export as a single zip file.

    bank_ids is a comma-separated list, e.g. "5,6,7", and every bank must
    belong to course_id. The zip is named after that course, since this is a
    course-level backup/archive rather than an export of individual banks.
    """
    _validate_format_extension(export_format, extension)

    try:
        parsed_bank_ids = [int(part) for part in bank_ids.split(",") if part.strip()]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="bank_ids must be a comma-separated list of integers",
        ) from exc

    if not parsed_bank_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="bank_ids must not be empty",
        )

    instructor_id = int(current_user["sub"])

    course_row = await db.fetchrow(
        """
        SELECT course_name
        FROM course
        WHERE course_id = $1
          AND user_can_access_course(course_id, $2)
        """,
        course_id,
        instructor_id,
    )
    if course_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )

    bank_rows = await db.fetch(
        """
        SELECT qb.bank_id, qb.bank_name
        FROM question_bank qb
        WHERE qb.bank_id = ANY($1::int[])
          AND qb.course_id = $2
        """,
        parsed_bank_ids,
        course_id,
    )
    bank_rows_by_id = {row["bank_id"]: row for row in bank_rows}

    missing = [bank_id for bank_id in parsed_bank_ids if bank_id not in bank_rows_by_id]
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Question bank not found: {missing[0]}",
        )

    course_name = course_row["course_name"]
    total_included_count = 0

    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        used_filenames: set[str] = set()

        for bank_id in parsed_bank_ids:
            bank_row = bank_rows_by_id[bank_id]

            questions = await list_questions(
                bank_id=bank_id,
                tag=None,
                status_filter=status_filter,
                current_user=current_user,
                db=db,
            )

            content_bytes, included_count = render_export(export_format, extension, questions)
            total_included_count += included_count

            filename = _export_filename(
                bank_row["bank_name"], included_count, export_format, extension
            )
            # Two banks can share a name -- de-duplicate within the zip.
            deduped_filename = filename
            suffix = 2
            while deduped_filename in used_filenames:
                deduped_filename = f"{filename.rsplit('.', 1)[0]} ({suffix}).{extension}"
                suffix += 1
            used_filenames.add(deduped_filename)

            zip_file.writestr(deduped_filename, content_bytes)

    zip_filename = _export_filename(course_name, total_included_count, export_format, "zip")
    headers = {"Content-Disposition": f'attachment; filename="{zip_filename}"'}

    return StreamingResponse(
        io.BytesIO(zip_buffer.getvalue()),
        media_type="application/zip",
        headers=headers,
    )

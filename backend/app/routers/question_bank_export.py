"""
Question bank export — download a bank's questions as AIKEN, Blackboard,
Respondus (txt/rtf/docx/csv), or Printable (pdf/docx), or download every
bank in a course as one zip.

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
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.questions import list_questions
from app.services.bank_access import can_view_bank
from app.services.question_export_builders import render_export

router = APIRouter(prefix="/banks", tags=["questions"])

_MEDIA_TYPES = {
    "txt": "text/plain",
    "rtf": "application/rtf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "csv": "text/csv",
    "pdf": "application/pdf",
}

# Every format's allowed extensions. The extension query param is a union of
# all of them, so each format has to be narrowed here -- otherwise an
# extension valid for one format silently falls through to another format's
# builder and gets served under the wrong content type.
_FORMAT_EXTENSIONS = {
    "aiken": ("txt",),
    "blackboard": ("txt",),
    "respondus": ("txt", "rtf", "docx", "csv"),
    "printable": ("pdf", "docx"),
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
    allowed = _FORMAT_EXTENSIONS[export_format]
    if extension in allowed:
        return

    if len(allowed) == 1:
        detail = f"{export_format} exports are always .{allowed[0]}"
    else:
        names = [f".{ext}" for ext in allowed]
        detail = f"{export_format} exports are {', '.join(names[:-1])} or {names[-1]}"
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


@router.get("/{bank_id}/export")
async def export_question_bank(
    bank_id: int,
    export_format: Literal["aiken", "blackboard", "respondus", "printable"] = Query(
        alias="format"
    ),
    status_filter: Literal["active", "archived", "all"] = Query(
        default="active", alias="status"
    ),
    extension: Literal["txt", "rtf", "docx", "csv", "pdf"] = "txt",
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download a question bank's questions in the requested format.

    AIKEN and Blackboard are always .txt. Respondus accepts txt/rtf/docx/csv.
    Printable accepts pdf/docx and is the only format that includes
    short_answer/cloze questions. Works on archived banks -- exporting isn't
    a mutation.
    """
    _validate_format_extension(export_format, extension)

    instructor_id = int(current_user["sub"])

    bank_row = await db.fetchrow(
        "SELECT bank_name, course_id FROM question_bank WHERE bank_id = $1",
        bank_id,
    )
    if bank_row is None or not await can_view_bank(
        db, bank_id, instructor_id, course_id=bank_row["course_id"]
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question bank not found",
        )

    # list_questions is called directly here (not through FastAPI's HTTP
    # dispatch), so its limit/offset Query(...) defaults never resolve --
    # pass them explicitly. An export must always include every question
    # regardless, so unpaginated is also the only correct choice here.
    questions = await list_questions(
        bank_id=bank_id,
        tag=None,
        label_ids=[],
        status_filter=status_filter,
        limit=None,
        offset=0,
        current_user=current_user,
        db=db,
    )

    # render_export builds the file synchronously (reportlab/python-docx for
    # some formats) — offload so it doesn't block the event loop.
    content_bytes, included_count = await run_in_threadpool(
        render_export, export_format, extension, questions, title=bank_row["bank_name"]
    )

    filename = _export_filename(bank_row["bank_name"], included_count, export_format, extension)
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}

    return StreamingResponse(
        io.BytesIO(content_bytes),
        media_type=_MEDIA_TYPES[extension],
        headers=headers,
    )


@router.get("/exports/bulk")
async def export_question_banks_bulk(
    bank_ids: str,
    course_id: int | None = None,
    export_format: Literal["aiken", "blackboard", "respondus", "printable"] = Query(
        alias="format"
    ),
    status_filter: Literal["active", "archived", "all"] = Query(
        default="active", alias="status"
    ),
    extension: Literal["txt", "rtf", "docx", "csv", "pdf"] = "txt",
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Download every listed question bank's export as a single zip file.

    bank_ids is a comma-separated list, e.g. "5,6,7". With course_id, every
    bank must belong to that course, and the zip is named after it -- a
    course-level backup/archive. Without course_id, banks may span multiple
    courses; each bank's file is nested under a folder named after its own
    course, and the zip itself gets a generic name.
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

    if course_id is not None:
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
        course_name = course_row["course_name"]

        bank_rows = await db.fetch(
            """
            SELECT qb.bank_id, qb.bank_name, $3::text AS course_name
            FROM question_bank qb
            WHERE qb.bank_id = ANY($1::int[])
              AND qb.course_id = $2
            """,
            parsed_bank_ids,
            course_id,
            course_name,
        )
    else:
        candidate_rows = await db.fetch(
            """
            SELECT qb.bank_id, qb.bank_name, qb.course_id, c.course_name
            FROM question_bank qb
            JOIN course c ON c.course_id = qb.course_id
            WHERE qb.bank_id = ANY($1::int[])
            """,
            parsed_bank_ids,
        )
        bank_rows = [
            row for row in candidate_rows
            if await can_view_bank(db, row["bank_id"], instructor_id, course_id=row["course_id"])
        ]


    bank_rows_by_id = {row["bank_id"]: row for row in bank_rows}

    missing = [bank_id for bank_id in parsed_bank_ids if bank_id not in bank_rows_by_id]
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Question bank not found: {missing[0]}",
        )

    total_included_count = 0

    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        used_filenames: dict[str, set[str]] = {}

        for bank_id in parsed_bank_ids:
            bank_row = bank_rows_by_id[bank_id]
            # Only nest into per-course folders when spanning multiple
            # courses -- a single-course export stays flat, as before.
            course_folder = (
                _safe_filename_part(bank_row["course_name"]) if course_id is None else None
            )

            questions = await list_questions(
                bank_id=bank_id,
                tag=None,
                label_ids=[],
                status_filter=status_filter,
                limit=None,
                offset=0,
                current_user=current_user,
                db=db,
            )

            content_bytes, included_count = await run_in_threadpool(
                render_export, export_format, extension, questions,
                title=bank_row["bank_name"],
            )
            if included_count == 0:
                # Nothing to write for this bank -- either it has no
                # questions, or none of them are exportable in this format
                # (e.g. every question skipped by AIKEN/Blackboard). An
                # empty file in the zip would just be noise.
                continue
            total_included_count += included_count

            filename = _export_filename(
                bank_row["bank_name"], included_count, export_format, extension
            )
            # Two banks can share a name -- de-duplicate within the same course folder.
            folder_filenames = used_filenames.setdefault(course_folder, set())
            deduped_filename = filename
            suffix = 2
            while deduped_filename in folder_filenames:
                deduped_filename = f"{filename.rsplit('.', 1)[0]} ({suffix}).{extension}"
                suffix += 1
            folder_filenames.add(deduped_filename)

            entry_name = (
                f"{course_folder}/{deduped_filename}" if course_folder else deduped_filename
            )
            zip_file.writestr(entry_name, content_bytes)

    if total_included_count == 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No exportable questions found in the selected banks",
        )

    zip_name_source = course_name if course_id is not None else "All Courses"
    zip_filename = _export_filename(zip_name_source, total_included_count, export_format, "zip")
    headers = {"Content-Disposition": f'attachment; filename="{zip_filename}"'}

    return StreamingResponse(
        io.BytesIO(zip_buffer.getvalue()),
        media_type="application/zip",
        headers=headers,
    )

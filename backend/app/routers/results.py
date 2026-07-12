import csv
from datetime import timezone
from io import StringIO
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import EmailStr, TypeAdapter, ValidationError

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.results import ResultImportResponse, ResultUploadHistoryItem
from app.services.exam_history_lock import lock_exam_history


router = APIRouter(prefix="/results", tags=["results"])


REQUIRED_COLUMNS = {
    "student_number",
    "first_name",
    "last_name",
    "email",
    "variant_label",
}

_EMAIL_VALIDATOR = TypeAdapter(EmailStr)


def _question_number(column_name: str) -> int:
    return int(column_name.lower().replace("q", ""))


def _read_csv_rows(
    file_contents: bytes,
) -> tuple[list[dict[str, str]], list[str]]:
    try:
        decoded = file_contents.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=400,
            detail="CSV file is not valid UTF-8.",
        )

    reader = csv.DictReader(StringIO(decoded))

    if not reader.fieldnames:
        raise HTTPException(
            status_code=400,
            detail="CSV is missing headers.",
        )

    missing = REQUIRED_COLUMNS - set(reader.fieldnames)

    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"CSV missing required columns: {', '.join(sorted(missing))}",
        )

    question_columns = [
        column
        for column in reader.fieldnames
        if column.lower().startswith("q") and column[1:].isdigit()
    ]

    if not question_columns:
        raise HTTPException(
            status_code=400,
            detail="CSV must include question columns such as q1, q2, q3.",
        )

    rows = list(reader)

    if not rows:
        raise HTTPException(
            status_code=400,
            detail="CSV file has no student rows.",
        )

    for row_number, row in enumerate(rows, start=2):
        for column in REQUIRED_COLUMNS:
            if not (row.get(column) or "").strip():
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {row_number}: Missing required field: {column}.",
                )

        try:
            _EMAIL_VALIDATOR.validate_python(row["email"].strip())
        except ValidationError:
            raise HTTPException(
                status_code=400,
                detail=f"Row {row_number}: Invalid email address.",
            )

        for question_column in question_columns:
            if not (row.get(question_column) or "").strip():
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Row {row_number}: "
                        f"Missing answer for {question_column}."
                    ),
                )

    question_columns.sort(key=_question_number)

    return rows, question_columns


async def _verify_exam_owner(
    db: Any,
    exam_id: int,
    instructor_id: int,
) -> dict:
    exam = await db.fetchrow(
        """
        SELECT
            e.exam_id,
            e.offering_id,
            e.status AS exam_status,
            co.status AS offering_status,
            c.status AS course_status
        FROM exam e
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN course c
          ON c.course_id = co.course_id
        WHERE e.exam_id = $1
          AND c.created_by_user_id = $2
        """,
        exam_id,
        instructor_id,
    )

    if not exam:
        raise HTTPException(
            status_code=404,
            detail="Exam not found.",
        )

    result = dict(exam)

    if result["course_status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Results cannot be uploaded under an archived course.",
        )

    if result["offering_status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Results cannot be uploaded under an archived course offering.",
        )

    if result["exam_status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Results cannot be uploaded for an archived exam.",
        )

    return result


async def _find_roster_student(
    db: Any,
    offering_id: int,
    row: dict[str, str],
):
    student = await db.fetchrow(
        """
        SELECT
            s.student_id,
            s.student_number,
            s.first_name,
            s.last_name,
            s.email
        FROM offering_roster r
        JOIN student s
          ON s.student_id = r.student_id
        WHERE r.offering_id = $1
          AND s.student_number = $2
        """,
        offering_id,
        row["student_number"].strip(),
    )

    if student is None:
        return None

    if student["email"].strip().lower() != row["email"].strip().lower():
        return None

    return student


async def _find_variant(
    db: Any,
    exam_id: int,
    *,
    variant_label: str,
    variant_id: int | None = None,
    generation_id: int | None = None,
    row_number: int,
):
    if variant_id is not None:
        variant = await db.fetchrow(
            """
            SELECT variant_id
            FROM exam_variant
            WHERE variant_id = $1
              AND exam_id = $2
            """,
            variant_id,
            exam_id,
        )
        if variant is None:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Row {row_number}: "
                    f"Variant id {variant_id} does not exist for this exam."
                ),
            )
        return variant

    if generation_id is not None:
        variant = await db.fetchrow(
            """
            SELECT variant_id
            FROM exam_variant
            WHERE exam_id = $1
              AND generation_id = $2
              AND variant_label = $3
            """,
            exam_id,
            generation_id,
            variant_label,
        )
        if variant is None:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Row {row_number}: "
                    f"Variant {variant_label} does not exist for generation "
                    f"{generation_id}."
                ),
            )
        return variant

    match_count = await db.fetchval(
        """
        SELECT COUNT(*)
        FROM exam_variant
        WHERE exam_id = $1
          AND variant_label = $2
        """,
        exam_id,
        variant_label,
    )

    if match_count == 0:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Row {row_number}: "
                f"Variant {variant_label} does not exist for this exam."
            ),
        )

    if match_count > 1:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Row {row_number}: "
                f"Variant label {variant_label} matches {match_count} "
                "generations. Include generation_id or variant_id in the CSV."
            ),
        )

    return await db.fetchrow(
        """
        SELECT variant_id
        FROM exam_variant
        WHERE exam_id = $1
          AND variant_label = $2
        """,
        exam_id,
        variant_label,
    )


def _parse_optional_positive_int(
    value: str | None,
    field_name: str,
    row_number: int,
) -> int | None:
    if value is None or not value.strip():
        return None

    stripped = value.strip()
    if not stripped.isdigit() or int(stripped) <= 0:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Row {row_number}: "
                f"{field_name} must be a positive integer."
            ),
        )

    return int(stripped)


async def _find_selected_answer(
    db: Any,
    variant_id: int,
    question_number: int,
    selected_label: str,
):
    return await db.fetchrow(
        """
        SELECT
            vq.variant_question_id,
            vao.variant_answer_option_id,
            ao.is_correct,
            eq.marks
        FROM variant_question vq
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        LEFT JOIN variant_answer_option vao
            ON vao.variant_question_id = vq.variant_question_id
           AND vao.option_label = $3
        LEFT JOIN answer_option ao
            ON ao.answer_option_id = vao.answer_option_id
        WHERE vq.variant_id = $1
          AND vq.question_number = $2
        """,
        variant_id,
        question_number,
        selected_label,
    )


@router.post(
    "/exams/{exam_id}/upload",
    response_model=ResultImportResponse,
)
async def upload_exam_results(
    exam_id: int,
    file: UploadFile = File(...),
    current_user: dict = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    if not file.filename or not file.filename.endswith(".csv"):
        raise HTTPException(
            status_code=400,
            detail="Only CSV files are supported.",
        )

    instructor_id = int(current_user["sub"])

    exam = await _verify_exam_owner(
        db,
        exam_id,
        instructor_id,
    )

    file_contents = await file.read()
    rows, question_columns = _read_csv_rows(file_contents)

    students_imported = 0
    responses_imported = 0

    upload = None
    processed_upload = None
    processing_error = None

    async with db.transaction():
        # Every variant-backed result import shares the same exam-row lock used
        # by destructive regeneration. The lock is held through upload status
        # and all dependent result writes until this outer transaction commits.
        await lock_exam_history(db, exam_id)

        upload = await db.fetchrow(
            """
            INSERT INTO result_upload (
                exam_id,
                uploaded_by_user_id,
                file_name,
                status
            )
            VALUES ($1, $2, $3, 'uploaded')
            RETURNING upload_id, status
            """,
            exam_id,
            instructor_id,
            file.filename,
        )

        try:
            # A nested asyncpg transaction is a savepoint. Invalid CSV content
            # rolls back partial student results while preserving one failed
            # upload-history row in the outer transaction.
            async with db.transaction():
                exam_total = await db.fetchrow(
                    """
                    SELECT total_marks
                    FROM exam
                    WHERE exam_id = $1
                    """,
                    exam_id,
                )

                total_marks = float(exam_total["total_marks"] or 0)

                for row_number, row in enumerate(rows, start=2):
                    variant_label = row["variant_label"].strip()
                    parsed_variant_id = _parse_optional_positive_int(
                        row.get("variant_id"),
                        "variant_id",
                        row_number,
                    )
                    parsed_generation_id = _parse_optional_positive_int(
                        row.get("generation_id"),
                        "generation_id",
                        row_number,
                    )

                    if not variant_label.isdigit():
                        raise HTTPException(
                            status_code=400,
                            detail=(
                                f"Row {row_number}: "
                                "Variant label must be a number."
                            ),
                        )

                    variant = await _find_variant(
                        db,
                        exam_id,
                        variant_label=variant_label,
                        variant_id=parsed_variant_id,
                        generation_id=parsed_generation_id,
                        row_number=row_number,
                    )

                    student = await _find_roster_student(
                        db,
                        exam["offering_id"],
                        row,
                    )

                    if student is None:
                        raise HTTPException(
                            status_code=400,
                            detail=(
                                f"Row {row_number}: Student "
                                f"{row['student_number'].strip()} is not on this "
                                "offering roster or the roster email does not match."
                            ),
                        )

                    result = await db.fetchrow(
                        """
                        INSERT INTO student_exam_result (
                            upload_id,
                            student_id,
                            variant_id,
                            total_score,
                            percentage
                        )
                        VALUES ($1, $2, $3, 0, 0)
                        RETURNING student_exam_result_id
                        """,
                        upload["upload_id"],
                        student["student_id"],
                        variant["variant_id"],
                    )

                    total_score = 0.0

                    for column in question_columns:
                        selected_label = row.get(column, "").strip()
                        question_number = _question_number(column)

                        selected_answer = await _find_selected_answer(
                            db,
                            variant["variant_id"],
                            question_number,
                            selected_label,
                        )

                        if not selected_answer:
                            raise HTTPException(
                                status_code=400,
                                detail=(
                                    f"Row {row_number}: "
                                    f"Question {column} does not exist for "
                                    f"variant {variant_label}."
                                ),
                            )

                        if selected_answer["variant_answer_option_id"] is None:
                            raise HTTPException(
                                status_code=400,
                                detail=(
                                    f"Row {row_number}: "
                                    f"Answer {selected_label} is not valid for "
                                    f"{column} in variant {variant_label}."
                                ),
                            )

                        is_correct = bool(selected_answer["is_correct"])
                        marks_awarded = (
                            float(selected_answer["marks"])
                            if is_correct
                            else 0.0
                        )
                        total_score += marks_awarded

                        await db.fetchrow(
                            """
                            INSERT INTO student_question_response (
                                student_exam_result_id,
                                variant_question_id,
                                selected_variant_answer_option_id,
                                is_correct,
                                marks_awarded
                            )
                            VALUES ($1, $2, $3, $4, $5)
                            RETURNING student_question_response_id
                            """,
                            result["student_exam_result_id"],
                            selected_answer["variant_question_id"],
                            selected_answer["variant_answer_option_id"],
                            is_correct,
                            marks_awarded,
                        )

                        responses_imported += 1

                    percentage = (
                        round((total_score / total_marks) * 100, 2)
                        if total_marks
                        else 0
                    )

                    await db.fetchrow(
                        """
                        UPDATE student_exam_result
                        SET total_score = $1,
                            percentage = $2
                        WHERE student_exam_result_id = $3
                        RETURNING student_exam_result_id
                        """,
                        total_score,
                        percentage,
                        result["student_exam_result_id"],
                    )

                    students_imported += 1
        except HTTPException as exc:
            await db.fetchrow(
                """
                UPDATE result_upload
                SET status = 'failed'
                WHERE upload_id = $1
                RETURNING upload_id
                """,
                upload["upload_id"],
            )
            processing_error = exc
        else:
            processed_upload = await db.fetchrow(
                """
                UPDATE result_upload
                SET status = 'processed'
                WHERE upload_id = $1
                RETURNING status
                """,
                upload["upload_id"],
            )

    if processing_error is not None:
        raise processing_error

    if upload is None or processed_upload is None:
        raise RuntimeError("Result upload did not complete")

    return ResultImportResponse(
        exam_id=exam_id,
        upload_id=upload["upload_id"],
        file_name=file.filename,
        status=processed_upload["status"],
        students_imported=students_imported,
        responses_imported=responses_imported,
        analyze_url=f"/exams/{exam_id}/analysis",
    )


@router.get(
    "/exams/{exam_id}/uploads",
    response_model=list[ResultUploadHistoryItem],
)
async def list_result_uploads(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db: Any = Depends(get_db),
):
    await _verify_exam_owner(db, exam_id, int(current_user["sub"]))

    uploads = await db.fetch(
        """
        SELECT upload_id, file_name, status, upload_date
        FROM result_upload
        WHERE exam_id = $1
        ORDER BY upload_date DESC
        LIMIT 5
        """,
        exam_id,
    )

    return [
        ResultUploadHistoryItem(
            **{**dict(row), "upload_date": row["upload_date"].replace(tzinfo=timezone.utc)}
        )
        for row in uploads
    ]
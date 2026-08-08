"""
Question bank question routes.

This creates a reusable question, creates its answer options, and links the
question to an instructor-owned question bank.

Future compatibility:
- answer_option.default_label stores the original/default label: A, B, C, etc.
- variant_answer_option.option_label should store the shuffled label for a
  generated variant.
- variant answer keys/results should map through answer_option_id, not through
  label text.
"""

from collections import defaultdict
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import JSONResponse
from app.auth_utils import require_instructor
from app.database import get_db
from app.parsers.question_csv import parse_question_csv
from app.parsers.question_import_dispatch import (
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_QUESTION_BLOCKS,
    dispatch_non_csv_import,
    extension_of,
    parse_difficulties_field,
)
from app.schemas.questions import (
    ExamUsageEntry,
    QuestionCreate,
    QuestionImportResponse,
    QuestionImportRowError,
    QuestionImportSkipped,
    QuestionResponse,
    QuestionTagCreate,
    QuestionTagHistoryEntry,
    QuestionUpdate,
)
from app.services import question_labels
from app.services.audit_log import write_audit_log
from app.services.bank_access import can_edit_bank, can_view_bank
from app.services.question_bank_history import get_actor_email, record_field_diffs, record_history


router = APIRouter(prefix="/banks", tags=["questions"])


async def _recalculate_bank_stats(db, bank_id: int) -> None:
    """Recompute and store difficulty, topics, learning_outcomes on the question bank.

    Only non-archived questions contribute to stats.
    Topics and learning_outcomes are lowercased and trimmed before aggregation.
    """
    await db.execute(
        """
        UPDATE question_bank
        SET
            difficulty = (
                SELECT CASE
                    WHEN AVG(CASE q.difficulty
                        WHEN 'easy'   THEN 1
                        WHEN 'medium' THEN 2
                        WHEN 'hard'   THEN 3
                    END) IS NULL THEN NULL
                    WHEN AVG(CASE q.difficulty
                        WHEN 'easy'   THEN 1
                        WHEN 'medium' THEN 2
                        WHEN 'hard'   THEN 3
                    END) <= 1.5 THEN 'easy'
                    WHEN AVG(CASE q.difficulty
                        WHEN 'easy'   THEN 1
                        WHEN 'medium' THEN 2
                        WHEN 'hard'   THEN 3
                    END) <= 2.5 THEN 'medium'
                    ELSE 'hard'
                END
                FROM question q
                JOIN question_bank_question qbq ON qbq.question_id = q.question_id
                WHERE qbq.bank_id = $1
                  AND q.status != 'archived'
                  AND q.difficulty IS NOT NULL
            ),
            topics = (
                SELECT ARRAY_AGG(DISTINCT LOWER(TRIM(q.topic)))
                FROM question q
                JOIN question_bank_question qbq ON qbq.question_id = q.question_id
                WHERE qbq.bank_id = $1
                  AND q.status != 'archived'
                  AND q.topic IS NOT NULL
                  AND TRIM(q.topic) <> ''
            ),
            learning_outcomes = (
                SELECT ARRAY_AGG(DISTINCT LOWER(TRIM(q.learning_outcome)))
                FROM question q
                JOIN question_bank_question qbq ON qbq.question_id = q.question_id
                WHERE qbq.bank_id = $1
                  AND q.status != 'archived'
                  AND q.learning_outcome IS NOT NULL
                  AND TRIM(q.learning_outcome) <> ''
            )
        WHERE bank_id = $1
        """,
        bank_id,
    )


def _default_label(index: int) -> str:
    """
    Convert a zero-based option index into the default source label.

    Example:
    0 -> A
    1 -> B
    2 -> C

    The schema caps options at 26, so A-Z is enough for Feature 8.
    """
    return chr(ord("A") + index)


async def _get_owned_question(
    db,
    bank_id: int,
    question_id: int,
    instructor_id: int,
    *,
    require_mutable: bool = False,
    require_edit: bool = True,
):
    """Validate instructor -> course -> bank -> question ownership and lifecycle.

    require_edit gates on can_edit_bank (the default, for mutations);
    read-only endpoints can pass require_edit=False to gate on can_view_bank
    instead, so view/copy share holders aren't blocked from reading.
    """

    question = await db.fetchrow(
        """
        SELECT
            q.question_id,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            q.question_type,
            q.general_feedback_correct,
            q.general_feedback_incorrect,
            q.points,
            qb.status AS bank_status,
            c.status AS course_status,
            c.course_id AS course_id
        FROM question q
        JOIN question_bank_question qbq
          ON qbq.question_id = q.question_id
        JOIN question_bank qb
          ON qb.bank_id = qbq.bank_id
        JOIN course c
          ON c.course_id = qb.course_id
        WHERE qb.bank_id = $1
          AND q.question_id = $2
        """,
        bank_id,
        question_id,
    )

    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        )

    has_access = (
        await can_edit_bank(db, bank_id, instructor_id, question["course_id"])
        if require_edit
        else await can_view_bank(db, bank_id, instructor_id, course_id=question["course_id"])
    )

    if not has_access:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        )

    result = dict(question)

    if require_mutable:
        if result["course_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Questions cannot be modified under an archived course",
            )

        if result["bank_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived question banks are read-only",
            )

    return result


def _ensure_question_course_is_active(question_row) -> None:
    """Blocks management actions on a question whose parent course is archived."""
    if question_row["course_status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived courses cannot be modified",
        )


async def _get_active_owned_bank(db, bank_id: int, instructor_id: int):
    """Validate instructor -> course -> active bank parent chain."""

    bank = await db.fetchrow(
        """
        SELECT
            qb.bank_id,
            qb.status AS bank_status,
            c.status AS course_status,
            c.course_id AS course_id
        FROM question_bank qb
        JOIN course c
          ON c.course_id = qb.course_id
        WHERE qb.bank_id = $1
        """,
        bank_id,
    )

    if not bank or not await can_edit_bank(db, bank_id, instructor_id,bank["course_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question bank not found",
        )

    result = dict(bank)

    if result["course_status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Questions cannot be created under an archived course",
        )

    if result["bank_status"] != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived question banks are read-only",
        )

    return result


async def _get_question_tags(db, question_id: int) -> list[str]:
    rows = await db.fetch(
        """
        SELECT tag
        FROM question_tag
        WHERE question_id = $1
        ORDER BY tag
        """,
        question_id,
    )
    return [row["tag"] for row in rows]


async def _persist_question(
    db,
    bank_id: int,
    course_id: int | None,
    payload: QuestionCreate,
    *,
    source_meta: dict | None = None,
    instructor_id: int | None = None,
    label_names: list[str] | None = None,
) -> dict:
    """Insert a question, link it to the bank, and create answer options.

    Labels come from two sources: `payload.label_ids` (existing labels
    selected by id, the manual-creation path) and `label_names` (free-text
    names to reuse-or-create, the CSV-import path). These are assigned
    independently of the legacy `payload.topic` write below -- both systems
    are kept in sync with their own inputs until the frontend cuts over to
    labels.

    `payload.label_ids` is validated in full before anything is inserted: a
    missing or out-of-scope id raises 404, matching the dedicated assign
    endpoint's contract, instead of silently skipping it. `label_names`
    (CSV import) stays best-effort/reuse-or-create -- there's no id for a
    caller to have gotten wrong, only a name to resolve or create.
    """

    from app.schemas.questions import EXAM_ELIGIBLE_QUESTION_TYPES

    correct_indices = set(payload.correct_option_indices)
    source_meta = source_meta or {}
    question_type = payload.question_type

    resolved_selected_labels = await question_labels.resolve_labels_in_scope(
        db, payload.label_ids, course_id
    )
    if resolved_selected_labels is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not found",
        )

    question_row = await db.fetchrow(
        """
        INSERT INTO question (
            question_text,
            difficulty,
            topic,
            learning_outcome,
            status,
            question_type,
            general_feedback_correct,
            general_feedback_incorrect,
            points
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING
            question_id,
            question_text,
            difficulty,
            topic,
            learning_outcome,
            status,
            question_type,
            general_feedback_correct,
            general_feedback_incorrect,
            points
        """,
        payload.question_text,
        payload.difficulty,
        payload.topic,
        payload.learning_outcome,
        payload.status,
        question_type,
        payload.general_feedback_correct,
        payload.general_feedback_incorrect,
        payload.points,
    )

    question_id = question_row["question_id"]

    await db.execute(
        """
        INSERT INTO question_bank_question (
            bank_id,
            question_id,
            source_label,
            source_exam_name,
            source_year,
            notes
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        """,
        bank_id,
        question_id,
        source_meta.get("source_label"),
        source_meta.get("source_exam_name"),
        source_meta.get("source_year"),
        source_meta.get("notes"),
    )

    answer_option_rows = []

    if question_type in ("short_answer", "cloze"):
        for index, accepted in enumerate(payload.accepted_answers):
            answer_option_row = await db.fetchrow(
                """
                INSERT INTO answer_option (
                    question_id,
                    option_text,
                    default_label,
                    is_correct,
                    is_displayed,
                    blank_key
                )
                VALUES ($1, $2, $3, TRUE, FALSE, $4)
                RETURNING
                    answer_option_id,
                    option_text,
                    default_label,
                    is_correct,
                    is_displayed,
                    blank_key
                """,
                question_id,
                accepted.answer_text,
                _default_label(index),
                accepted.blank_key,
            )
            answer_option_rows.append(dict(answer_option_row))
    else:
        for index, answer_option in enumerate(payload.answer_options):
            answer_option_row = await db.fetchrow(
                """
                INSERT INTO answer_option (
                    question_id,
                    option_text,
                    default_label,
                    is_correct,
                    is_displayed,
                    blank_key,
                    feedback
                )
                VALUES ($1, $2, $3, $4, TRUE, NULL, $5)
                RETURNING
                    answer_option_id,
                    option_text,
                    default_label,
                    is_correct,
                    is_displayed,
                    blank_key,
                    feedback
                """,
                question_id,
                answer_option.option_text,
                _default_label(index),
                index in correct_indices,
                answer_option.feedback,
            )
            answer_option_rows.append(dict(answer_option_row))

    # Assign the already-validated selected labels (manual creation) and/or
    # reuse-or-create labels by name (CSV import, still best-effort -- a
    # blank/uncreatable name is skipped rather than failing the whole row).
    assigned_labels: list[dict] = []
    assigned_label_ids: set[int] = set()

    for label in resolved_selected_labels:
        await question_labels.assign_label(
            db,
            question_id=question_id,
            label_id=label["label_id"],
            changed_by_user_id=instructor_id,
        )
        assigned_labels.append(label)
        assigned_label_ids.add(label["label_id"])

    for name in label_names or []:
        label = await question_labels.get_or_create_label(
            db,
            course_id=course_id,
            name=name,
            created_by_user_id=instructor_id,
        )
        if label is not None and label["label_id"] not in assigned_label_ids:
            await question_labels.assign_label(
                db,
                question_id=question_id,
                label_id=label["label_id"],
                changed_by_user_id=instructor_id,
            )
            assigned_labels.append(dict(label))
            assigned_label_ids.add(label["label_id"])

    return {
        **dict(question_row),
        "bank_id": bank_id,
        "answer_options": answer_option_rows,
        "tags": [],
        "labels": assigned_labels,
        "exam_eligible": question_type in EXAM_ELIGIBLE_QUESTION_TYPES,
    }


@router.get(
    "/{bank_id}/questions",
    response_model=list[QuestionResponse],
)
async def list_questions(
    bank_id: int,
    tag: str | None = None,
    label_ids: list[int] = Query(default_factory=list),
    match: Literal["any", "all"] = "any",
    status_filter: str | None = Query(default="active", alias="status"),
    limit: int | None = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List questions in an instructor-owned question bank.

    `status` selects which questions are returned: "active" (default,
    excludes archived), "archived", or "all". Optionally filter to
    questions carrying a specific legacy tag, and/or to questions carrying
    the given label(s): `match=any` (default) returns questions with at
    least one of `label_ids`; `match=all` requires every one of them. `tag`
    and `label_ids` can be combined -- both filters, when present, must be
    satisfied. Pagination is opt-in (same pattern as exams.py::list_exams)
    so existing callers keep receiving the full array unless they
    explicitly provide `limit`.
    """

    if status_filter not in ("active", "archived", "all"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="status must be one of 'active', 'archived', 'all'",
        )

    instructor_id = int(current_user["sub"])

    bank = await db.fetchrow(
        "SELECT bank_id, course_id FROM question_bank WHERE bank_id = $1",
        bank_id,
    )

    if not bank or not await can_view_bank(db, bank_id, instructor_id, course_id=bank["course_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question bank not found",
        )

    normalized_tag = tag.strip().lower() if tag else None

    args: list = [bank_id, normalized_tag, status_filter]
    label_filter = question_labels.build_label_filter_clause(
        args, label_ids, match, course_id=bank["course_id"]
    )
    args.extend([limit, offset])
    limit_param = f"${len(args) - 1}"
    offset_param = f"${len(args)}"

    question_rows = await db.fetch(
        f"""
        SELECT
            q.question_id,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            q.question_type,
            q.general_feedback_correct,
            q.general_feedback_incorrect,
            q.points,
            COUNT(DISTINCT eq.exam_id) FILTER (
                WHERE e.exam_id IS NOT NULL
                  AND e.status <> 'archived'
                  AND eq.is_excluded = FALSE
            ) AS exam_coverage_count
        FROM question q
        JOIN question_bank_question qbq
          ON qbq.question_id = q.question_id
        LEFT JOIN exam_question eq
          ON eq.question_id = q.question_id
        LEFT JOIN exam e
          ON e.exam_id = eq.exam_id
        WHERE qbq.bank_id = $1
          AND (
              $3::text = 'all'
              OR ($3::text = 'active' AND q.status != 'archived')
              OR ($3::text = 'archived' AND q.status = 'archived')
          )
          AND (
              $2::text IS NULL
              OR EXISTS (
                  SELECT 1 FROM question_tag qt
                  WHERE qt.question_id = q.question_id AND qt.tag = $2::text
              )
          )
          AND ({label_filter})
        GROUP BY
            q.question_id,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            q.question_type,
            q.general_feedback_correct,
            q.general_feedback_incorrect,
            q.points
        ORDER BY q.question_id
        LIMIT COALESCE({limit_param}::int, 2147483647)
        OFFSET {offset_param}::int
        """,
        *args,
    )

    question_ids = [question_row["question_id"] for question_row in question_rows]
    labels_by_question = await question_labels.list_labels_for_questions(
        db, question_ids, course_id=bank["course_id"]
    )

    from app.schemas.questions import EXAM_ELIGIBLE_QUESTION_TYPES

    # Batch the per-question answer_options/tags fetches (previously 2
    # round trips per question) into 2 queries total for the whole page,
    # grouped by question_id in Python.
    answer_options_by_question: dict[int, list[dict]] = defaultdict(list)
    if question_ids:
        for row in await db.fetch(
            """
            SELECT
                question_id,
                answer_option_id,
                option_text,
                default_label,
                is_correct,
                COALESCE(is_displayed, TRUE) AS is_displayed,
                blank_key,
                feedback
            FROM answer_option
            WHERE question_id = ANY($1::int[])
            ORDER BY question_id, answer_option_id
            """,
            question_ids,
        ):
            row_dict = dict(row)
            answer_options_by_question[row_dict.pop("question_id")].append(row_dict)

    tags_by_question: dict[int, list[str]] = defaultdict(list)
    if question_ids:
        for row in await db.fetch(
            """
            SELECT question_id, tag
            FROM question_tag
            WHERE question_id = ANY($1::int[])
            ORDER BY question_id, tag
            """,
            question_ids,
        ):
            tags_by_question[row["question_id"]].append(row["tag"])

    questions = []

    for question_row in question_rows:
        question_id = question_row["question_id"]
        qtype = question_row["question_type"] or "mc"

        questions.append(
            {
                **dict(question_row),
                "question_type": qtype,
                "bank_id": bank_id,
                "answer_options": answer_options_by_question.get(question_id, []),
                "tags": tags_by_question.get(question_id, []),
                "labels": labels_by_question.get(question_id, []),
                "exam_eligible": qtype in EXAM_ELIGIBLE_QUESTION_TYPES,
            }
        )

    return questions


@router.post(
    "/{bank_id}/questions",
    response_model=QuestionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_question(
    bank_id: int,
    payload: QuestionCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Create an MCQ question inside an instructor-owned question bank.

    Required behaviour:
    - Instructor must be authenticated.
    - Question bank must exist, be active, and belong to the instructor.
    - Question must have text.
    - Question must have at least two answer options.
    - Question must have at least one correct answer option.
    - Question is linked to the bank through question_bank_question.

    This endpoint intentionally does not implement:
    - question bank creation
    - exam construction
    - variant generation
    - answer key export
    """
    instructor_id = int(current_user["sub"])

    bank = await _get_active_owned_bank(db, bank_id, instructor_id)

    async with db.transaction():
        result = await _persist_question(
            db,
            bank_id,
            bank.get("course_id"),
            payload,
            instructor_id=instructor_id,
        )

        actor_email = await get_actor_email(db, instructor_id)
        await record_history(
            db,
            bank_id=bank_id,
            entity_type="question",
            entity_id=result["question_id"],
            entity_label=payload.question_text[:255],
            action="question.create",
            changed_by_user_id=instructor_id,
            changed_by_email=actor_email,
        )

    await _recalculate_bank_stats(db, bank_id)

    await write_audit_log(
        db,
        action="question.create",
        success=True,
        actor_user_id=instructor_id,
        target_type="question",
        target_id=result["question_id"],
        target_label=f"bank:{bank_id}",
    )

    return result


@router.post(
    "/{bank_id}/questions/import",
    response_model=QuestionImportResponse,
    status_code=status.HTTP_201_CREATED,
)
async def import_questions(
    bank_id: int,
    file: UploadFile = File(...),
    difficulties: Optional[str] = Form(default=None),
    manual_format: Optional[str] = Form(default=None, alias="format"),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Import MCQ questions into an existing bank from a CSV, AIKEN, Blackboard,
    Respondus (text/.rtf/.docx) file.

    The CSV format (prompt/option_a/option_b/correct/difficulty/... columns)
    is validated strictly: any row error blocks the whole import, and nothing
    is inserted. AIKEN/Blackboard/Respondus/RTF/DOCX are parsed leniently,
    matching the /banks/import (new-bank) endpoint -- invalid question blocks
    are skipped and reported, valid ones are still imported. `difficulties`
    and `format` are only used by the non-CSV formats, which carry no
    in-file difficulty; a CSV upload ignores them.
    """
    instructor_id = int(current_user["sub"])

    bank = await _get_active_owned_bank(db, bank_id, instructor_id)

    # Cap the read itself so an oversized upload isn't fully buffered in
    # memory just to be rejected afterward. Applies regardless of format.
    content = await file.read(MAX_IMPORT_FILE_SIZE_BYTES + 1)
    if len(content) > MAX_IMPORT_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {MAX_IMPORT_FILE_SIZE_BYTES // (1024 * 1024)}MB import limit",
        )

    extension = extension_of(file.filename)

    if extension == "csv":
        rows, errors = parse_question_csv(content)

        if errors:
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content=QuestionImportResponse(added=0, errors=errors).model_dump(),
            )

        if len(rows) > MAX_IMPORT_QUESTION_BLOCKS:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"This file has {len(rows)} row(s), which exceeds the "
                    f"{MAX_IMPORT_QUESTION_BLOCKS} limit per import. Split it into smaller files."
                ),
            )

        async with db.transaction():
            for _, payload, source_meta, label_names in rows:
                await _persist_question(
                    db,
                    bank_id,
                    bank.get("course_id"),
                    payload,
                    source_meta=source_meta,
                    instructor_id=instructor_id,
                    label_names=label_names,
                )

            if rows:
                actor_email = await get_actor_email(db, instructor_id)
                await record_history(
                    db,
                    bank_id=bank_id,
                    entity_type="question",
                    action="question.import",
                    entity_label=f"added={len(rows)}",
                    changed_by_user_id=instructor_id,
                    changed_by_email=actor_email,
                )

        if rows:
            await _recalculate_bank_stats(db, bank_id)
            await write_audit_log(
                db,
                action="question.import",
                success=True,
                actor_user_id=instructor_id,
                target_type="question_bank",
                target_id=bank_id,
                details=f"added={len(rows)}",
            )

        return QuestionImportResponse(added=len(rows), errors=[])

    parsed_difficulties = parse_difficulties_field(difficulties if difficulties is not None else "{}")
    blocks, file_errors, file_warnings = dispatch_non_csv_import(
        content, extension, manual_format, parsed_difficulties
    )

    if file_errors:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content=QuestionImportResponse(added=0, errors=file_errors).model_dump(),
        )

    if len(blocks) > MAX_IMPORT_QUESTION_BLOCKS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"This file has {len(blocks)} question blocks, which exceeds the "
                f"{MAX_IMPORT_QUESTION_BLOCKS} limit per import. Split it into smaller files."
            ),
        )

    numbered_blocks = list(enumerate(blocks, start=1))
    valid_blocks = [block for _, block in numbered_blocks if block.payload is not None]
    skipped_blocks = [
        (question_number, block)
        for question_number, block in numbered_blocks
        if block.payload is None
    ]
    warned_blocks = [
        (question_number, block)
        for question_number, block in numbered_blocks
        if block.payload is not None and block.warnings
    ]

    if not valid_blocks:
        errors = [
            QuestionImportRowError(row=block.row, message="; ".join(block.issues))
            for _, block in skipped_blocks
        ]
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content=QuestionImportResponse(added=0, errors=errors).model_dump(),
        )

    async with db.transaction():
        for block in valid_blocks:
            await _persist_question(
                db,
                bank_id,
                bank.get("course_id"),
                block.payload,
                source_meta=block.source_meta,
                instructor_id=instructor_id,
            )

        actor_email = await get_actor_email(db, instructor_id)
        await record_history(
            db,
            bank_id=bank_id,
            entity_type="question",
            action="question.import",
            entity_label=f"added={len(valid_blocks)}",
            changed_by_user_id=instructor_id,
            changed_by_email=actor_email,
        )

    await _recalculate_bank_stats(db, bank_id)
    await write_audit_log(
        db,
        action="question.import",
        success=True,
        actor_user_id=instructor_id,
        target_type="question_bank",
        target_id=bank_id,
        details=f"added={len(valid_blocks)}",
    )

    return QuestionImportResponse(
        added=len(valid_blocks),
        errors=[],
        skipped=[
            QuestionImportSkipped(
                question_number=question_number,
                row=block.row,
                message="; ".join(block.issues),
            )
            for question_number, block in skipped_blocks
        ],
        warnings=[
            QuestionImportSkipped(
                question_number=question_number,
                row=block.row,
                message="; ".join(block.warnings),
            )
            for question_number, block in warned_blocks
        ],
        file_warnings=file_warnings,
    )


@router.patch(
    "/{bank_id}/questions/{question_id}",
    response_model=QuestionResponse,
)
async def update_question(
    bank_id: int,
    question_id: int,
    payload: QuestionUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Update an instructor-owned question and safely replace its options."""

    from app.schemas.questions import EXAM_ELIGIBLE_QUESTION_TYPES

    instructor_id = int(current_user["sub"])
    updates = payload.model_dump(
        exclude_unset=True,
        exclude={
            "answer_options",
            "correct_option_indices",
            "accepted_answers",
            "label_ids",
        },
    )
    replace_mc_options = "answer_options" in payload.model_fields_set
    replace_accepted = "accepted_answers" in payload.model_fields_set
    replace_options = replace_mc_options or replace_accepted
    replace_labels = "label_ids" in payload.model_fields_set

    if not updates and not replace_options and not replace_labels:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields to update",
        )

    async with db.transaction():
        question_row = await _get_owned_question(
            db,
            bank_id,
            question_id,
            instructor_id,
            require_mutable=True,
        )

        old_snapshot = dict(question_row)

        is_unarchive = (
            question_row["status"] == "archived"
            and updates == {"status": "active"}
            and not replace_options
        )

        if question_row["status"] == "archived" and not is_unarchive:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived questions cannot be modified",
            )

        _ensure_question_course_is_active(question_row)

        from app.schemas.questions import (
            validate_cloze_accepted_answers,
            validate_option_based_answers,
        )

        current_type = question_row.get("question_type") or "mc"
        effective_type = updates.get("question_type") or current_type
        type_changing = (
            "question_type" in updates and updates["question_type"] != current_type
        )

        if type_changing and not replace_options:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Changing question_type requires a complete matching answer "
                    "payload for the new type"
                ),
            )

        if replace_accepted and effective_type not in ("short_answer", "cloze"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "accepted_answers are only valid for short_answer/cloze; "
                    "set question_type when converting"
                ),
            )

        if replace_mc_options and effective_type in ("short_answer", "cloze"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "answer_options are only valid for MC/MA/TF; "
                    "set question_type when converting"
                ),
            )

        if replace_options and effective_type in ("short_answer", "cloze"):
            if not payload.accepted_answers:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="short_answer/cloze updates require accepted_answers",
                )
            # Validate against the effective stored type even when PATCH omits
            # question_type (schema only sees None and would skip cloze rules).
            try:
                if effective_type == "cloze":
                    validate_cloze_accepted_answers(payload.accepted_answers)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=str(exc),
                ) from exc

        if replace_options and effective_type not in ("short_answer", "cloze"):
            if not payload.answer_options or payload.correct_option_indices is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "MC/MA/TF updates require answer_options and "
                        "correct_option_indices"
                    ),
                )
            try:
                validate_option_based_answers(
                    effective_type,
                    payload.answer_options,
                    payload.correct_option_indices,
                )
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=str(exc),
                ) from exc

        changes_exam_content = (
            replace_options
            or "question_text" in updates
            or "question_type" in updates
        )

        if changes_exam_content:
            is_used = await db.fetchval(
                """
                SELECT EXISTS (
                    SELECT 1
                    FROM exam_question
                    WHERE question_id = $1
                )
                """,
                question_id,
            )

            if is_used:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "Question text and answer options cannot be changed "
                        "after a question is used in an exam"
                    ),
                )

        old_option_rows = None
        if replace_options:
            old_option_rows = await db.fetch(
                "SELECT option_text, is_correct FROM answer_option WHERE question_id = $1 ORDER BY answer_option_id",
                question_id,
            )

            await db.execute(
                "DELETE FROM answer_option WHERE question_id = $1",
                question_id,
            )

            if effective_type in ("short_answer", "cloze"):
                for index, accepted in enumerate(payload.accepted_answers or []):
                    await db.execute(
                        """
                        INSERT INTO answer_option (
                            question_id,
                            option_text,
                            default_label,
                            is_correct,
                            is_displayed,
                            blank_key
                        )
                        VALUES ($1, $2, $3, TRUE, FALSE, $4)
                        """,
                        question_id,
                        accepted.answer_text,
                        _default_label(index),
                        accepted.blank_key,
                    )
            else:
                correct_indices = set(payload.correct_option_indices or [])

                for index, answer_option in enumerate(payload.answer_options or []):
                    await db.execute(
                        """
                        INSERT INTO answer_option (
                            question_id,
                            option_text,
                            default_label,
                            is_correct,
                            is_displayed,
                            blank_key,
                            feedback
                        )
                        VALUES ($1, $2, $3, $4, TRUE, NULL, $5)
                        """,
                        question_id,
                        answer_option.option_text,
                        _default_label(index),
                        index in correct_indices,
                        answer_option.feedback,
                    )

        if updates:
            set_parts = [
                f"{field} = ${index + 2}"
                for index, field in enumerate(updates)
            ]
            updated_row = await db.fetchrow(
                f"""
                UPDATE question
                SET {", ".join(set_parts)}
                WHERE question_id = $1
                RETURNING
                    question_id,
                    question_text,
                    difficulty,
                    topic,
                    learning_outcome,
                    status,
                    question_type,
                    general_feedback_correct,
                    general_feedback_incorrect,
                    points
                """,
                question_id,
                *updates.values(),
            )
            # Merge rather than replace: this UPDATE only returns the columns
            # it can set, but question_row also carries course_id/bank_status/
            # course_status from _get_owned_question that later code (the
            # label-scope check below) still needs.
            question_row = {**question_row, **dict(updated_row)}

        # Fired for either kind of change -- a request that only replaces
        # answer_options (no question_text/difficulty/... change) must still
        # be recorded, not just ones that touch the `question` row's own
        # columns.
        actor_email = await get_actor_email(db, instructor_id) if (updates or replace_options) else None
        entity_label = question_row.get("question_text", "")[:255]

        if updates:
            await record_field_diffs(
                db,
                bank_id=bank_id,
                entity_type="question",
                entity_id=question_id,
                entity_label=entity_label,
                action="question.update",
                old_row=old_snapshot,
                new_row=question_row,
                fields=["question_text", "difficulty", "topic", "learning_outcome", "status", "question_type"],
                changed_by_user_id=instructor_id,
                changed_by_email=actor_email,
            )

        if replace_options:
            if effective_type in ("short_answer", "cloze"):
                option_field_name = "accepted_answers"
                old_options_summary = "; ".join(
                    row["option_text"] for row in old_option_rows
                ) if old_option_rows else None
                new_options_summary = "; ".join(
                    accepted.answer_text for accepted in (payload.accepted_answers or [])
                ) or None
            else:
                option_field_name = "answer_options"
                new_correct_indices = set(payload.correct_option_indices or [])
                old_options_summary = "; ".join(
                    f"{'✓' if row['is_correct'] else ''}{row['option_text']}" for row in old_option_rows
                ) if old_option_rows else None
                new_options_summary = "; ".join(
                    f"{'✓' if index in new_correct_indices else ''}{option.option_text}"
                    for index, option in enumerate(payload.answer_options or [])
                ) or None

            await record_history(
                db,
                bank_id=bank_id,
                entity_type="question",
                entity_id=question_id,
                entity_label=entity_label,
                action="question.update",
                field_name=option_field_name,
                old_value=old_options_summary,
                new_value=new_options_summary,
                changed_by_user_id=instructor_id,
                changed_by_email=actor_email,
            )

        answer_option_rows = await db.fetch(
            """
            SELECT
                answer_option_id,
                option_text,
                default_label,
                is_correct,
                COALESCE(is_displayed, TRUE) AS is_displayed,
                blank_key,
                feedback
            FROM answer_option
            WHERE question_id = $1
            ORDER BY answer_option_id
            """,
            question_id,
        )

        if replace_labels:
            # Validate the complete requested set before touching any
            # assignment: an invalid/out-of-scope id must reject the whole
            # replacement (matching the dedicated assign endpoint's 404
            # contract), not remove already-correct labels and then silently
            # skip the bad id, which would leave the question with fewer
            # labels than either the old or the new requested state.
            resolved_requested_labels = await question_labels.resolve_labels_in_scope(
                db, payload.label_ids or [], question_row["course_id"]
            )
            if resolved_requested_labels is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Label not found",
                )

            # Scoped to the viewing course (+ global): a question shared with
            # another course's bank may carry that course's label too, but
            # this replacement must never see or touch an assignment outside
            # the course this request was authorized against.
            current_label_ids = {
                label["label_id"]
                for label in await question_labels.list_question_labels(
                    db, question_id, course_id=question_row["course_id"]
                )
            }
            requested_label_ids = {label["label_id"] for label in resolved_requested_labels}

            for label_id in current_label_ids - requested_label_ids:
                await question_labels.remove_label(
                    db,
                    question_id=question_id,
                    label_id=label_id,
                    changed_by_user_id=instructor_id,
                )

            for label_id in requested_label_ids - current_label_ids:
                await question_labels.assign_label(
                    db,
                    question_id=question_id,
                    label_id=label_id,
                    changed_by_user_id=instructor_id,
                )

    if replace_options or replace_labels or (
        updates
        and {
            "difficulty",
            "topic",
            "learning_outcome",
            "status",
            "question_type",
        }.intersection(updates)
    ):
        await _recalculate_bank_stats(db, bank_id)

    if is_unarchive:
        await write_audit_log(
            db,
            action="question.unarchive",
            success=True,
            actor_user_id=instructor_id,
            target_type="question",
            target_id=question_id,
            target_label=f"bank:{bank_id}",
        )

    tags = await _get_question_tags(db, question_id)
    labels = await question_labels.list_question_labels(
        db, question_id, course_id=question_row["course_id"]
    )

    await write_audit_log(
        db,
        action="question.update",
        success=True,
        actor_user_id=instructor_id,
        target_type="question",
        target_id=question_id,
        target_label=f"bank:{bank_id}",
    )

    qtype = question_row.get("question_type") or "mc"
    return {
        **dict(question_row),
        "question_type": qtype,
        "bank_id": bank_id,
        "answer_options": [dict(row) for row in answer_option_rows],
        "labels": labels,
        "tags": tags,
        "exam_eligible": qtype in EXAM_ELIGIBLE_QUESTION_TYPES,
    }


@router.delete(
    "/{bank_id}/questions/{question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def archive_question(
    bank_id: int,
    question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Archive an instructor-owned question without deleting its history."""

    instructor_id = int(current_user["sub"])

    question_row = await _get_owned_question(
        db,
        bank_id,
        question_id,
        instructor_id,
        require_mutable=True,
    )
    _ensure_question_course_is_active(question_row)

    async with db.transaction():
        await db.execute(
            """
            UPDATE question
            SET status = 'archived'
            WHERE question_id = $1
            """,
            question_id,
        )

        actor_email = await get_actor_email(db, instructor_id)
        await record_history(
            db,
            bank_id=bank_id,
            entity_type="question",
            entity_id=question_id,
            entity_label=question_row.get("question_text", "")[:255],
            action="question.archive",
            field_name="status",
            old_value=question_row["status"],
            new_value="archived",
            changed_by_user_id=instructor_id,
            changed_by_email=actor_email,
        )

    await write_audit_log(
        db,
        action="question.archive",
        success=True,
        actor_user_id=instructor_id,
        target_type="question",
        target_id=question_id,
        target_label=f"bank:{bank_id}",
    )

    await _recalculate_bank_stats(db, bank_id)


@router.post(
    "/{bank_id}/questions/{question_id}/tags",
    response_model=list[str],
    status_code=status.HTTP_201_CREATED,
)
async def add_question_tag(
    bank_id: int,
    question_id: int,
    payload: QuestionTagCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Add a tag to a question, recording the change in the tag history."""

    instructor_id = int(current_user["sub"])

    await _get_owned_question(
        db,
        bank_id,
        question_id,
        instructor_id,
        require_mutable=True,
    )

    inserted = await db.fetchrow(
        """
        INSERT INTO question_tag (question_id, tag)
        VALUES ($1, $2)
        ON CONFLICT (question_id, tag) DO NOTHING
        RETURNING question_tag_id
        """,
        question_id,
        payload.tag,
    )

    if inserted is not None:
        await db.execute(
            """
            INSERT INTO question_tag_history (
                question_id, tag, action, changed_by_user_id
            )
            VALUES ($1, $2, 'added', $3)
            """,
            question_id,
            payload.tag,
            instructor_id,
        )

        await write_audit_log(
            db,
            action="question.tag.add",
            success=True,
            actor_user_id=instructor_id,
            target_type="question",
            target_id=question_id,
            target_label=payload.tag,
        )

    return await _get_question_tags(db, question_id)


@router.delete(
    "/{bank_id}/questions/{question_id}/tags/{tag}",
    response_model=list[str],
)
async def remove_question_tag(
    bank_id: int,
    question_id: int,
    tag: str,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Remove a tag from a question, recording the change in the tag history."""

    instructor_id = int(current_user["sub"])
    normalized_tag = tag.strip().lower()

    await _get_owned_question(
        db,
        bank_id,
        question_id,
        instructor_id,
        require_mutable=True,
    )

    deleted = await db.fetchrow(
        """
        DELETE FROM question_tag
        WHERE question_id = $1 AND tag = $2
        RETURNING question_tag_id
        """,
        question_id,
        normalized_tag,
    )

    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tag not found on this question",
        )

    await db.execute(
        """
        INSERT INTO question_tag_history (
            question_id, tag, action, changed_by_user_id
        )
        VALUES ($1, $2, 'removed', $3)
        """,
        question_id,
        normalized_tag,
        instructor_id,
    )

    await write_audit_log(
        db,
        action="question.tag.remove",
        success=True,
        actor_user_id=instructor_id,
        target_type="question",
        target_id=question_id,
        target_label=normalized_tag,
    )

    return await _get_question_tags(db, question_id)


@router.get(
    "/{bank_id}/questions/{question_id}/tags/history",
    response_model=list[QuestionTagHistoryEntry],
)
async def get_question_tag_history(
    bank_id: int,
    question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Return the full add/remove history for a question's tags, newest first."""

    instructor_id = int(current_user["sub"])

    await _get_owned_question(db, bank_id, question_id, instructor_id, require_edit=False)

    rows = await db.fetch(
        """
        SELECT tag, action, changed_by_user_id, changed_at
        FROM question_tag_history
        WHERE question_id = $1
        ORDER BY changed_at DESC, question_tag_history_id DESC
        """,
        question_id,
    )

    return [dict(row) for row in rows]


@router.get(
    "/{bank_id}/questions/{question_id}/exam-usage",
    response_model=list[ExamUsageEntry],
)
async def get_question_exam_usage(
    bank_id: int,
    question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List the exams this question has been placed on, newest first.

    Excludes archived exams and exclusions from an exam's question pool, same
    as the exam_coverage_count in list_questions. Correctness is aggregated
    across all variants of an exam and is only meaningful once results have
    been uploaded -- correct_percentage is null when response_count is 0.

    A question's bank can be shared into a course the caller has no
    membership in (view/edit is a bank-level grant, not a course-level one),
    so exam rows are additionally filtered to courses the caller can access
    -- otherwise a bank share alone would expose another course's exam
    metadata and student-performance analytics.
    """

    instructor_id = int(current_user["sub"])

    await _get_owned_question(db, bank_id, question_id, instructor_id, require_edit=False)

    rows = await db.fetch(
        """
        SELECT
            e.exam_id,
            e.exam_title,
            e.exam_date,
            co.term,
            co.year,
            c.course_code,
            c.course_name,
            eq.marks,
            eq.is_mandatory,
            COALESCE(stats.response_count, 0) AS response_count,
            stats.correct_count
        FROM exam_question eq
        JOIN exam e
          ON e.exam_id = eq.exam_id
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN course c
          ON c.course_id = co.course_id
        LEFT JOIN LATERAL (
            SELECT
                COUNT(*) AS response_count,
                COUNT(*) FILTER (WHERE sqr.is_correct) AS correct_count
            FROM variant_question vq
            JOIN student_question_response sqr
              ON sqr.variant_question_id = vq.variant_question_id
            WHERE vq.exam_question_id = eq.exam_question_id
        ) stats ON TRUE
        WHERE eq.question_id = $1
          AND eq.is_excluded = FALSE
          AND e.status <> 'archived'
          AND user_can_access_course(c.course_id, $2)
        ORDER BY e.exam_date DESC NULLS LAST, e.exam_id DESC
        """,
        question_id,
        instructor_id,
    )

    return [
        {
            "exam_id": row["exam_id"],
            "exam_title": row["exam_title"],
            "exam_date": row["exam_date"],
            "term": row["term"],
            "year": row["year"],
            "course_code": row["course_code"],
            "course_name": row["course_name"],
            "marks": float(row["marks"]),
            "is_mandatory": row["is_mandatory"],
            "response_count": row["response_count"],
            "correct_percentage": (
                round(row["correct_count"] / row["response_count"] * 100, 1)
                if row["response_count"]
                else None
            ),
        }
        for row in rows
    ]

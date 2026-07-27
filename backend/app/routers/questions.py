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

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import JSONResponse
from app.auth_utils import require_instructor
from app.database import get_db
from app.parsers.question_csv import parse_question_csv
from app.schemas.questions import (
    QuestionCreate,
    QuestionImportResponse,
    QuestionImportRowError,
    QuestionResponse,
    QuestionTagCreate,
    QuestionTagHistoryEntry,
    QuestionUpdate,
)
from app.services.audit_log import write_audit_log
from app.services.bank_access import can_edit_bank, can_view_bank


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
            qb.status AS bank_status,
            c.status AS course_status,
            c.course_id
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
            c.course_id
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
    payload: QuestionCreate,
    *,
    source_meta: dict | None = None,
) -> dict:
    """Insert a question, link it to the bank, and create answer options."""

    from app.schemas.questions import EXAM_ELIGIBLE_QUESTION_TYPES

    correct_indices = set(payload.correct_option_indices)
    source_meta = source_meta or {}
    question_type = payload.question_type

    question_row = await db.fetchrow(
        """
        INSERT INTO question (
            question_text,
            difficulty,
            topic,
            learning_outcome,
            status,
            question_type
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING
            question_id,
            question_text,
            difficulty,
            topic,
            learning_outcome,
            status,
            question_type
        """,
        payload.question_text,
        payload.difficulty,
        payload.topic,
        payload.learning_outcome,
        payload.status,
        question_type,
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
                    blank_key
                )
                VALUES ($1, $2, $3, $4, TRUE, NULL)
                RETURNING
                    answer_option_id,
                    option_text,
                    default_label,
                    is_correct,
                    is_displayed,
                    blank_key
                """,
                question_id,
                answer_option.option_text,
                _default_label(index),
                index in correct_indices,
            )
            answer_option_rows.append(dict(answer_option_row))

    return {
        **dict(question_row),
        "bank_id": bank_id,
        "answer_options": answer_option_rows,
        "tags": [],
        "exam_eligible": question_type in EXAM_ELIGIBLE_QUESTION_TYPES,
    }


@router.get(
    "/{bank_id}/questions",
    response_model=list[QuestionResponse],
)
async def list_questions(
    bank_id: int,
    tag: str | None = None,
    status_filter: str | None = Query(default="active", alias="status"),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List questions in an instructor-owned question bank.

    `status` selects which questions are returned: "active" (default,
    excludes archived), "archived", or "all". Optionally filter to
    questions carrying a specific tag.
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

    question_rows = await db.fetch(
        """
        SELECT
            q.question_id,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            q.question_type,
            COUNT(DISTINCT eq.exam_id) FILTER (
                WHERE e.exam_id IS NOT NULL AND e.status <> 'archived'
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
        GROUP BY
            q.question_id,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            q.question_type
        ORDER BY q.question_id
        """,
        bank_id,
        normalized_tag,
        status_filter,
    )

    from app.schemas.questions import EXAM_ELIGIBLE_QUESTION_TYPES

    questions = []

    for question_row in question_rows:
        answer_option_rows = await db.fetch(
            """
            SELECT
                answer_option_id,
                option_text,
                default_label,
                is_correct,
                COALESCE(is_displayed, TRUE) AS is_displayed,
                blank_key
            FROM answer_option
            WHERE question_id = $1
            ORDER BY answer_option_id
            """,
            question_row["question_id"],
        )
        tags = await _get_question_tags(db, question_row["question_id"])
        qtype = question_row["question_type"] or "mc"

        questions.append(
            {
                **dict(question_row),
                "question_type": qtype,
                "bank_id": bank_id,
                "answer_options": [
                    dict(row) for row in answer_option_rows
                ],
                "tags": tags,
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

    await _get_active_owned_bank(db, bank_id, instructor_id)

    async with db.transaction():
        result = await _persist_question(db, bank_id, payload)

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
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Import MCQ questions from a CSV file.

    Validates every row/question before inserting. On any error, nothing is imported.
    """
    instructor_id = int(current_user["sub"])

    await _get_active_owned_bank(db, bank_id, instructor_id)

    content = await file.read()
    filename = (file.filename or "").lower()

    if filename.endswith(".csv"):
        rows, errors = parse_question_csv(content)
    else:
        rows = []
        errors = [
            QuestionImportRowError(
                row=1,
                message="Unsupported import format. Upload a CSV file.",
            )
        ]

    if errors:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content=QuestionImportResponse(added=0, errors=errors).model_dump(),
        )

    async with db.transaction():
        for _, payload, source_meta in rows:
            await _persist_question(db, bank_id, payload, source_meta=source_meta)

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
        exclude={"answer_options", "correct_option_indices", "accepted_answers"},
    )
    replace_mc_options = "answer_options" in payload.model_fields_set
    replace_accepted = "accepted_answers" in payload.model_fields_set
    replace_options = replace_mc_options or replace_accepted

    if not updates and not replace_options:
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

        if replace_options and effective_type not in ("short_answer", "cloze"):
            if not payload.answer_options or payload.correct_option_indices is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "MC/MA/TF updates require answer_options and "
                        "correct_option_indices"
                    ),
                )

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

        if replace_options:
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
                            blank_key
                        )
                        VALUES ($1, $2, $3, $4, TRUE, NULL)
                        """,
                        question_id,
                        answer_option.option_text,
                        _default_label(index),
                        index in correct_indices,
                    )

        if updates:
            set_parts = [
                f"{field} = ${index + 2}"
                for index, field in enumerate(updates)
            ]
            question_row = await db.fetchrow(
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
                    question_type
                """,
                question_id,
                *updates.values(),
            )

        answer_option_rows = await db.fetch(
            """
            SELECT
                answer_option_id,
                option_text,
                default_label,
                is_correct,
                COALESCE(is_displayed, TRUE) AS is_displayed,
                blank_key
            FROM answer_option
            WHERE question_id = $1
            ORDER BY answer_option_id
            """,
            question_id,
        )

    if replace_options or (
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

    await db.execute(
        """
        UPDATE question
        SET status = 'archived'
        WHERE question_id = $1
        """,
        question_id,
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
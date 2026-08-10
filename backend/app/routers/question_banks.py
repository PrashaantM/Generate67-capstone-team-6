from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse

from app.auth_utils import require_instructor
from app.name_validation import MAX_DISPLAY_NAME_LENGTH, validate_display_name
from app.routers.questions import _persist_question, _recalculate_bank_stats
from app.services.bank_access import (
    can_copy_bank,
    can_delete_bank,
    can_edit_bank,
    can_manage_bank_shares,
    can_view_bank,
    get_bank_access_summary,
)
from app.parsers.question_respondus_csv import parse_question_respondus_csv
from app.parsers.question_import_dispatch import (
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_QUESTION_BLOCKS,
    dispatch_non_csv_import,
    extension_of as _extension_of,
    parse_difficulties_field as _parse_difficulties_field,
    parse_skip_positions_field,
)

from app.schemas.question_banks import (
    QuestionBankCreate,
    QuestionBankDetailResponse,
    QuestionBankDuplicateRequest,
    QuestionBankHistoryEntry,
    QuestionBankImportResponse,
    QuestionBankImportSkipped,
    QuestionBankResponse,
    QuestionBankQuestionCreate,
    QuestionBankQuestionResponse,
    QuestionBankUpdate,
    QuestionBankMeta,
    QuestionBankUpdateStatus,
)
from app.schemas.questions import QuestionImportResponse, QuestionImportRowError
from app.database import get_db
from app.services.audit_log import write_audit_log
from app.services.question_bank_history import get_actor_email, record_field_diffs, record_history

router = APIRouter(prefix="/banks", tags=["questions"])

# MAX_IMPORT_FILE_SIZE_BYTES / MAX_IMPORT_QUESTION_BLOCKS come from the
# question_import_dispatch import above — question_import_dispatch.py is
# the single backend source of truth (mirrored in
# frontend/src/utils/aikenParser.js). Do not redefine them locally here;
# that used to shadow the import with an identical-but-separate copy,
# which is exactly the kind of drift a single source of truth prevents.

# Mirrors question_bank.bank_name VARCHAR(200) in
# infrastructure/database/init/04_question_bank.sql.
QUESTION_BANK_NAME_MAX_LENGTH = MAX_DISPLAY_NAME_LENGTH


async def verify_course_owner(
    db,
    course_id: int,
    user_id: int,
    *,
    require_active: bool = False,
    for_update: bool = False,
) -> dict:
    """
    Validate course ownership without disclosing another instructor's course.

    Archived courses remain readable, but child mutations cannot continue
    beneath them.
    """
    owner = await db.fetchrow(
        f"""
        SELECT course_id, created_by_user_id, status
        FROM course
        WHERE course_id = $1
          AND user_can_access_course(course_id, $2)
        {"FOR UPDATE" if for_update else ""}
        """,
        course_id,
        user_id,
    )

    if not owner:
        raise HTTPException(status_code=404, detail="Course not found")

    result = dict(owner)

    if require_active and result["status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Question banks cannot be modified under an archived course",
        )

    return result


async def _enrich_bank_response(db, bank: dict, user_id: int) -> dict:
    """Attach access flags and share_count for QuestionBankResponse consumers."""
    access = await get_bank_access_summary(db, bank["bank_id"], user_id, bank["course_id"])
    share_count = await db.fetchval(
        "SELECT COUNT(*)::int FROM question_bank_share WHERE bank_id = $1",
        bank["bank_id"],
    )
    return {
        **bank,
        **access,
        "share_count": share_count or 0,
    }


async def ensure_question_bank_name_is_unique(
    db,
    course_id: int,
    user_id: int,
    bank_name: str,
    bank_id: int | None = None,
) -> None:
    if bank_id is None:
        existing = await db.fetchrow(
            """
            SELECT bank_id
            FROM question_bank
            WHERE course_id = $1
              AND LOWER(TRIM(bank_name)) = LOWER(TRIM($2))
              AND status != 'archived'
            """,
            course_id,
            bank_name,
        )
    else:
        existing = await db.fetchrow(
            """
            SELECT bank_id
            FROM question_bank
            WHERE course_id = $1
              AND LOWER(TRIM(bank_name)) = LOWER(TRIM($2))
              AND bank_id != $3
              AND status != 'archived'
            """,
            course_id,
            bank_name,
            bank_id,
        )

    if existing:
        raise HTTPException(
            status_code=409,
            detail="A question bank with this name already exists for this course",
        )


# Create question bank with Course_id
@router.post("", response_model=QuestionBankResponse, status_code=201)
async def create_question_bank(
    question_bank: QuestionBankCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = int(current_user["sub"])
    await verify_course_owner(
        db,
        question_bank.course_id,
        user_id,
        require_active=True,
    )

    await ensure_question_bank_name_is_unique(
        db,
        question_bank.course_id,
        user_id,
        question_bank.bank_name,
    )

    async with db.transaction():
        row = await db.fetchrow(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, description, status)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING bank_id, course_id, created_by_user_id, bank_name, description, status,
                      difficulty, topics, learning_outcomes;
            """,
            question_bank.course_id,
            user_id,
            question_bank.bank_name,
            question_bank.description,
            question_bank.status,
        )

        actor_email = await get_actor_email(db, user_id)
        await record_history(
            db,
            bank_id=row["bank_id"],
            entity_type="bank",
            action="bank.create",
            new_value=row["bank_name"],
            changed_by_user_id=user_id,
            changed_by_email=actor_email,
        )

    await write_audit_log(
        db,
        action="question_bank.create",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=row["bank_id"],
        target_label=row["bank_name"],
    )

    return await _enrich_bank_response(db, dict(row), user_id)


@router.get("/detail/{bank_id}", response_model=QuestionBankDetailResponse)
async def get_question_bank(
    bank_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = int(current_user["sub"])

    row = await db.fetchrow(
        """
        SELECT qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
               qb.status, qb.difficulty, qb.topics, qb.learning_outcomes,
               c.course_name, c.course_code,
               COUNT(qbq.question_bank_question_id) FILTER (
                   WHERE q.status != 'archived'
               ) AS question_count
        FROM question_bank qb
            INNER JOIN course c ON c.course_id = qb.course_id
            LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
            LEFT JOIN question q ON q.question_id = qbq.question_id
        WHERE qb.bank_id = $1
        GROUP BY qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
                 qb.status, qb.difficulty, qb.topics, qb.learning_outcomes, c.course_name,
                 c.course_code
        """,
        bank_id,
    )

    if not row:
        raise HTTPException(status_code=404, detail="Question bank not found")

    access = await get_bank_access_summary(db, bank_id, user_id, row["course_id"])
    if not access["can_view"]:
        raise HTTPException(status_code=404, detail="Question bank not found")

    return {
        **dict(row),
        "can_edit": access["can_edit"],
        "can_copy": access["can_copy"],
        "can_manage_shares": access["can_manage_shares"],
        "can_delete_bank": access["can_delete_bank"],
    }


def _build_copy_name(base_name: str, suffix: int) -> str:
    """Build a "Copy of X" / "Copy of X (n)" name that fits bank_name's VARCHAR(200).

    base_name is truncated (not the prefix/suffix) so the result never
    exceeds the column limit, even for an already-200-char source name.
    """

    prefix = "Copy of "
    suffix_str = f" ({suffix})" if suffix > 1 else ""
    available = QUESTION_BANK_NAME_MAX_LENGTH - len(prefix) - len(suffix_str)
    return f"{prefix}{base_name[:available]}{suffix_str}"


async def _unique_copy_name(db, course_id: int, base_name: str) -> str:
    """Build a "Copy of X" name, appending "(2)", "(3)", ... on collision."""

    suffix = 1
    while True:
        candidate = _build_copy_name(base_name, suffix)
        existing = await db.fetchval(
            """
            SELECT 1 FROM question_bank
            WHERE course_id = $1
              AND LOWER(TRIM(bank_name)) = LOWER(TRIM($2))
              AND status != 'archived'
            """,
            course_id,
            candidate,
        )
        if not existing:
            return candidate
        suffix += 1


_INSERT_DUPLICATED_QUESTION_SQL = """
    INSERT INTO question (
        question_text, difficulty, topic, learning_outcome, status, question_type
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING question_id
"""

_INSERT_DUPLICATED_ANSWER_OPTIONS_SQL = """
    INSERT INTO answer_option (
        question_id, option_text, default_label, is_correct, is_displayed, blank_key
    )
    SELECT question_id, option_text, default_label, is_correct, is_displayed, blank_key
    FROM UNNEST(
        $1::int[], $2::text[], $3::varchar[], $4::bool[], $5::bool[], $6::varchar[]
    ) AS t(question_id, option_text, default_label, is_correct, is_displayed, blank_key)
"""

_INSERT_DUPLICATED_QUESTION_BANK_QUESTIONS_SQL = """
    INSERT INTO question_bank_question (
        bank_id, question_id, source_label, source_exam_name, source_year, notes
    )
    SELECT $1, question_id, source_label, source_exam_name, source_year, notes
    FROM UNNEST(
        $2::int[], $3::varchar[], $4::varchar[], $5::int[], $6::text[]
    ) AS t(question_id, source_label, source_exam_name, source_year, notes)
"""

_INSERT_DUPLICATED_QUESTION_TAGS_SQL = """
    INSERT INTO question_tag (question_id, tag)
    SELECT question_id, tag
    FROM UNNEST($1::int[], $2::varchar[]) AS t(question_id, tag)
"""


@router.post("/{bank_id}/duplicate", response_model=QuestionBankResponse, status_code=201)
async def duplicate_question_bank(
    bank_id: int,
    payload: QuestionBankDuplicateRequest,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Deep-copy a bank the caller created into another course they can manage.

    Copies every question, answer option, and tag regardless of status so
    the new bank is a full, independent snapshot of the source (FR3.9).
    """

    user_id = int(current_user["sub"])

    source_bank = await db.fetchrow(
        """
        SELECT bank_id, course_id, created_by_user_id, bank_name, description
        FROM question_bank
        WHERE bank_id = $1
        """,
        bank_id,
    )

    if not source_bank:
        raise HTTPException(status_code=404, detail="Question bank not found")

    if not await can_copy_bank(db, bank_id, user_id, source_bank["course_id"]):
        raise HTTPException(status_code=404, detail="Question bank not found")

    # Return value unused -- called for its ownership/active-course check
    # side effect (raises 404/409) before the copy proceeds.
    _ = await verify_course_owner(
        db,
        payload.target_course_id,
        user_id,
        require_active=True,
    )

    if payload.target_course_id == source_bank["course_id"]:
        raise HTTPException(
            status_code=409,
            detail="Choose a different course to copy this bank into",
        )

    question_count = await db.fetchval(
        "SELECT COUNT(*) FROM question_bank_question WHERE bank_id = $1",
        bank_id,
    )

    if not question_count:
        raise HTTPException(
            status_code=409,
            detail="Cannot copy a question bank with no questions",
        )

    if payload.new_name is not None:
        await ensure_question_bank_name_is_unique(
            db,
            payload.target_course_id,
            user_id,
            payload.new_name,
        )
        new_name = payload.new_name
    else:
        new_name = await _unique_copy_name(
            db, payload.target_course_id, source_bank["bank_name"]
        )

    async with db.transaction():
        new_bank = await db.fetchrow(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, description, status)
            VALUES ($1, $2, $3, $4, 'active')
            RETURNING bank_id, course_id, created_by_user_id, bank_name, description,
                      status, difficulty, topics, learning_outcomes
            """,
            payload.target_course_id,
            user_id,
            new_name,
            source_bank["description"],
        )

        source_questions = await db.fetch(
            """
            SELECT
                qbq.source_label, qbq.source_exam_name, qbq.source_year, qbq.notes,
                q.question_id, q.question_text, q.difficulty, q.topic,
                q.learning_outcome, q.status, q.question_type
            FROM question_bank_question qbq
            JOIN question q ON q.question_id = qbq.question_id
            WHERE qbq.bank_id = $1
            ORDER BY qbq.question_bank_question_id
            """,
            bank_id,
        )

        # Fetch all options/tags for the whole bank up front with two
        # ANY($1)-scoped queries instead of one per source question, then
        # batch-insert answer_option/question_bank_question/question_tag in
        # three UNNEST statements once old_to_new_question_id is known.
        #
        # The `question` table itself is inserted one row at a time (not
        # batched via UNNEST) because there is no column, or combination of
        # columns, guaranteed unique per source question within one batch
        # (question_text/difficulty/topic/etc. can legitimately repeat, e.g.
        # a bank with two near-identical questions) to correlate RETURNING
        # rows back to the source row that produced them: PostgreSQL does
        # not guarantee INSERT ... SELECT ... FROM UNNEST ... RETURNING
        # preserves source-array order, so pairing new_question_rows[i] with
        # source_question_ids[i] by position could silently attach the
        # wrong answer options/tags/source metadata to a duplicated
        # question. A single-row INSERT ... RETURNING makes that row's
        # identity unambiguous.
        # source_questions is non-empty here — question_count was already
        # checked above before the transaction started.
        source_question_ids = [
            source_question["question_id"] for source_question in source_questions
        ]

        source_options = await db.fetch(
            """
            SELECT
                question_id,
                option_text,
                default_label,
                is_correct,
                COALESCE(is_displayed, TRUE) AS is_displayed,
                blank_key
            FROM answer_option
            WHERE question_id = ANY($1::int[])
            ORDER BY question_id, answer_option_id
            """,
            source_question_ids,
        )

        source_tags = await db.fetch(
            """
            SELECT question_id, tag
            FROM question_tag
            WHERE question_id = ANY($1::int[])
            ORDER BY question_id, question_tag_id
            """,
            source_question_ids,
        )

        old_to_new_question_id: dict[int, int] = {}
        for source_question in source_questions:
            new_question_row = await db.fetchrow(
                _INSERT_DUPLICATED_QUESTION_SQL,
                source_question["question_text"],
                source_question["difficulty"],
                source_question["topic"],
                source_question["learning_outcome"],
                source_question["status"],
                source_question["question_type"] or "mc",
            )
            old_to_new_question_id[source_question["question_id"]] = (
                new_question_row["question_id"]
            )

        if source_options:
            await db.execute(
                _INSERT_DUPLICATED_ANSWER_OPTIONS_SQL,
                [old_to_new_question_id[o["question_id"]] for o in source_options],
                [o["option_text"] for o in source_options],
                [o["default_label"] for o in source_options],
                [o["is_correct"] for o in source_options],
                [o["is_displayed"] for o in source_options],
                [o["blank_key"] for o in source_options],
            )

        await db.execute(
            _INSERT_DUPLICATED_QUESTION_BANK_QUESTIONS_SQL,
            new_bank["bank_id"],
            [old_to_new_question_id[sq["question_id"]] for sq in source_questions],
            [sq["source_label"] for sq in source_questions],
            [sq["source_exam_name"] for sq in source_questions],
            [sq["source_year"] for sq in source_questions],
            [sq["notes"] for sq in source_questions],
        )

        if source_tags:
            await db.execute(
                _INSERT_DUPLICATED_QUESTION_TAGS_SQL,
                [old_to_new_question_id[t["question_id"]] for t in source_tags],
                [t["tag"] for t in source_tags],
            )

        actor_email = await get_actor_email(db, user_id)
        await record_history(
            db,
            bank_id=new_bank["bank_id"],
            entity_type="bank",
            action="bank.duplicate",
            entity_label=source_bank["bank_name"],
            new_value=new_bank["bank_name"],
            changed_by_user_id=user_id,
            changed_by_email=actor_email,
        )

    await _recalculate_bank_stats(db, new_bank["bank_id"])

    refreshed = await db.fetchrow(
        """
        SELECT bank_id, course_id, created_by_user_id, bank_name, description,
               status, difficulty, topics, learning_outcomes
        FROM question_bank
        WHERE bank_id = $1
        """,
        new_bank["bank_id"],
    )

    await write_audit_log(
        db,
        action="question_bank.duplicate",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=refreshed["bank_id"],
        target_label=refreshed["bank_name"],
    )

    return dict(refreshed)


@router.get("/{course_id}", response_model=list[QuestionBankResponse])
async def list_question_banks(
    course_id: int,
    status: Optional[Literal["active", "archived"]] = None,
    difficulty: Optional[Literal["easy", "medium", "hard"]] = None,
    topic: Optional[str] = None,
    learning_outcome: Optional[str] = None,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = int(current_user["sub"])
    await verify_course_owner(db, course_id, user_id)

    normalized_topic = topic.lower().strip() if topic is not None else None
    normalized_lo = learning_outcome.lower().strip() if learning_outcome is not None else None

    rows = await db.fetch(
        """
        SELECT qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
               qb.status, qb.difficulty, qb.topics, qb.learning_outcomes,
               COUNT(qbq.question_bank_question_id) FILTER (
                   WHERE q.status != 'archived'
               ) AS question_count,
               (SELECT COUNT(*) FROM question_bank_share qbs WHERE qbs.bank_id = qb.bank_id) AS share_count
        FROM course c
            INNER JOIN question_bank qb ON c.course_id = qb.course_id
            LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
            LEFT JOIN question q ON q.question_id = qbq.question_id
        WHERE c.course_id = $1
          AND user_can_access_course(c.course_id, $2)
          AND ($3::text IS NULL OR qb.status = $3::text)
          AND ($4::text IS NULL OR qb.difficulty = $4::text)
          AND ($5::text IS NULL OR $5::text = ANY(qb.topics))
          AND ($6::text IS NULL OR $6::text = ANY(qb.learning_outcomes))
        GROUP BY qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
                 qb.status, qb.difficulty, qb.topics, qb.learning_outcomes
        """,
        course_id,
        user_id,
        status,
        difficulty,
        normalized_topic,
        normalized_lo,
    )

    results = []
    for row in rows:
        bank = dict(row)
        access = await get_bank_access_summary(
            db, bank["bank_id"], user_id, course_id
        )
        bank.update(access)
        results.append(bank)
    return results


# Update Question Bank
@router.patch("/{bank_id}", response_model=QuestionBankResponse)
async def update_question_bank(
    bank_id: int,
    course_id: int,
    payload: QuestionBankUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = int(current_user["sub"])
    await verify_course_owner(
        db,
        course_id,
        user_id,
        require_active=True,
    )
    if not await can_edit_bank(db, bank_id, user_id, course_id):
        raise HTTPException(status_code=404, detail="Question bank not found")

    if payload.bank_name is not None:
        await ensure_question_bank_name_is_unique(
            db,
            course_id,
            user_id,
            payload.bank_name,
            bank_id,
        )

    async with db.transaction():
        old_row = await db.fetchrow(
            """
            SELECT bank_name, description, status
            FROM question_bank
            WHERE bank_id = $1 AND course_id = $2
            FOR UPDATE
            """,
            bank_id,
            course_id,
        )

        row = await db.fetchrow(
            """
            UPDATE question_bank
            SET bank_name = COALESCE($1, bank_name),
                description = COALESCE($2, description),
                status = COALESCE($3, status)
            WHERE bank_id = $4 AND course_id = $5
              AND user_can_access_course(course_id, $6)
            RETURNING bank_id, course_id, created_by_user_id, bank_name, description, status,
                      difficulty, topics, learning_outcomes
            """,
            payload.bank_name,
            payload.description,
            payload.status,
            bank_id,
            course_id,
            user_id,
        )

        if row is None:
            raise HTTPException(status_code=404, detail="Question bank not found")

        actor_email = await get_actor_email(db, user_id)
        await record_field_diffs(
            db,
            bank_id=row["bank_id"],
            entity_type="bank",
            action="bank.update",
            old_row=dict(old_row),
            new_row=dict(row),
            fields=["bank_name", "description", "status"],
            changed_by_user_id=user_id,
            changed_by_email=actor_email,
        )

    await write_audit_log(
        db,
        action="question_bank.update",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=row["bank_id"],
        target_label=row["bank_name"],
    )
    return await _enrich_bank_response(db, dict(row), user_id)


# Archive Question Bank
@router.delete("/{bank_id}", status_code=204)
async def delete_question_bank(
    bank_id: int,
    course_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Preserve the bank and its linked questions by archiving instead of deleting.

    Keeping the row prevents historical exam questions, exports, variants, and
    results from losing their source-bank relationship.
    """

    user_id = int(current_user["sub"])
    await verify_course_owner(
        db,
        course_id,
        user_id,
        require_active=True,
    )
    if not await can_delete_bank(db, bank_id, user_id, course_id):
        raise HTTPException(status_code=404, detail="Question bank not found")

    async with db.transaction():
        row = await db.fetchrow(
            """
            UPDATE question_bank
            SET status = 'archived'
            WHERE bank_id = $1
              AND course_id = $2
              AND user_can_access_course(course_id, $3)
              AND status <> 'archived'
            RETURNING bank_id, bank_name, status
            """,
            bank_id,
            course_id,
            user_id,
        )

        if row is None:
            existing = await db.fetchrow(
                """
                SELECT bank_id, status
                FROM question_bank
                WHERE bank_id = $1
                  AND course_id = $2
                  AND user_can_access_course(course_id, $3)
                """,
                bank_id,
                course_id,
                user_id,
            )

            if existing is None:
                raise HTTPException(status_code=404, detail="Question bank not found")

            raise HTTPException(
                status_code=409,
                detail="Question bank is already archived",
            )

        actor_email = await get_actor_email(db, user_id)
        await record_history(
            db,
            bank_id=row["bank_id"],
            entity_type="bank",
            action="bank.archive",
            entity_label=row["bank_name"],
            field_name="status",
            old_value="active",
            new_value="archived",
            changed_by_user_id=user_id,
            changed_by_email=actor_email,
        )

    await write_audit_log(
        db,
        action="question_bank.archive",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=row["bank_id"],
        target_label=row["bank_name"],
    )

# Update Question Bank Status (archive / unarchive)
@router.patch("/{bank_id}/status", status_code=200)
async def update_question_bank_status(
    bank_id: int,
    course_id: int,
    status: QuestionBankUpdateStatus,
    current_user = Depends(require_instructor),
    db = Depends(get_db),
):
    user_id = int(current_user.get("sub"))
    await verify_course_owner(
        db,
        course_id,
        user_id,
        require_active=True,
    )
    if not await can_delete_bank(db, bank_id, user_id, course_id):
        raise HTTPException(status_code=404, detail="Question bank not found")

    async with db.transaction():
        old_row = await db.fetchrow(
            """
            SELECT bank_name, status
            FROM question_bank
            WHERE bank_id = $1 AND course_id = $2
            FOR UPDATE
            """,
            bank_id,
            course_id,
        )

        row = await db.fetchrow(
            """
            UPDATE question_bank
            SET status = $1
            WHERE bank_id = $2 AND course_id = $3
              AND user_can_access_course(course_id, $4)
            RETURNING bank_id, status, course_id
            """,
            status.status,
            bank_id,
            course_id,
            user_id,
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Question bank not found")

        actor_email = await get_actor_email(db, user_id)
        await record_history(
            db,
            bank_id=row["bank_id"],
            entity_type="bank",
            action="bank.archive" if status.status == "archived" else "bank.unarchive",
            entity_label=old_row["bank_name"] if old_row else None,
            field_name="status",
            old_value=old_row["status"] if old_row else None,
            new_value=status.status,
            changed_by_user_id=user_id,
            changed_by_email=actor_email,
        )

    if status.status == "archived":
        await write_audit_log(
            db,
            action="question_bank.archive",
            success=True,
            actor_user_id=user_id,
            target_type="question_bank",
            target_id=row["bank_id"],
        )
    else:
        await write_audit_log(
            db,
            action="question_bank.unarchive",
            success=True,
            actor_user_id=user_id,
            target_type="question_bank",
            target_id=row["bank_id"],
        )

    return dict(row)


@router.get("/{bank_id}/history", response_model=list[QuestionBankHistoryEntry])
async def get_bank_history(
    bank_id: int,
    course_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Paginated, newest-first. The caller can tell there's another page by
    getting back exactly `limit` rows (no separate has_more/total_count -- no
    existing endpoint in this codebase carries either, so this doesn't
    introduce one either).

    Merges three tables at read time: question_bank_history (this bank's own
    metadata/question/share diffs) plus the pre-existing question_tag_history
    and question_label_history tables (scoped to questions currently linked
    to this bank via question_bank_question). The tag/label tables predate
    this feature and are written to independently by app/services/question_labels.py
    and the tag endpoints in questions.py -- merged here at read time rather
    than duplicating writes into question_bank_history. Their rows don't carry
    an email snapshot (unlike question_bank_history's own rows), so the actor's
    *current* email is looked up live; it can go stale/NULL after a rename or
    account deletion, whereas question_bank_history's own rows survive that
    unaffected.

    Share (entity_type='share') rows are withheld unless the caller can
    manage this bank's shares -- GET /banks/{bank_id}/shares already
    restricts the share list itself to the creator/delegated managers, and
    this feed must not become a side channel that leaks who a bank is
    shared with (and their permission changes) to any viewer/course member."""
    user_id = int(current_user["sub"])
    if not await can_view_bank(db, bank_id, user_id, course_id):
        raise HTTPException(status_code=404, detail="Question bank not found")

    can_see_shares = await can_manage_bank_shares(db, bank_id, user_id)

    rows = await db.fetch(
        """
        SELECT
            combined.history_id,
            combined.bank_id,
            combined.entity_type,
            combined.entity_id,
            combined.entity_label_snapshot,
            combined.action,
            combined.field_name,
            combined.old_value,
            combined.new_value,
            combined.changed_by_user_id,
            COALESCE(combined.changed_by_email_snapshot, u.email) AS changed_by_email_snapshot,
            u.first_name AS changed_by_first_name,
            u.last_name AS changed_by_last_name,
            combined.changed_at
        FROM (
            SELECT
                'bank-' || h.history_id::text AS history_id,
                h.history_id AS sort_id,
                h.bank_id,
                h.entity_type,
                h.entity_id,
                h.entity_label_snapshot,
                h.action,
                h.field_name,
                h.old_value,
                h.new_value,
                h.changed_by_user_id,
                h.changed_by_email_snapshot,
                h.changed_at
            FROM question_bank_history h
            WHERE h.bank_id = $1

            UNION ALL

            SELECT
                'tag-' || t.question_tag_history_id::text AS history_id,
                t.question_tag_history_id AS sort_id,
                $1 AS bank_id,
                'tag' AS entity_type,
                t.question_id AS entity_id,
                LEFT(q1.question_text, 255) AS entity_label_snapshot,
                CASE WHEN t.action = 'added' THEN 'question.tag.add' ELSE 'question.tag.remove' END AS action,
                'tag' AS field_name,
                CASE WHEN t.action = 'removed' THEN t.tag END AS old_value,
                CASE WHEN t.action = 'added' THEN t.tag END AS new_value,
                t.changed_by_user_id,
                NULL::varchar AS changed_by_email_snapshot,
                t.changed_at
            FROM question_tag_history t
            JOIN question_bank_question qbq1 ON qbq1.question_id = t.question_id AND qbq1.bank_id = $1
            JOIN question q1 ON q1.question_id = t.question_id

            UNION ALL

            SELECT
                'label-' || l.question_label_history_id::text AS history_id,
                l.question_label_history_id AS sort_id,
                $1 AS bank_id,
                'label' AS entity_type,
                l.question_id AS entity_id,
                LEFT(q2.question_text, 255) AS entity_label_snapshot,
                CASE WHEN l.action = 'added' THEN 'question.label.add' ELSE 'question.label.remove' END AS action,
                'label' AS field_name,
                CASE WHEN l.action = 'removed' THEN l.label_name_snapshot END AS old_value,
                CASE WHEN l.action = 'added' THEN l.label_name_snapshot END AS new_value,
                l.changed_by_user_id,
                NULL::varchar AS changed_by_email_snapshot,
                l.changed_at
            FROM question_label_history l
            JOIN question_bank_question qbq2 ON qbq2.question_id = l.question_id AND qbq2.bank_id = $1
            JOIN question q2 ON q2.question_id = l.question_id
            WHERE l.label_scope_snapshot = 'global'
               OR (l.label_scope_snapshot = 'course' AND l.course_id_snapshot = $2)
        ) combined
        LEFT JOIN "user" u ON u.user_id = combined.changed_by_user_id
        WHERE combined.entity_type != 'share' OR $5
        ORDER BY combined.changed_at DESC, combined.sort_id DESC
        LIMIT $3 OFFSET $4
        """,
        bank_id,
        course_id,
        limit,
        offset,
        can_see_shares,
    )
    return [dict(row) for row in rows]


# Import a new question bank from an AIKEN, Blackboard tab-delimited, or
# Respondus (text, CSV, RTF, or DOCX) file.
#
# The format is chosen by file extension first: .csv is Respondus CSV; .rtf
# and .docx are Respondus text extracted from the document (formatting is
# not preserved); .doc is rejected outright, since there is no reliable way
# to extract text from the legacy binary Word format. Any other extension
# (including .txt) uses the caller-supplied `format` field when present
# (the client's own detection may have come back ambiguous and asked the
# user to pick manually); otherwise it falls back to content-based
# detection (see detect_import_format). Either way, "unknown"/an
# unrecognized manual value is rejected outright rather than silently
# guessed as AIKEN. An import always creates a brand new question bank; it
# never appends to an existing one. Nothing is written to the database when
# the file fails to parse.
#
# No supported import format carries label names, so imported questions get
# no reusable question_label assignments (see app.services.question_labels) --
# only the legacy `topic` field, if present in the source format, is carried
# over. Labels are assigned after import, from the bank's question list.
@router.post("/import", response_model=QuestionBankImportResponse, status_code=201)
async def import_question_bank(
    file: UploadFile = File(...),
    course_id: int = Form(...),
    bank_name: str = Form(...),
    difficulties: str = Form(...),
    manual_format: Optional[str] = Form(default=None, alias="format"),
    skip_positions: Optional[str] = Form(default=None),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    user_id = int(current_user["sub"])

    try:
        trimmed_name = validate_display_name(bank_name, "Bank name")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    parsed_difficulties = _parse_difficulties_field(difficulties)

    await verify_course_owner(db, course_id, user_id, require_active=True)
    await ensure_question_bank_name_is_unique(db, course_id, user_id, trimmed_name)

    # Cap the read itself so an oversized upload isn't fully buffered in memory
    # just to be rejected afterward. Applies regardless of format (AIKEN or
    # Blackboard), since it's a generic upload-size guard.
    content = await file.read(MAX_IMPORT_FILE_SIZE_BYTES + 1)
    if len(content) > MAX_IMPORT_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {MAX_IMPORT_FILE_SIZE_BYTES // (1024 * 1024)}MB import limit",
        )

    extension = _extension_of(file.filename)

    if extension == "csv":
        blocks, file_errors = parse_question_respondus_csv(content, parsed_difficulties)
        file_warnings: list[QuestionImportRowError] = []
    else:
        blocks, file_errors, file_warnings = dispatch_non_csv_import(
            content, extension, manual_format, parsed_difficulties
        )

    if file_errors:
        return JSONResponse(
            status_code=400,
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

    # `skip_positions` drops questions by their 1-based position in the file,
    # so the client's preview choices (e.g. a question duplicated within the
    # file) reach the import. Positions are not renumbered.
    requested_skips = parse_skip_positions_field(skip_positions)
    numbered_blocks = [
        (question_number, block)
        for question_number, block in enumerate(blocks, start=1)
        if question_number not in requested_skips
    ]

    if blocks and not numbered_blocks:
        raise HTTPException(
            status_code=400,
            detail="Every question in this file was skipped, so there is nothing to import.",
        )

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
            status_code=400,
            content=QuestionImportResponse(added=0, errors=errors).model_dump(),
        )

    async with db.transaction():
        # Re-check under a row lock: the earlier checks ran before the file
        # was read/parsed, so a concurrent archive could otherwise slip in
        # between that check and this write.
        await verify_course_owner(db, course_id, user_id, require_active=True, for_update=True)

        # Re-check uniqueness under the lock: two concurrent imports of the
        # same name could both pass the earlier pre-parse check before either
        # commits its insert.
        await ensure_question_bank_name_is_unique(db, course_id, user_id, trimmed_name)

        bank_row = await db.fetchrow(
            """
            INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status)
            VALUES ($1, $2, $3, 'active')
            RETURNING bank_id, course_id, bank_name
            """,
            course_id,
            user_id,
            trimmed_name,
        )
        bank_id = bank_row["bank_id"]

        for block in valid_blocks:
            await _persist_question(
                db,
                bank_id,
                course_id,
                block.payload,
                source_meta=block.source_meta,
                instructor_id=user_id,
            )

        # Recalculated inside the same transaction: a failure here must roll
        # back the whole import rather than leave a committed bank behind
        # while the client is told the import failed.
        await _recalculate_bank_stats(db, bank_id)

        actor_email = await get_actor_email(db, user_id)
        await record_history(
            db,
            bank_id=bank_id,
            entity_type="bank",
            action="bank.import",
            new_value=trimmed_name,
            field_name=None,
            old_value=None,
            entity_label=f"questions={len(valid_blocks)}",
            changed_by_user_id=user_id,
            changed_by_email=actor_email,
        )

    await write_audit_log(
        db,
        action="question_bank.import",
        success=True,
        actor_user_id=user_id,
        target_type="question_bank",
        target_id=bank_id,
        target_label=trimmed_name,
        details=f"questions={len(valid_blocks)}",
    )

    return QuestionBankImportResponse(
        bank_id=bank_id,
        course_id=course_id,
        bank_name=trimmed_name,
        question_count=len(valid_blocks),
        skipped=[
            QuestionBankImportSkipped(
                question_number=question_number,
                row=block.row,
                message="; ".join(block.issues),
            )
            for question_number, block in skipped_blocks
        ],
        warnings=[
            QuestionBankImportSkipped(
                question_number=question_number,
                row=block.row,
                message="; ".join(block.warnings),
            )
            for question_number, block in warned_blocks
        ],
        file_warnings=file_warnings,
    )

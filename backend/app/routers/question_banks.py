from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException

from app.auth_utils import require_instructor
from app.routers.courses import ensure_course_is_active
from app.routers.questions import _recalculate_bank_stats

from app.schemas.question_banks import (
    QuestionBankCreate,
    QuestionBankDetailResponse,
    QuestionBankDuplicateRequest,
    QuestionBankResponse,
    QuestionBankQuestionCreate,
    QuestionBankQuestionResponse,
    QuestionBankUpdate,
    QuestionBankMeta,
    QuestionBankUpdateStatus,
    SharedQuestionBankResponse,
)
from app.database import get_db
from app.services.audit_log import write_audit_log

router = APIRouter(prefix="/banks", tags=["questions"])


async def verify_course_owner(
    db,
    course_id: int,
    user_id: int,
    *,
    require_active: bool = False,
) -> dict:
    """
    Validate course ownership without disclosing another instructor's course.

    Archived courses remain readable, but child mutations cannot continue
    beneath them.
    """
    owner = await db.fetchrow(
        """
        SELECT course_id, created_by_user_id, status
        FROM course
        WHERE course_id = $1
          AND created_by_user_id = $2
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
              AND created_by_user_id = $2
              AND LOWER(TRIM(bank_name)) = LOWER(TRIM($3))
              AND status != 'archived'
            """,
            course_id,
            user_id,
            bank_name,
        )
    else:
        existing = await db.fetchrow(
            """
            SELECT bank_id
            FROM question_bank
            WHERE course_id = $1
              AND created_by_user_id = $2
              AND LOWER(TRIM(bank_name)) = LOWER(TRIM($3))
              AND bank_id != $4
              AND status != 'archived'
            """,
            course_id,
            user_id,
            bank_name,
            bank_id,
        )

    if existing:
        raise HTTPException(
            status_code=409,
            detail="A question bank with this name already exists for this course",
        )


async def _verify_offering_for_course(
    db,
    offering_id: int,
    course_id: int,
) -> None:
    """
    Confirm the offering belongs to this course and can accept new assignments.

    Callers already verified course ownership, so this only needs to check
    the course_id match and offering activity status.
    """
    offering = await db.fetchrow(
        """
        SELECT offering_id, status
        FROM course_offering
        WHERE offering_id = $1 AND course_id = $2
        """,
        offering_id,
        course_id,
    )

    if not offering:
        raise HTTPException(status_code=404, detail="Course offering not found")

    if offering["status"] == "archived":
        raise HTTPException(
            status_code=409,
            detail="Archived course offering rosters are read-only",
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

    if question_bank.offering_id is not None:
        if question_bank.status == "archived":
            raise HTTPException(
                status_code=409,
                detail="Archived question banks cannot be assigned",
            )
        await _verify_offering_for_course(
            db, question_bank.offering_id, question_bank.course_id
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

        if question_bank.offering_id is not None:
            await db.execute(
                """
                INSERT INTO offering_question_bank (offering_id, bank_id)
                VALUES ($1, $2)
                """,
                question_bank.offering_id,
                row["bank_id"],
            )

    return dict(row)


@router.get("/shared", response_model=list[SharedQuestionBankResponse])
async def list_shared_question_banks(
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List banks owned by other instructors with at least one non-archived question."""

    user_id = int(current_user["sub"])

    rows = await db.fetch(
        """
        SELECT qb.bank_id, qb.bank_name, qb.description, qb.status,
               c.course_name,
               COUNT(qbq.question_bank_question_id) FILTER (
                   WHERE q.status != 'archived'
               ) AS question_count
        FROM question_bank qb
            INNER JOIN course c ON c.course_id = qb.course_id
            LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
            LEFT JOIN question q ON q.question_id = qbq.question_id
        WHERE qb.created_by_user_id != $1
        GROUP BY qb.bank_id, qb.bank_name, qb.description, qb.status, c.course_name
        HAVING COUNT(qbq.question_bank_question_id) FILTER (
            WHERE q.status != 'archived'
        ) > 0
        """,
        user_id,
    )

    return [dict(row) for row in rows]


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
               c.course_name,
               (qb.created_by_user_id = $2) AS is_owner,
               COUNT(qbq.question_bank_question_id) FILTER (
                   WHERE q.status != 'archived'
               ) AS question_count
        FROM question_bank qb
            INNER JOIN course c ON c.course_id = qb.course_id
            LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
            LEFT JOIN question q ON q.question_id = qbq.question_id
        WHERE qb.bank_id = $1
        GROUP BY qb.bank_id, qb.course_id, qb.created_by_user_id, qb.bank_name, qb.description,
                 qb.status, qb.difficulty, qb.topics, qb.learning_outcomes, c.course_name
        """,
        bank_id,
        user_id,
    )

    if not row:
        raise HTTPException(status_code=404, detail="Question bank not found")

    return dict(row)


@router.post("/{bank_id}/duplicate", response_model=QuestionBankResponse, status_code=201)
async def duplicate_question_bank(
    bank_id: int,
    payload: QuestionBankDuplicateRequest,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Deep-copy a bank (any owner, any status) into one of the requester's own courses."""

    user_id = int(current_user["sub"])

    source_bank = await db.fetchrow(
        """
        SELECT bank_id, description, difficulty, topics, learning_outcomes
        FROM question_bank
        WHERE bank_id = $1
        """,
        bank_id,
    )

    if not source_bank:
        raise HTTPException(status_code=404, detail="Question bank not found")

    question_count = await db.fetchval(
        "SELECT COUNT(*) FROM question_bank_question WHERE bank_id = $1",
        bank_id,
    )

    if not question_count:
        raise HTTPException(
            status_code=409,
            detail="Cannot duplicate a question bank with no questions",
        )

    await verify_course_owner(
        db,
        payload.target_course_id,
        user_id,
        require_active=True,
    )

    await ensure_question_bank_name_is_unique(
        db,
        payload.target_course_id,
        user_id,
        payload.new_name,
    )

    async with db.transaction():
        new_bank = await db.fetchrow(
            """
            INSERT INTO question_bank (
                course_id, created_by_user_id, bank_name, description,
                status, difficulty, topics, learning_outcomes, source_bank_id
            )
            VALUES ($1, $2, $3, $4, 'active', $5, $6, $7, $8)
            RETURNING bank_id, course_id, created_by_user_id, bank_name, description,
                      status, difficulty, topics, learning_outcomes, source_bank_id
            """,
            payload.target_course_id,
            user_id,
            payload.new_name,
            source_bank["description"],
            source_bank["difficulty"],
            source_bank["topics"],
            source_bank["learning_outcomes"],
            bank_id,
        )

        source_questions = await db.fetch(
            """
            SELECT
                qbq.source_label, qbq.source_exam_name, qbq.source_year, qbq.notes,
                q.question_id, q.question_text, q.difficulty, q.topic, q.learning_outcome
            FROM question_bank_question qbq
            JOIN question q ON q.question_id = qbq.question_id
            WHERE qbq.bank_id = $1
            ORDER BY qbq.question_bank_question_id
            """,
            bank_id,
        )

        for source_question in source_questions:
            new_question_id = await db.fetchval(
                """
                INSERT INTO question (question_text, difficulty, topic, learning_outcome, status)
                VALUES ($1, $2, $3, $4, 'active')
                RETURNING question_id
                """,
                source_question["question_text"],
                source_question["difficulty"],
                source_question["topic"],
                source_question["learning_outcome"],
            )

            answer_options = await db.fetch(
                """
                SELECT option_text, default_label, is_correct
                FROM answer_option
                WHERE question_id = $1
                ORDER BY answer_option_id
                """,
                source_question["question_id"],
            )

            for option in answer_options:
                await db.execute(
                    """
                    INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
                    VALUES ($1, $2, $3, $4)
                    """,
                    new_question_id,
                    option["option_text"],
                    option["default_label"],
                    option["is_correct"],
                )

            await db.execute(
                """
                INSERT INTO question_bank_question (
                    bank_id, question_id, source_label, source_exam_name, source_year, notes
                )
                VALUES ($1, $2, $3, $4, $5, $6)
                """,
                new_bank["bank_id"],
                new_question_id,
                source_question["source_label"],
                source_question["source_exam_name"],
                source_question["source_year"],
                source_question["notes"],
            )

            tags = await db.fetch(
                "SELECT tag FROM question_tag WHERE question_id = $1",
                source_question["question_id"],
            )

            for tag_row in tags:
                await db.execute(
                    "INSERT INTO question_tag (question_id, tag) VALUES ($1, $2)",
                    new_question_id,
                    tag_row["tag"],
                )

    await _recalculate_bank_stats(db, new_bank["bank_id"])

    return dict(new_bank)


@router.get("/{course_id}", response_model=list[QuestionBankResponse])
async def list_question_banks(
    course_id: int,
    status: Optional[Literal["active", "archived"]] = None,
    difficulty: Optional[Literal["easy", "medium", "hard"]] = None,
    topic: Optional[str] = None,
    learning_outcome: Optional[str] = None,
    offering_id: Optional[int] = None,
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
               CASE
                   WHEN $7::int IS NULL THEN NULL
                   ELSE EXISTS (
                       SELECT 1 FROM offering_question_bank oqb
                       WHERE oqb.bank_id = qb.bank_id AND oqb.offering_id = $7::int
                   )
               END AS is_assigned
        FROM course c
            INNER JOIN question_bank qb ON c.course_id = qb.course_id AND c.created_by_user_id = qb.created_by_user_id
            LEFT JOIN question_bank_question qbq ON qb.bank_id = qbq.bank_id
            LEFT JOIN question q ON q.question_id = qbq.question_id
        WHERE c.course_id = $1
          AND c.created_by_user_id = $2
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
        offering_id,
    )
    return [dict(row) for row in rows]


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

    if payload.bank_name is not None:
        await ensure_question_bank_name_is_unique(
            db,
            course_id,
            user_id,
            payload.bank_name,
            bank_id,
        )

    row = await db.fetchrow(
        """
        UPDATE question_bank
        SET bank_name = COALESCE($1, bank_name),
            description = COALESCE($2, description),
            status = COALESCE($3, status)
        WHERE bank_id = $4 AND created_by_user_id = $5 AND course_id = $6
        RETURNING bank_id, course_id, created_by_user_id, bank_name, description, status,
                  difficulty, topics, learning_outcomes
        """,
        payload.bank_name,
        payload.description,
        payload.status,
        bank_id,
        user_id,
        course_id
    )

    if row is None:
        raise HTTPException(status_code=404,detail="Question bank not found")
    return dict(row)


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

    row = await db.fetchrow(
        """
        UPDATE question_bank
        SET status = 'archived'
        WHERE bank_id = $1
          AND created_by_user_id = $2
          AND course_id = $3
          AND status <> 'archived'
        RETURNING bank_id, bank_name, status
        """,
        bank_id,
        user_id,
        course_id,
    )

    if row is None:
        existing = await db.fetchrow(
            """
            SELECT bank_id, status
            FROM question_bank
            WHERE bank_id = $1
              AND created_by_user_id = $2
              AND course_id = $3
            """,
            bank_id,
            user_id,
            course_id,
        )

        if existing is None:
            raise HTTPException(status_code=404, detail="Question bank not found")

        raise HTTPException(
            status_code=409,
            detail="Question bank is already archived",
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
    row = await db.fetchrow(
        """
        UPDATE question_bank
        SET status = $1
        WHERE bank_id = $2 AND created_by_user_id = $3 AND course_id = $4
        RETURNING bank_id, status, course_id
        """,
        status.status,
        bank_id,
        user_id,
        course_id
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Question bank not found")

    if status.status == "archived":
        await write_audit_log(
            db,
            action="question_bank.archive",
            success=True,
            actor_user_id=user_id,
            target_type="question_bank",
            target_id=row["bank_id"],
        )

    return dict(row)

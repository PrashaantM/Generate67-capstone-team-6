import json
from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.exam_questions import (
    AvailableQuestionResponse,
    ExamAutoGenerateRequest,
    ExamAutoGenerateResponse,
    ExamConstructionConfigResponse,
    ExamConstructionConfigPatch,
    ExamConstructionConfigUpdate,
    ExamQuestionBulkCreate,
    ExamQuestionBulkGradingUpdate,
    ExamQuestionPoolCreate,
    ExamQuestionPoolResponse,
    ExamQuestionReorder,
    ExamQuestionResponse,
    ExamQuestionUpdate,
    PoolAvailabilityResponse,
    PoolInfoResponse,
    QuestionPreviewItem,
    ReconcileApplyRequest,
    ReconcilePreviewRequest,
    ReconciliationApplyResponse,
    ReconciliationPreviewResponse,
    SelectionPreviewResponse,
)
from app.services import question_labels
from app.services.audit_log import write_audit_log
from app.services.exam_access import require_owned_exam
from app.services.exam_auto_generation import (
    DIFFICULTY_LEVELS,
    ExistingNonMandatoryQuestionsError,
    InsufficientQuestionsError,
    MandatoryProtectionError,
    MissingConstructionConfigError,
    apply_reconciliation,
    auto_generate_exam_questions,
    bucket_levels,
    get_pool_capacity,
    preview_reconciliation,
    resolve_default_marks,
    select_questions_by_criteria,
    validate_question_pool,
)
from app.services.randomization import generate_random_seed
from app.schemas.exam_presets import ParameterChangeResponse


router = APIRouter(prefix="/exams", tags=["exam-questions"])


async def _require_owned_exam(db, exam_id: int, current_user: dict) -> dict:
    """
    Return an exam only when it exists and the current instructor can access
    its course (UR2.20: owner or course_member), not only when they created
    the exam itself.

    Feature 11 should not reveal whether another instructor's exam exists, so
    missing exams and inaccessible exams both end up as 404 responses.

    Thin wrapper so the ~20 call sites in this file don't need to change —
    see app.services.exam_access for the shared implementation (also used
    by exams.py and variant_assignments.py).
    """
    return await require_owned_exam(db, exam_id, current_user)



def _normalize_construction_config(row: dict) -> dict:
    config = dict(row)
    distribution = config.get("difficulty_distribution") or {}

    if isinstance(distribution, str):
        distribution = json.loads(distribution)

    config["difficulty_distribution"] = distribution
    config.setdefault("randomization_seed", None)
    if not config.get("shuffle_strategy"):
        if config.get("shuffle_questions") and config.get("shuffle_answers"):
            config["shuffle_strategy"] = "both"
        elif config.get("shuffle_questions"):
            config["shuffle_strategy"] = "questions"
        else:
            config["shuffle_strategy"] = "answers"
    return config


def _config_snapshot(config: dict) -> dict:
    # randomization_seed is deliberately excluded: it regenerates on every
    # parameter save (see ExamParametersPanel's saveAndPreset/applyPreset)
    # rather than being a user-set value, so tracking it here would add a
    # noise entry to the audit history on every single save regardless of
    # what the instructor actually changed.
    return {
        "number_of_versions": config["number_of_versions"],
        "questions_per_exam": config["questions_per_exam"],
        "shuffle_questions": config["shuffle_questions"],
        "shuffle_answers": config["shuffle_answers"],
        "shuffle_strategy": config.get("shuffle_strategy", "both"),
        "difficulty_distribution": config.get("difficulty_distribution") or {},
    }


def _audit_snapshot(config: dict) -> dict:
    # Everything a save persists, seed included. The general audit_log records
    # that the configuration was written at all, which is a separate concern
    # from the instructor-facing Parameter History that _config_snapshot
    # drives -- a save that only moved the seed still has to be audited.
    return {
        **_config_snapshot(config),
        "randomization_seed": config.get("randomization_seed"),
    }


def _normalize_question_pool(row: dict) -> dict:
    pool = dict(row)
    distribution = pool.get("difficulty_distribution") or {}

    if isinstance(distribution, str):
        distribution = json.loads(distribution)

    pool["difficulty_distribution"] = distribution
    return pool

def _require_draft_exam(exam: dict) -> None:
    if exam.get("status") != "draft":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Exam must be in draft status",
        )


def _marks_by_difficulty_from_payload(
    payload: ExamAutoGenerateRequest,
) -> dict[str, Decimal] | None:
    if payload.marks_by_difficulty is None:
        return None
    return {
        level: Decimal(str(payload.marks_by_difficulty[level]))
        for level in payload.marks_by_difficulty
    }


def _selection_preview_from_validation(
    validation,
    selections,
) -> SelectionPreviewResponse:
    questions_by_difficulty = {level: 0 for level in DIFFICULTY_LEVELS}
    total_marks = Decimal("0")
    sample_questions: list[QuestionPreviewItem] = []

    for selection in selections:
        # A question with no difficulty is only ever drawn when difficulty
        # targeting is off; it still has to be counted somewhere.
        if selection.difficulty in questions_by_difficulty:
            questions_by_difficulty[selection.difficulty] += 1
        else:
            questions_by_difficulty["unspecified"] = (
                questions_by_difficulty.get("unspecified", 0) + 1
            )
        total_marks += selection.marks
        sample_questions.append(
            QuestionPreviewItem(
                question_id=selection.question_id,
                difficulty=selection.difficulty,
                marks=float(selection.marks),
                is_mandatory=selection.is_mandatory,
                question_text=selection.question_text,
            )
        )

    return SelectionPreviewResponse(
        is_valid=validation.is_valid,
        total_questions=sum(questions_by_difficulty.values()),
        total_marks=float(total_marks),
        questions_by_difficulty=questions_by_difficulty,
        available_by_difficulty=validation.available,
        required_by_difficulty=validation.required,
        sample_questions=sample_questions,
        warnings=validation.warnings,
        errors=validation.errors,
    )


async def _raise_auto_generation_error(exc: Exception) -> None:
    if isinstance(exc, InsufficientQuestionsError):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": str(exc),
                "required": exc.required,
                "available": exc.available,
            },
        ) from exc

    if isinstance(exc, MandatoryProtectionError):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": str(exc),
                "conflict": exc.conflict,
            },
        ) from exc

    if isinstance(exc, MissingConstructionConfigError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=str(exc),
    ) from exc


async def _fetch_exam_question_rows(
    db,
    exam_id: int,
    course_id: int | None,
    exam_question_ids: list[int] | None = None,
) -> list[dict]:
    """
    Callers must already hold access to `exam_id`'s course (via
    `_require_owned_exam`) before calling this â€” the query below only
    re-scopes by exam_id, not by creator, so any course collaborator's
    exam_question rows are returned (UR2.20).

    `course_id` should be the exam's own course (from `_require_owned_exam`).
    A question can be linked to banks in more than one course; without
    scoping the label lookup to the exam's course, this would return every
    label the question carries anywhere, including another course's.
    """
    id_filter = ""
    args = [exam_id]

    if exam_question_ids is not None:
        id_filter = "AND eq.exam_question_id = ANY($2::int[])"
        args.append(exam_question_ids)

    rows = await db.fetch(
        f"""
        SELECT DISTINCT ON (eq.exam_question_id)
            eq.exam_question_id,
            eq.exam_id,
            eq.question_id,
            eq.question_number,
            eq.marks::float AS marks,
            eq.is_mandatory,
            eq.is_excluded,
            eq.is_user_excluded,
            eq.grading_mode,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            COALESCE(q.question_type, 'mc') AS question_type,
            -- The blanks a fill in the blank question has, so a preview can
            -- label one write-in line per blank the way the paper does.
            -- COALESCE: ARRAY_AGG over no rows is NULL, and the response
            -- model expects a list.
            COALESCE(
                (
                    SELECT ARRAY_AGG(DISTINCT hidden.blank_key ORDER BY hidden.blank_key)
                    FROM answer_option hidden
                    WHERE hidden.question_id = q.question_id
                      AND COALESCE(hidden.is_displayed, TRUE) = FALSE
                      AND hidden.blank_key IS NOT NULL
                ),
                '{{}}'
            ) AS blank_keys,
            qb.bank_id,
            qb.bank_name,
            ARRAY(
                SELECT ao.option_text
                FROM answer_option ao
                WHERE ao.question_id = q.question_id
                  AND COALESCE(ao.is_displayed, TRUE) = TRUE
                ORDER BY ao.answer_option_id
            ) AS answer_options
        FROM exam_question eq
        JOIN exam e
          ON e.exam_id = eq.exam_id
        JOIN question q
          ON q.question_id = eq.question_id
        LEFT JOIN LATERAL (
            SELECT qb.bank_id, qb.bank_name
            FROM question_bank_question qbq
            JOIN question_bank qb ON qb.bank_id = qbq.bank_id
            JOIN course_offering co ON co.offering_id = e.offering_id
                                   AND co.course_id = qb.course_id
            WHERE qbq.question_id = q.question_id
            ORDER BY qb.bank_id
            LIMIT 1
        ) qb ON TRUE
        WHERE eq.exam_id = $1
          {id_filter}
        ORDER BY eq.exam_question_id, eq.question_number, qb.bank_id
        """,
        *args,
    )

    result = [dict(row) for row in rows]

    labels_by_question = await question_labels.list_labels_for_questions(
        db, [row["question_id"] for row in result], course_id=course_id
    )
    for row in result:
        row["labels"] = labels_by_question.get(row["question_id"], [])

    return sorted(result, key=lambda row: row["question_number"])


@router.get(
    "/{exam_id}/available-questions",
    response_model=list[AvailableQuestionResponse],
)
async def list_available_questions(
    exam_id: int,
    label_ids: list[int] = Query(default_factory=list),
    match: Literal["any", "all"] = "any",
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    List active questions eligible for manual exam construction.

    Issue #222 only loads candidate questions for the frontend selection UI.
    It intentionally does not attach questions, assign marks, reorder questions,
    generate variants, or create answer keys.

    Eligibility rules:
    - the authenticated user must be an instructor
    - the instructor must own the exam
    - the exam's offering determines the course
    - only active question banks for that same course are searched
    - only active questions are returned
    - optionally, only questions carrying the given label(s): `match=any`
      (default) requires at least one of `label_ids`; `match=all` requires
      every one of them (same semantics/helper as the question-bank listing).
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    instructor_id = int(current_user["sub"])

    args: list = [exam_id, instructor_id]
    label_filter = question_labels.build_label_filter_clause(
        args, label_ids, match, course_id=exam["course_id"]
    )

    rows = await db.fetch(
        f"""
        SELECT
            q.question_id,
            qb.bank_id,
            qb.bank_name,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            q.usage_count,
            q.points,
            COALESCE(q.question_type, 'mc') AS question_type,
            COUNT(ao.answer_option_id)::int AS option_count
        FROM exam e
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN question_bank qb
          ON qb.course_id = co.course_id
        JOIN question_bank_question qbq
          ON qbq.bank_id = qb.bank_id
        JOIN question q
          ON q.question_id = qbq.question_id
        -- Displayed options only. The accepted answers stored against a
        -- manually graded question are hidden rows, and counting them would
        -- report a lettered choice count for a question that has none.
        LEFT JOIN answer_option ao
          ON ao.question_id = q.question_id
         AND COALESCE(ao.is_displayed, TRUE) = TRUE
        WHERE e.exam_id = $1
          AND user_can_access_course(co.course_id, $2)
          AND user_can_access_course(qb.course_id, $2)
          AND qb.status = 'active'
          AND q.status = 'active'
          AND ({label_filter})
        GROUP BY
            q.question_id,
            qb.bank_id,
            qb.bank_name,
            q.question_text,
            q.difficulty,
            q.topic,
            q.learning_outcome,
            q.status,
            q.usage_count,
            q.points,
            q.question_type
        ORDER BY qb.bank_name, q.question_id
        """,
        *args,
    )

    result = [dict(row) for row in rows]

    labels_by_question = await question_labels.list_labels_for_questions(
        db, [row["question_id"] for row in result], course_id=exam["course_id"]
    )
    for row in result:
        row["labels"] = labels_by_question.get(row["question_id"], [])

    return result



@router.get(
    "/{exam_id}/construction-config",
    response_model=ExamConstructionConfigResponse,
)
async def get_exam_construction_config(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Return saved exam construction configuration.

    Feature 11 stores settings needed later by Feature 13 variant generation.
    This endpoint does not generate variants, answer keys, or exports.
    """
    await _require_owned_exam(db, exam_id, current_user)

    row = await db.fetchrow(
        """
        SELECT
            exam_id,
            number_of_versions,
            questions_per_exam,
            shuffle_questions,
            shuffle_answers,
            shuffle_strategy,
            randomization_seed,
            difficulty_distribution,
            updated_at
        FROM exam_construction_config
        WHERE exam_id = $1
        """,
        exam_id,
    )

    if row:
        return _normalize_construction_config(row)

    return {
        "exam_id": exam_id,
        "number_of_versions": 1,
        "questions_per_exam": 0,
        "shuffle_questions": True,
        "shuffle_answers": True,
        "shuffle_strategy": "both",
        "randomization_seed": None,
        "difficulty_distribution": {},
        "updated_at": datetime.now(timezone.utc),
    }


@router.put(
    "/{exam_id}/construction-config",
    response_model=ExamConstructionConfigResponse,
)
async def save_exam_construction_config(
    exam_id: int,
    payload: ExamConstructionConfigUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Save exam construction configuration for a draft exam.

    This stores configuration only. Feature 13 owns actual randomized variant
    generation, and Feature 10 owns answer key management.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    old_row = await db.fetchrow(
        "SELECT * FROM exam_construction_config WHERE exam_id = $1", exam_id
    )
    old_config = _normalize_construction_config(old_row) if old_row else None
    old_snapshot = _config_snapshot(old_config) if old_config else None
    old_audit_snapshot = _audit_snapshot(old_config) if old_config else None
    strategy = payload.shuffle_strategy or (
        "both" if payload.shuffle_questions and payload.shuffle_answers
        else "questions" if payload.shuffle_questions else "answers"
    )

    row = await db.fetchrow(
        """
        INSERT INTO exam_construction_config (
            exam_id,
            number_of_versions,
            questions_per_exam,
            shuffle_questions,
            shuffle_answers,
            shuffle_strategy,
            randomization_seed,
            difficulty_distribution,
            updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, CURRENT_TIMESTAMP)
        ON CONFLICT (exam_id)
        DO UPDATE SET
            number_of_versions = EXCLUDED.number_of_versions,
            questions_per_exam = EXCLUDED.questions_per_exam,
            shuffle_questions = EXCLUDED.shuffle_questions,
            shuffle_answers = EXCLUDED.shuffle_answers,
            shuffle_strategy = EXCLUDED.shuffle_strategy,
            randomization_seed = EXCLUDED.randomization_seed,
            difficulty_distribution = EXCLUDED.difficulty_distribution,
            updated_at = CURRENT_TIMESTAMP
        RETURNING
            exam_id,
            number_of_versions,
            questions_per_exam,
            shuffle_questions,
            shuffle_answers,
            shuffle_strategy,
            randomization_seed,
            difficulty_distribution,
            updated_at
        """,
        exam_id,
        payload.number_of_versions,
        payload.questions_per_exam,
        payload.shuffle_questions,
        payload.shuffle_answers,
        strategy,
        payload.randomization_seed,
        json.dumps(payload.difficulty_distribution),
    )
    new_config = _normalize_construction_config(row)
    actor = int(current_user["sub"])
    new_snapshot = _config_snapshot(new_config)

    if old_snapshot != new_snapshot:
        for parameter_name, new_value in new_snapshot.items():
            old_value = (old_snapshot or new_snapshot).get(parameter_name)
            if old_value != new_value:
                await db.execute(
                    """
                    INSERT INTO exam_parameter_change_log
                    (exam_id, changed_by_user_id, parameter_name, old_value, new_value, change_reason)
                    VALUES ($1, $2, $3, $4, $5, $6)
                    """,
                    exam_id, actor, parameter_name, json.dumps(old_value),
                    json.dumps(new_value), "construction config updated",
                )

    # Gated separately from the parameter history above: the seed is left out
    # of Parameter History as noise, but a save that only moved it is still a
    # write to the configuration and has to stay on the audit trail.
    if old_audit_snapshot != _audit_snapshot(new_config):
        await write_audit_log(
            db, action="exam.construction_config.update", success=True,
            actor_user_id=actor, target_type="exam", target_id=exam_id,
            details=json.dumps({"before": old_config, "after": new_config}, default=str),
        )
    return new_config


@router.patch(
    "/{exam_id}/construction-config",
    response_model=ExamConstructionConfigResponse,
)
async def patch_exam_construction_config(
    exam_id: int,
    payload: ExamConstructionConfigPatch,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Partially update draft-only construction parameters with audit history."""
    await _require_owned_exam(db, exam_id, current_user)
    row = await db.fetchrow(
        "SELECT * FROM exam_construction_config WHERE exam_id = $1", exam_id
    )
    current = _normalize_construction_config(row) if row else {
        "number_of_versions": 1,
        "questions_per_exam": 1,
        "shuffle_questions": True,
        "shuffle_answers": True,
        "shuffle_strategy": "both",
        "randomization_seed": None,
        "difficulty_distribution": {},
    }
    updates = payload.model_dump(exclude_unset=True)
    current.update(updates)
    if payload.shuffle_strategy:
        current["shuffle_questions"] = payload.shuffle_strategy in {"both", "questions"}
        current["shuffle_answers"] = payload.shuffle_strategy in {"both", "answers"}
    merged_distribution = current.get("difficulty_distribution") or {}
    if merged_distribution and sum(merged_distribution.values()) != current["questions_per_exam"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="difficulty_distribution total must equal questions_per_exam",
        )
    full = ExamConstructionConfigUpdate(**current)
    return await save_exam_construction_config(exam_id, full, current_user, db)


@router.get(
    "/{exam_id}/parameter-history",
    response_model=list[ParameterChangeResponse],
)
async def get_parameter_history(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Return the authenticated owner's construction-parameter audit timeline."""
    await _require_owned_exam(db, exam_id, current_user)
    rows = await db.fetch(
        """
        SELECT change_id, exam_id, changed_by_user_id, changed_at,
               parameter_name, old_value, new_value, change_reason
        FROM exam_parameter_change_log
        WHERE exam_id = $1
        ORDER BY changed_at DESC, change_id DESC
        """,
        exam_id,
    )
    return [dict(row) for row in rows]


@router.post("/{exam_id}/construction-config/random-seed")
async def create_randomization_seed(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Generate and persist a new seed for an owned draft exam."""
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)
    seed = generate_random_seed()
    row = await db.fetchrow(
        "SELECT * FROM exam_construction_config WHERE exam_id = $1", exam_id
    )
    current = _normalize_construction_config(row) if row else {
        "number_of_versions": 1, "questions_per_exam": 1,
        "shuffle_questions": True, "shuffle_answers": True,
        "shuffle_strategy": "both", "difficulty_distribution": {},
    }
    current["randomization_seed"] = seed
    full = ExamConstructionConfigUpdate(**current)
    await save_exam_construction_config(exam_id, full, current_user, db)
    return {"randomization_seed": seed}


@router.get(
    "/{exam_id}/question-pools",
    response_model=list[ExamQuestionPoolResponse],
)
async def list_exam_question_pools(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    List question bank pools linked to an owned exam.

    Feature 11 stores source pool configuration only. Feature 13 later uses
    these pools for actual variant generation and substitution.
    """
    await _require_owned_exam(db, exam_id, current_user)

    rows = await db.fetch(
        """
        SELECT
            p.pool_id,
            p.exam_id,
            p.bank_id,
            qb.bank_name,
            p.questions_to_draw,
            p.difficulty_distribution,
            p.created_at
        FROM exam_question_pool p
        JOIN exam e
          ON e.exam_id = p.exam_id
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN question_bank qb
          ON qb.bank_id = p.bank_id
        WHERE p.exam_id = $1
          AND user_can_access_course(co.course_id, $2)
          AND qb.status = 'active'
        ORDER BY qb.bank_name, p.pool_id
        """,
        exam_id,
        int(current_user["sub"]),
    )

    return [_normalize_question_pool(row) for row in rows]


@router.post(
    "/{exam_id}/question-pools",
    response_model=ExamQuestionPoolResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_exam_question_pool(
    exam_id: int,
    payload: ExamQuestionPoolCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Link an active same-course question bank as an exam construction pool.

    This does not attach every question from the bank and does not generate
    variants. It only stores pool configuration for later generation.
    """
    instructor_id = int(current_user["sub"])
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    eligible_bank = await db.fetchrow(
        """
        SELECT
            qb.bank_id,
            qb.bank_name
        FROM exam e
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN question_bank qb
          ON qb.course_id = co.course_id
        WHERE e.exam_id = $1
          AND user_can_access_course(co.course_id, $2)
          AND user_can_access_course(qb.course_id, $2)
          AND qb.bank_id = $3
          AND qb.status = 'active'
        """,
        exam_id,
        instructor_id,
        payload.bank_id,
    )

    if not eligible_bank:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Question bank is not eligible for this exam",
        )

    existing_pool = await db.fetchrow(
        """
        SELECT pool_id
        FROM exam_question_pool
        WHERE exam_id = $1
          AND bank_id = $2
        """,
        exam_id,
        payload.bank_id,
    )

    if existing_pool:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Question bank is already linked to this exam",
        )

    row = await db.fetchrow(
        """
        INSERT INTO exam_question_pool (
            exam_id,
            bank_id,
            questions_to_draw,
            difficulty_distribution
        )
        VALUES ($1, $2, $3, $4::jsonb)
        RETURNING
            pool_id,
            exam_id,
            bank_id,
            questions_to_draw,
            difficulty_distribution,
            created_at
        """,
        exam_id,
        payload.bank_id,
        payload.questions_to_draw,
        json.dumps(payload.difficulty_distribution),
    )

    pool = _normalize_question_pool(row)
    pool["bank_name"] = eligible_bank["bank_name"]
    await write_audit_log(
        db,
        action="exam.question_pool.add",
        success=True,
        actor_user_id=instructor_id,
        target_type="exam_question_pool",
        target_id=row["pool_id"],
        target_label=eligible_bank["bank_name"],
        details=f"exam_id={exam_id}",
    )
    return pool


@router.delete(
    "/{exam_id}/question-pools/{pool_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_exam_question_pool(
    exam_id: int,
    pool_id: int,
    confirm_mandatory_exclusion: bool = Query(False),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Remove a linked question bank pool from a draft exam.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    mandatory_row = await db.fetchrow(
        """
        WITH target_pool AS (
            SELECT p.pool_id, p.bank_id
            FROM exam_question_pool p
            JOIN exam e ON e.exam_id = p.exam_id
            JOIN course_offering co ON co.offering_id = e.offering_id
            WHERE p.exam_id = $1
              AND p.pool_id = $2
              AND user_can_access_course(co.course_id, $3)
        )
        SELECT
            COUNT(*) FILTER (WHERE q.difficulty = 'easy')::int AS easy,
            COUNT(*) FILTER (WHERE q.difficulty = 'medium')::int AS medium,
            COUNT(*) FILTER (WHERE q.difficulty = 'hard')::int AS hard
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        WHERE eq.exam_id = $1
          AND eq.is_mandatory = TRUE
          AND eq.is_excluded = FALSE
          AND EXISTS (
              SELECT 1
              FROM question_bank_question qbq
              JOIN target_pool tp ON tp.bank_id = qbq.bank_id
              WHERE qbq.question_id = eq.question_id
          )
          AND NOT EXISTS (
              SELECT 1
              FROM question_bank_question other_qbq
              JOIN exam_question_pool other_pool
                ON other_pool.bank_id = other_qbq.bank_id
               AND other_pool.exam_id = $1
              WHERE other_qbq.question_id = eq.question_id
                AND other_pool.pool_id != $2
          )
        """,
        exam_id,
        pool_id,
        int(current_user["sub"]),
    )
    mandatory_conflict = {
        level: int((mandatory_row or {}).get(level) or 0)
        for level in DIFFICULTY_LEVELS
    }
    if any(mandatory_conflict.values()) and not confirm_mandatory_exclusion:
        await _raise_auto_generation_error(
            MandatoryProtectionError(mandatory_conflict)
        )

    row = await db.fetchrow(
        """
        WITH target_pool AS (
            SELECT p.pool_id, p.bank_id
            FROM exam_question_pool p
            JOIN exam e ON e.exam_id = p.exam_id
            JOIN course_offering co ON co.offering_id = e.offering_id
            WHERE p.exam_id = $1
              AND p.pool_id = $2
              AND user_can_access_course(co.course_id, $3)
        ),
        excluded_questions AS (
            UPDATE exam_question eq
            SET is_excluded = TRUE
            WHERE eq.exam_id = $1
              AND EXISTS (
                SELECT 1
                FROM question_bank_question qbq
                JOIN target_pool tp ON tp.bank_id = qbq.bank_id
                WHERE qbq.question_id = eq.question_id
              )
              AND NOT EXISTS (
                SELECT 1
                FROM question_bank_question other_qbq
                JOIN exam_question_pool other_pool
                  ON other_pool.bank_id = other_qbq.bank_id
                 AND other_pool.exam_id = $1
                WHERE other_qbq.question_id = eq.question_id
                  AND other_pool.pool_id != $2
              )
            RETURNING eq.exam_question_id
        )
        DELETE FROM exam_question_pool p
        USING target_pool tp
        WHERE p.pool_id = tp.pool_id
        RETURNING p.pool_id,
                  (SELECT COUNT(*) FROM excluded_questions) AS excluded_question_count
        """,
        exam_id,
        pool_id,
        int(current_user["sub"]),
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question pool not found",
        )

    await write_audit_log(
        db,
        action="exam.question_pool.remove",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="exam_question_pool",
        target_id=pool_id,
        details=(
            f"exam_id={exam_id}; "
            f"excluded_question_count={int(row['excluded_question_count'] or 0)}"
        ),
    )

    return None


@router.get(
    "/{exam_id}/pool-availability",
    response_model=PoolAvailabilityResponse,
)
async def get_pool_availability(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Inspect linked question pools and whether UR2.9 criteria can be satisfied.
    """
    await _require_owned_exam(db, exam_id, current_user)

    validation = await validate_question_pool(db, exam_id)

    config_row = await db.fetchrow(
        """
        SELECT questions_per_exam, difficulty_distribution
        FROM exam_construction_config
        WHERE exam_id = $1
        """,
        exam_id,
    )

    if config_row:
        questions_per_exam = int(config_row["questions_per_exam"])
        distribution = _normalize_construction_config(dict(config_row))[
            "difficulty_distribution"
        ]
    else:
        questions_per_exam = 0
        distribution = {}

    # Deliberately always per difficulty, never in the saved config's buckets:
    # the panel validates the target the instructor is editing *now*, which may
    # have difficulty targeting switched the other way from what was last
    # saved. capacity_total below carries the same number for that case.
    capacity_by_difficulty = await get_pool_capacity(db, exam_id)

    pool_rows = await db.fetch(
        """
        SELECT
            p.pool_id,
            p.bank_id,
            qb.bank_name,
            p.questions_to_draw
        FROM exam_question_pool p
        JOIN exam e ON e.exam_id = p.exam_id
        JOIN course_offering co ON co.offering_id = e.offering_id
        JOIN question_bank qb ON qb.bank_id = p.bank_id
        WHERE p.exam_id = $1
          AND user_can_access_course(co.course_id, $2)
          AND qb.status = 'active'
        ORDER BY qb.bank_name, p.pool_id
        """,
        exam_id,
        int(current_user["sub"]),
    )

    linked_pools = [
        PoolInfoResponse(
            pool_id=row["pool_id"],
            bank_id=row["bank_id"],
            bank_name=row["bank_name"],
            questions_to_draw=row["questions_to_draw"],
        )
        for row in pool_rows
    ]

    return PoolAvailabilityResponse(
        exam_id=exam_id,
        questions_per_exam=questions_per_exam,
        difficulty_distribution=distribution,
        linked_pools=linked_pools,
        total_available=sum(validation.available.values()),
        available_by_difficulty=validation.available,
        required_by_difficulty=validation.required,
        is_valid=validation.is_valid,
        warnings=validation.warnings,
        errors=validation.errors,
        capacity_by_difficulty=capacity_by_difficulty,
        capacity_total=sum(capacity_by_difficulty.values()),
    )


@router.post(
    "/{exam_id}/preview-selection",
    response_model=SelectionPreviewResponse,
)
async def preview_question_selection(
    exam_id: int,
    payload: ExamAutoGenerateRequest | None = None,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Dry-run automatic question selection without attaching questions to the exam.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)
    request = payload or ExamAutoGenerateRequest()

    validation = await validate_question_pool(db, exam_id)
    if not validation.is_valid:
        return _selection_preview_from_validation(validation, [])

    try:
        selections = await select_questions_by_criteria(
            db,
            exam_id,
            seed=request.randomization_seed,
            marks_by_difficulty=_marks_by_difficulty_from_payload(request),
        )
    except (InsufficientQuestionsError, MissingConstructionConfigError, ValueError) as exc:
        await _raise_auto_generation_error(exc)

    return _selection_preview_from_validation(validation, selections)


@router.post(
    "/{exam_id}/auto-generate",
    response_model=ExamAutoGenerateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def auto_generate_exam(
    exam_id: int,
    payload: ExamAutoGenerateRequest | None = None,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Automatically select questions from linked pools and attach them to a draft exam.
    """
    instructor_id = int(current_user["sub"])
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)
    request = payload or ExamAutoGenerateRequest()

    try:
        result = await auto_generate_exam_questions(
            db,
            exam_id,
            seed=request.randomization_seed,
            marks_by_difficulty=_marks_by_difficulty_from_payload(request),
            clear_existing_non_mandatory=request.clear_existing_non_mandatory,
        )
    except (
        ExistingNonMandatoryQuestionsError,
        InsufficientQuestionsError,
        MissingConstructionConfigError,
        ValueError,
    ) as exc:
        await write_audit_log(
            db,
            action="exam.auto_generate",
            success=False,
            actor_user_id=instructor_id,
            target_type="exam",
            target_id=exam_id,
            details=str(exc),
        )
        await _raise_auto_generation_error(exc)

    questions = await _fetch_exam_question_rows(db, exam_id, exam["course_id"])

    await write_audit_log(
        db,
        action="exam.auto_generate",
        success=True,
        actor_user_id=instructor_id,
        target_type="exam",
        target_id=exam_id,
        details=(
            f"Added {result['questions_added']} question(s); "
            f"total {result['total_questions']}"
        ),
    )

    return ExamAutoGenerateResponse(
        exam_id=exam_id,
        questions_added=result["questions_added"],
        mandatory_questions=result["mandatory_questions"],
        total_questions=result["total_questions"],
        total_marks=result["total_marks"],
        difficulty_breakdown=result["difficulty_breakdown"],
        questions=questions,
    )


@router.post(
    "/{exam_id}/questions/reconcile-preview",
    response_model=ReconciliationPreviewResponse,
)
async def reconcile_questions_preview(
    exam_id: int,
    payload: ReconcilePreviewRequest,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Read-only diff between the exam's currently attached questions and a
    proposed questions_per_exam / difficulty_distribution target. Attaches
    or excludes nothing â€” Save Preset calls this first so the instructor
    (or the panel itself) can decide how to proceed before anything changes.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    result = await preview_reconciliation(
        db,
        exam_id,
        payload.questions_per_exam,
        payload.difficulty_distribution,
    )
    return result


@router.post(
    "/{exam_id}/questions/reconcile-apply",
    response_model=ReconciliationApplyResponse,
)
async def reconcile_questions_apply(
    exam_id: int,
    payload: ReconcileApplyRequest,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Reconcile attached questions to a new target and persist the new
    exam_construction_config in the same transaction.
    """
    instructor_id = int(current_user["sub"])
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    try:
        result = await apply_reconciliation(
            db,
            exam_id,
            payload.questions_per_exam,
            payload.difficulty_distribution,
            payload.reinclude_question_ids,
            current_user,
            seed=payload.randomization_seed,
            other_config_fields={
                "number_of_versions": payload.number_of_versions,
                "shuffle_questions": payload.shuffle_questions,
                "shuffle_answers": payload.shuffle_answers,
                "shuffle_strategy": payload.shuffle_strategy,
                "randomization_seed": payload.randomization_seed,
            },
        )
    except (InsufficientQuestionsError, MissingConstructionConfigError, ValueError) as exc:
        await write_audit_log(
            db,
            action="exam.reconcile_questions",
            success=False,
            actor_user_id=instructor_id,
            target_type="exam",
            target_id=exam_id,
            details=str(exc),
        )
        await _raise_auto_generation_error(exc)

    questions = await _fetch_exam_question_rows(db, exam_id, exam["course_id"])

    await write_audit_log(
        db,
        action="exam.reconcile_questions",
        success=True,
        actor_user_id=instructor_id,
        target_type="exam",
        target_id=exam_id,
        details=(
            f"Added {sum(result['added_by_difficulty'].values())} question(s); "
            f"removed {sum(result['removed_by_difficulty'].values())} question(s)"
        ),
    )

    return ReconciliationApplyResponse(
        exam_id=exam_id,
        config=result["new_config"],
        questions=questions,
        removed_mandatory_question_ids=result["removed_mandatory_question_ids"],
        added_by_difficulty=result["added_by_difficulty"],
        removed_by_difficulty=result["removed_by_difficulty"],
    )


@router.get(
    "/{exam_id}/questions",
    response_model=list[ExamQuestionResponse],
)
async def list_exam_questions(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    List questions already attached to an instructor-owned exam.

    Questions are returned in exam order and include their source bank metadata
    so the frontend can show where each attached question came from.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)

    return await _fetch_exam_question_rows(db, exam_id, exam["course_id"])


@router.post(
    "/{exam_id}/questions/bulk",
    response_model=list[ExamQuestionResponse],
    status_code=status.HTTP_201_CREATED,
)
async def bulk_add_exam_questions(
    exam_id: int,
    payload: ExamQuestionBulkCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Attach selected questions to a draft exam.

    This endpoint creates exam_question rows only. It references existing
    questions and does not copy question text, create answer keys, generate
    variants, update marks later, or reorder existing exam questions.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    question_ids = [question.question_id for question in payload.questions]
    question_numbers = [question.question_number for question in payload.questions]

    if len(set(question_ids)) != len(question_ids):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate question_id values are not allowed",
        )

    if len(set(question_numbers)) != len(question_numbers):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate question_number values are not allowed",
        )

    eligible_rows = await db.fetch(
        """
        SELECT DISTINCT
            q.question_id,
            q.points,
            q.difficulty,
            (
                SELECT COUNT(DISTINCT ao.blank_key)
                FROM answer_option ao
                WHERE ao.question_id = q.question_id
                  AND ao.blank_key IS NOT NULL
            ) AS blank_count
        FROM exam e
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN question_bank qb
          ON qb.course_id = co.course_id
        JOIN question_bank_question qbq
          ON qbq.bank_id = qb.bank_id
        JOIN question q
          ON q.question_id = qbq.question_id
        WHERE e.exam_id = $1
          AND qb.status = 'active'
          AND q.status = 'active'
          AND q.question_id = ANY($2::int[])
        """,
        exam_id,
        question_ids,
    )

    eligible_question_ids = {row["question_id"] for row in eligible_rows}
    if eligible_question_ids != set(question_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more questions are not eligible for this exam",
        )

    # Keyed lookup for resolve_default_marks -- used below for any question
    # in this batch whose payload didn't supply an explicit marks value.
    eligible_rows_by_id = {row["question_id"]: row for row in eligible_rows}

    existing_rows = await db.fetch(
        """
        SELECT question_id, question_number
        FROM exam_question
        WHERE exam_id = $1
          AND (
            question_id = ANY($2::int[])
            OR question_number = ANY($3::int[])
          )
        """,
        exam_id,
        question_ids,
        question_numbers,
    )

    requested_question_ids = set(question_ids)
    requested_question_numbers = set(question_numbers)

    existing_question_ids = {
        row["question_id"]
        for row in existing_rows
        if row["question_id"] in requested_question_ids
    }
    existing_question_numbers = {
        row["question_number"]
        for row in existing_rows
        if row["question_number"] in requested_question_numbers
    }

    if existing_question_ids:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="One or more questions are already attached to this exam",
        )

    if existing_question_numbers:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="One or more question numbers are already used in this exam",
        )

    created_ids = []
    for question in payload.questions:
        if question.marks is not None:
            marks = Decimal(str(question.marks))
        else:
            eligible_row = eligible_rows_by_id[question.question_id]
            marks = resolve_default_marks(
                eligible_row["points"],
                eligible_row["difficulty"],
                blank_count=eligible_row["blank_count"],
            )

        row = await db.fetchrow(
            """
            INSERT INTO exam_question (
                exam_id,
                question_id,
                question_number,
                marks,
                is_mandatory,
                is_excluded,
                grading_mode
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING exam_question_id
            """,
            exam_id,
            question.question_id,
            question.question_number,
            marks,
            question.is_mandatory,
            question.is_excluded,
            question.grading_mode,
        )
        created_ids.append(row["exam_question_id"])

    created = await _fetch_exam_question_rows(
        db,
        exam_id,
        exam["course_id"],
        exam_question_ids=created_ids,
    )
    await write_audit_log(
        db,
        action="exam.question.bulk_add",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="exam",
        target_id=exam_id,
        details=f"added={len(created_ids)}",
    )
    return created



@router.patch(
    "/{exam_id}/questions/reorder",
    response_model=list[ExamQuestionResponse],
)
async def reorder_exam_questions(
    exam_id: int,
    payload: ExamQuestionReorder,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Reorder attached questions for a draft exam.

    This endpoint only updates question_number values for existing
    exam_question rows. It does not attach new questions, remove questions,
    change marks, edit question text, or generate variants.
    """
    instructor_id = int(current_user["sub"])
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    exam_question_ids = [
        question.exam_question_id for question in payload.questions
    ]
    question_numbers = [
        question.question_number for question in payload.questions
    ]

    if len(set(exam_question_ids)) != len(exam_question_ids):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate exam_question_id values are not allowed",
        )

    if len(set(question_numbers)) != len(question_numbers):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate question_number values are not allowed",
        )

    existing_rows = await db.fetch(
        """
        SELECT eq.exam_question_id
        FROM exam_question eq
        JOIN exam e
          ON e.exam_id = eq.exam_id
        JOIN course_offering co ON co.offering_id = e.offering_id
        WHERE eq.exam_id = $1
          AND user_can_access_course(co.course_id, $2)
          AND eq.exam_question_id = ANY($3::int[])
        """,
        exam_id,
        instructor_id,
        exam_question_ids,
    )

    existing_ids = {row["exam_question_id"] for row in existing_rows}
    if existing_ids != set(exam_question_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more exam questions were not found",
        )

    conflicting_rows = await db.fetch(
        """
        SELECT exam_question_id
        FROM exam_question
        WHERE exam_id = $1
          AND question_number = ANY($2::int[])
          AND exam_question_id <> ALL($3::int[])
        """,
        exam_id,
        question_numbers,
        exam_question_ids,
    )

    if conflicting_rows:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="One or more question numbers are already used in this exam",
        )

    # Move touched rows out of the positive question_number space first, then
    # back into their final numbers. This avoids transient UNIQUE
    # (exam_id, question_number) conflicts in Postgres when swapping existing
    # positions, e.g. 1 -> 2 and 2 -> 1.
    #
    # Each pass builds its own args list so every placeholder referenced in
    # its query text is present in that call's argument list â€” asyncpg cannot
    # infer the type of a parameter that isn't used anywhere in the query.
    temporary_args = [exam_id, instructor_id]
    temporary_case_clauses = []
    final_args = [exam_id, instructor_id]
    final_case_clauses = []

    for question in payload.questions:
        temporary_id_index = len(temporary_args) + 1
        temporary_number_index = len(temporary_args) + 2
        temporary_args.extend([
            question.exam_question_id,
            -question.exam_question_id,
        ])
        temporary_case_clauses.append(
            f"WHEN ${temporary_id_index} THEN ${temporary_number_index}"
        )

        final_id_index = len(final_args) + 1
        final_number_index = len(final_args) + 2
        final_args.extend([
            question.exam_question_id,
            question.question_number,
        ])
        final_case_clauses.append(
            f"WHEN ${final_id_index} THEN ${final_number_index}"
        )

    temporary_ids_index = len(temporary_args) + 1
    temporary_args.append(exam_question_ids)

    final_ids_index = len(final_args) + 1
    final_args.append(exam_question_ids)

    async with db.transaction():
        await db.fetch(
            f"""
            UPDATE exam_question eq
            SET question_number = CASE eq.exam_question_id
                {' '.join(temporary_case_clauses)}
                ELSE eq.question_number
            END
            FROM exam e
            JOIN course_offering co ON co.offering_id = e.offering_id
            WHERE eq.exam_id = e.exam_id
              AND eq.exam_id = $1
              AND user_can_access_course(co.course_id, $2)
              AND eq.exam_question_id = ANY(${temporary_ids_index}::int[])
            RETURNING eq.exam_question_id
            """,
            *temporary_args,
        )

        await db.fetch(
            f"""
            UPDATE exam_question eq
            SET question_number = CASE eq.exam_question_id
                {' '.join(final_case_clauses)}
                ELSE eq.question_number
            END
            FROM exam e
            JOIN course_offering co ON co.offering_id = e.offering_id
            WHERE eq.exam_id = e.exam_id
              AND eq.exam_id = $1
              AND user_can_access_course(co.course_id, $2)
              AND eq.exam_question_id = ANY(${final_ids_index}::int[])
            RETURNING eq.exam_question_id
            """,
            *final_args,
        )

    rows = await _fetch_exam_question_rows(db, exam_id, exam["course_id"])
    await write_audit_log(
        db,
        action="exam.question.reorder",
        success=True,
        actor_user_id=instructor_id,
        target_type="exam",
        target_id=exam_id,
        details=f"updated={len(exam_question_ids)}",
    )
    return rows


@router.patch(
    "/{exam_id}/questions/grading-mode",
    response_model=list[ExamQuestionResponse],
)
async def bulk_update_exam_question_grading_mode(
    exam_id: int,
    payload: ExamQuestionBulkGradingUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Apply one grading mode to every question attached to a draft exam.
    """
    instructor_id = int(current_user["sub"])
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    await db.execute(
        """
        UPDATE exam_question eq
        SET grading_mode = $3
        FROM exam e
        JOIN course_offering co ON co.offering_id = e.offering_id
        WHERE eq.exam_id = e.exam_id
          AND eq.exam_id = $1
          AND user_can_access_course(co.course_id, $2)
        """,
        exam_id,
        instructor_id,
        payload.grading_mode,
    )

    rows = await _fetch_exam_question_rows(db, exam_id, exam["course_id"])
    await write_audit_log(
        db,
        action="exam.question.grading_mode.update",
        success=True,
        actor_user_id=instructor_id,
        target_type="exam",
        target_id=exam_id,
        details=f"grading_mode={payload.grading_mode}",
    )
    return rows


@router.patch(
    "/{exam_id}/questions/{exam_question_id}",
    response_model=ExamQuestionResponse,
)
async def update_exam_question(
    exam_id: int,
    exam_question_id: int,
    payload: ExamQuestionUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Update marks, order, mandatory status, and/or grading mode for one attached question in a draft exam.

    This endpoint only updates the exam_question join row. It does not edit
    the underlying question bank question, answer options, exam shell metadata,
    status lifecycle, variants, or answer keys.
    """
    instructor_id = int(current_user["sub"])
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    if (
        payload.question_number is None
        and payload.marks is None
        and payload.is_mandatory is None
        and payload.is_excluded is None
        and payload.is_user_excluded is None
        and payload.grading_mode is None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "At least one of question_number, marks, is_mandatory, is_excluded, "
                "is_user_excluded, or grading_mode is required"
            ),
        )

    if payload.question_number is not None:
        conflicting_row = await db.fetchrow(
            """
            SELECT exam_question_id
            FROM exam_question
            WHERE exam_id = $1
              AND question_number = $2
              AND exam_question_id <> $3
            """,
            exam_id,
            payload.question_number,
            exam_question_id,
        )

        if conflicting_row:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Question number is already used in this exam",
            )

    # A user exclusion is one semantic operation even though it is stored in
    # two flags for backwards compatibility. Enforce it server-side too so a
    # direct or stale API caller cannot leave a user-excluded row included or
    # mandatory.
    effective_is_mandatory = payload.is_mandatory
    effective_is_excluded = payload.is_excluded
    if payload.is_user_excluded is True:
        effective_is_mandatory = False
        effective_is_excluded = True

    row = await db.fetchrow(
        """
        UPDATE exam_question eq
        SET
            question_number = COALESCE($4, eq.question_number),
            marks = COALESCE($5, eq.marks),
            is_mandatory = COALESCE($6, eq.is_mandatory)
            , is_excluded = COALESCE($7, eq.is_excluded),
            is_user_excluded = COALESCE($9, eq.is_user_excluded),
            grading_mode = COALESCE($8, eq.grading_mode)
        FROM exam e
        JOIN course_offering co ON co.offering_id = e.offering_id
        WHERE eq.exam_id = e.exam_id
          AND eq.exam_id = $1
          AND eq.exam_question_id = $2
          AND user_can_access_course(co.course_id, $3)
        RETURNING eq.exam_question_id
        """,
        exam_id,
        exam_question_id,
        instructor_id,
        payload.question_number,
        payload.marks,
        effective_is_mandatory,
        effective_is_excluded,
        payload.grading_mode,
        payload.is_user_excluded,
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam question not found",
        )

    rows = await _fetch_exam_question_rows(
        db,
        exam_id,
        exam["course_id"],
        exam_question_ids=[exam_question_id],
    )

    await write_audit_log(
        db,
        action="exam.question.update",
        success=True,
        actor_user_id=instructor_id,
        target_type="exam_question",
        target_id=exam_question_id,
        details=f"exam_id={exam_id}",
    )

    return rows[0]



@router.delete(
    "/{exam_id}/questions/{exam_question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_exam_question(
    exam_id: int,
    exam_question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Remove an attached question from a draft exam.

    The exam and exam_question must both belong to the current instructor's
    exam. Missing exams, non-owned exams, and non-owned exam_question rows are
    returned as 404 to avoid leaking another instructor's data.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _require_draft_exam(exam)

    row = await db.fetchrow(
        """
        DELETE FROM exam_question eq
        USING exam e
        JOIN course_offering co ON co.offering_id = e.offering_id
        WHERE eq.exam_id = e.exam_id
          AND eq.exam_id = $1
          AND eq.exam_question_id = $2
          AND user_can_access_course(co.course_id, $3)
        RETURNING eq.exam_question_id
        """,
        exam_id,
        exam_question_id,
        int(current_user["sub"]),
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam question not found",
        )

    await write_audit_log(
        db,
        action="exam.question.remove",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="exam_question",
        target_id=exam_question_id,
        details=f"exam_id={exam_id}",
    )

    return None

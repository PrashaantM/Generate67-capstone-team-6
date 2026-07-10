from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import get_current_user, require_instructor, require_owner
from app.database import get_db
from app.schemas.exams import ExamCreate, ExamResponse, ExamUpdate
from app.schemas.variants import (
    ActivateGenerationRequest,
    ActivateGenerationResponse,
    DeleteGenerationResponse,
    GenerateVariantsRequest,
    GenerateVariantsResponse,
    GenerationSessionListResponse,
    GenerationSessionResponse,
    RegenerateVariantsRequest,
    RegenerateVariantsResponse,
    VariantAnswerKeyResponse,
    VariantDetailResponse,
    VariantResponse,
)
from app.services.variant_generation import (
    ExamNotFinalizedError,
    GenerationHasAssignmentsError,
    GenerationIsActiveError,
    GenerationNotFoundError,
    NoExamQuestionsError,
    VariantsAlreadyExistError,
    activate_generation,
    delete_archived_generation,
    generate_variants_for_exam,
    get_generation_session,
    list_generation_sessions,
)
from app.services.variant_shuffle import OPTIMAL_VARIANT_STRATEGY
from app.services.audit_log import write_audit_log

router = APIRouter(prefix="/exams", tags=["exams"])

_EXAM_OWNER_SELECT = """
    SELECT
        exam_id,
        offering_id,
        created_by_user_id,
        exam_title,
        exam_date,
        instructions,
        total_marks,
        status,
        created_at
    FROM exam
    WHERE exam_id = $1
"""

_VARIANT_SELECT = """
    SELECT
        ev.variant_id,
        ev.exam_id,
        ev.variant_label,
        ev.status,
        ev.generated_at,
        ev.generation_id,
        vgs.is_active as generation_is_active
    FROM exam_variant ev
    LEFT JOIN variant_generation_session vgs ON vgs.generation_id = ev.generation_id
    WHERE ev.exam_id = $1
    ORDER BY ev.generated_at ASC, ev.variant_label, ev.variant_id
"""

_VARIANT_DETAIL_SELECT = """
    SELECT
        variant_id,
        exam_id,
        variant_label,
        status,
        generated_at
    FROM exam_variant
    WHERE variant_id = $1 AND exam_id = $2
"""

_VARIANT_DETAIL_ROWS_SELECT = """
    SELECT
        vq.question_number AS question_number,
        q.question_text AS question_text,
        vao.option_label AS option_label,
        ao.option_text AS option_text
    FROM variant_question vq
    JOIN exam_question eq ON eq.exam_question_id = vq.exam_question_id
    JOIN question q ON q.question_id = eq.question_id
    JOIN variant_answer_option vao ON vao.variant_question_id = vq.variant_question_id
    JOIN answer_option ao ON ao.answer_option_id = vao.answer_option_id
    WHERE vq.variant_id = $1
    ORDER BY vq.question_number, vao.option_label
"""



_VARIANT_ANSWER_KEY_ROWS_SELECT = """
    SELECT
        vq.variant_question_id AS variant_question_id,
        vq.question_number AS question_number,
        q.question_text AS question_text,
        vao.option_label AS option_label,
        ao.option_text AS option_text,
        ao.is_correct AS is_correct
    FROM variant_question vq
    JOIN exam_question eq ON eq.exam_question_id = vq.exam_question_id
    JOIN question q ON q.question_id = eq.question_id
    LEFT JOIN variant_answer_option vao ON vao.variant_question_id = vq.variant_question_id
    LEFT JOIN answer_option ao ON ao.answer_option_id = vao.answer_option_id
    WHERE vq.variant_id = $1
    ORDER BY vq.question_number, vao.option_label
"""



async def _require_owned_offering(db, offering_id: int, user_id: int) -> None:
    row = await db.fetchrow(
        """
        SELECT co.offering_id
        FROM course_offering co
        JOIN course c ON c.course_id = co.course_id
        WHERE co.offering_id = $1
          AND c.created_by_user_id = $2
        """,
        offering_id,
        user_id,
    )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )


async def _require_owned_exam(db, exam_id: int, current_user: dict) -> dict:
    row = await db.fetchrow(_EXAM_OWNER_SELECT, exam_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam not found",
        )
    require_owner(row["created_by_user_id"], current_user)
    return dict(row)


def _variants_response(
    exam_id: int,
    count: int,
    variants: list[VariantResponse],
):
    payload = {
        "exam_id": exam_id,
        "count": count,
        "strategy": OPTIMAL_VARIANT_STRATEGY,
        "variants": variants,
    }
    return payload


async def _fetch_variant_version_map(db, exam_id: int) -> dict:
    """Map each generation batch to V2, V3, ... (V1 is the original exam)."""
    rows = await db.fetch(
        """
        SELECT generation_id, MIN(generated_at) AS min_at
        FROM exam_variant
        WHERE exam_id = $1
        GROUP BY generation_id
        ORDER BY min_at
        """,
        exam_id,
    )
    version_map: dict = {}
    for index, row in enumerate(rows, start=2):
        key = row["generation_id"] if row["generation_id"] is not None else "legacy"
        version_map[key] = index
    return version_map


def _attach_variant_version_numbers(rows, version_map: dict) -> list[dict]:
    result: list[dict] = []
    for row in rows:
        payload = dict(row)
        key = (
            payload["generation_id"]
            if payload.get("generation_id") is not None
            else "legacy"
        )
        payload["version_number"] = version_map.get(key)
        result.append(payload)
    return result



def _validate_exam_date_not_before_tomorrow(exam_date: date | None) -> None:
    if exam_date is None:
        return

    tomorrow = date.today() + timedelta(days=1)
    if exam_date < tomorrow:
        raise HTTPException(
            status_code=400,
            detail="Exam date must be tomorrow or later.",
        )


@router.get("", response_model=list[ExamResponse])
async def list_exams(
    status: Optional[Literal["draft", "finalized", "archived"]] = None,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Gets all exams created by the current user, optionally filtered by status.
    """
    user_id = int(current_user["sub"])

    if status is None:
        rows = await db.fetch(
            """
            SELECT
                exam_id,
                offering_id,
                created_by_user_id,
                exam_title,
                exam_date,
                instructions,
                total_marks,
                status,
                created_at
            FROM exam
            WHERE created_by_user_id = $1
            ORDER BY created_at DESC
            """,
            user_id,
        )
    else:
        rows = await db.fetch(
            """
            SELECT
                exam_id,
                offering_id,
                created_by_user_id,
                exam_title,
                exam_date,
                instructions,
                total_marks,
                status,
                created_at
            FROM exam
            WHERE created_by_user_id = $1 AND status = $2
            ORDER BY created_at DESC
            """,
            user_id,
            status,
        )

    return [dict(row) for row in rows]


@router.post("", response_model=ExamResponse, status_code=201)
async def create_exam(
    exam: ExamCreate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Create a new exam with draft status.
    """
    user_id = int(current_user["sub"])
    await _require_owned_offering(db, exam.offering_id, user_id)

    _validate_exam_date_not_before_tomorrow(exam.exam_date)


    row = await db.fetchrow(
        """
        INSERT INTO exam (
            offering_id,
            created_by_user_id,
            exam_title,
            exam_date,
            instructions,
            total_marks,
            status
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'draft')
        RETURNING
            exam_id,
            offering_id,
            created_by_user_id,
            exam_title,
            exam_date,
            instructions,
            total_marks,
            status,
            created_at
        """,
        exam.offering_id,
        user_id,
        exam.exam_title,
        exam.exam_date,
        exam.instructions,
        exam.total_marks,
    )

    return dict(row)


#add get to get a specific exam by its ID, ensuring it belongs to the current user.
# This will be useful for the frontend when viewing or editing an exam.
@router.get("/{exam_id}", response_model=ExamResponse)
async def get_exam(
    exam_id: int,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Get a specific exam by its ID.
    """
    user_id = int(current_user["sub"])

    row = await db.fetchrow(
        """
        SELECT
            exam_id,
            offering_id,
            created_by_user_id,
            exam_title,
            exam_date,
            instructions,
            total_marks,
            status,
            created_at
        FROM exam
        WHERE exam_id = $1 AND created_by_user_id = $2
        """,
        exam_id,
        user_id,
    )

    if not row:
        raise HTTPException(status_code=404, detail="Exam not found")

    return dict(row)


# This endpoint allows updating an existing exam.
# It checks that the exam belongs to the current user and then updates the provided fields.

@router.patch("/{exam_id}", response_model=ExamResponse)
async def update_exam(
    exam_id: int,
    exam_update: ExamUpdate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Update an existing exam.
    """
    user_id = int(current_user["sub"])
    fields_set = exam_update.model_fields_set

    if "exam_date" in fields_set:
        _validate_exam_date_not_before_tomorrow(exam_update.exam_date)


    if "offering_id" in fields_set:
        raise HTTPException(
            status_code=400,
            detail="Offering cannot be changed after exam creation.",
        )

    row = await db.fetchrow(
        """
        UPDATE exam
        SET
            exam_title = CASE
                WHEN $1::boolean THEN $2::text
                ELSE exam_title
            END,
            exam_date = CASE
                WHEN $3::boolean THEN $4::date
                ELSE exam_date
            END,
            total_marks = CASE
                WHEN $5::boolean THEN $6::numeric
                ELSE total_marks
            END,
            instructions = CASE
                WHEN $7::boolean THEN $8::text
                ELSE instructions
            END,
            status = CASE
                WHEN $9::boolean THEN $10::text
                ELSE status
            END
        WHERE exam_id = $11 AND created_by_user_id = $12
        RETURNING
            exam_id,
            offering_id,
            created_by_user_id,
            exam_title,
            exam_date,
            instructions,
            total_marks,
            status,
            created_at
        """,
        "exam_title" in fields_set,
        exam_update.exam_title,
        "exam_date" in fields_set,
        exam_update.exam_date,
        "total_marks" in fields_set,
        exam_update.total_marks,
        "instructions" in fields_set,
        exam_update.instructions,
        "status" in fields_set,
        exam_update.status,
        exam_id,
        user_id,
    )

    if not row:
        raise HTTPException(status_code=404, detail="Exam not found or you do not have permission")

    if "status" in fields_set and exam_update.status == "archived":
        await write_audit_log(
            db,
            action="exam.archive",
            success=True,
            actor_user_id=user_id,
            target_type="exam",
            target_id=row["exam_id"],
            target_label=row["exam_title"],
        )

    return dict(row)


@router.post(
    "/{exam_id}/generate-variants",
    response_model=GenerateVariantsResponse,
    status_code=status.HTTP_201_CREATED,
)
async def generate_exam_variants(
    exam_id: int,
    payload: GenerateVariantsRequest,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Generate randomized exam variants (FR13.1–FR13.5).

    Persists rows to exam_variant, variant_question, and variant_answer_option.
    
    Issue #4: Now creates generation session for history tracking.
    """
    await _require_owned_exam(db, exam_id, current_user)
    user_id = int(current_user["sub"])
    try:
        variants = await generate_variants_for_exam(
            db,
            exam_id,
            payload.count,
            payload.strategy,
            replace_existing=False,
            user_id=user_id,
        )
    except ExamNotFinalizedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except NoExamQuestionsError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except VariantsAlreadyExistError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    version_map = await _fetch_variant_version_map(db, exam_id)
    new_rows = await db.fetch(
        """
        SELECT
            ev.variant_id,
            ev.exam_id,
            ev.variant_label,
            ev.status,
            ev.generated_at,
            ev.generation_id
        FROM exam_variant ev
        WHERE ev.variant_id = ANY($1::int[])
        ORDER BY ev.variant_label
        """,
        [variant.variant_id for variant in variants],
    )
    versioned_variants = [
        VariantResponse(**row)
        for row in _attach_variant_version_numbers(new_rows, version_map)
    ]

    return GenerateVariantsResponse(
        **_variants_response(exam_id, payload.count, versioned_variants)
    )


@router.get("/{exam_id}/variants", response_model=list[VariantResponse])
async def list_exam_variants(
    exam_id: int,
    generation_id: Optional[int] = None,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    List generated variants for an owned exam.

    Returns all variants across generations so instructors can see every
    generated copy. Assignment and export still resolve variants by variant_id.
    Use generation_id to filter to a specific generation when needed.
    """
    await _require_owned_exam(db, exam_id, current_user)
    version_map = await _fetch_variant_version_map(db, exam_id)
    
    if generation_id is not None:
        # Fetch variants from specific generation
        rows = await db.fetch(
            """
            SELECT
                ev.variant_id,
                ev.exam_id,
                ev.variant_label,
                ev.status,
                ev.generated_at,
                ev.generation_id
            FROM exam_variant ev
            WHERE ev.exam_id = $1 AND ev.generation_id = $2
            ORDER BY ev.variant_label
            """,
            exam_id,
            generation_id,
        )
    else:
        # Fetch active generation variants (default behavior)
        rows = await db.fetch(_VARIANT_SELECT, exam_id)
    
    return _attach_variant_version_numbers(rows, version_map)


@router.get(
    "/{exam_id}/variants/{variant_id}",
    response_model=VariantDetailResponse,
)
async def get_exam_variant_detail(
    exam_id: int,
    variant_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Return one variant's student-facing paper for preview (FR13.7).

    Questions are ordered by the variant's shuffled question order and answer
    options carry the variant's shuffled labels. Correct answers are not
    included so this preview matches the student copy.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)

    variant_row = await db.fetchrow(_VARIANT_DETAIL_SELECT, variant_id, exam_id)
    if variant_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Variant not found",
        )

    rows = await db.fetch(_VARIANT_DETAIL_ROWS_SELECT, variant_id)

    questions: list[dict] = []
    by_number: dict[int, dict] = {}
    for row in rows:
        question = by_number.get(row["question_number"])
        if question is None:
            question = {
                "question_number": row["question_number"],
                "question_text": row["question_text"],
                "answer_options": [],
            }
            by_number[row["question_number"]] = question
            questions.append(question)
        question["answer_options"].append(
            {
                "option_label": row["option_label"],
                "option_text": row["option_text"],
            }
        )

    return VariantDetailResponse(
        variant_id=variant_row["variant_id"],
        exam_id=variant_row["exam_id"],
        variant_label=variant_row["variant_label"],
        status=variant_row["status"],
        generated_at=variant_row["generated_at"],
        exam_title=exam["exam_title"],
        instructions=exam.get("instructions"),
        questions=questions,
    )



@router.get(
    "/{exam_id}/variants/{variant_id}/answer-key",
    response_model=VariantAnswerKeyResponse,
)
async def get_variant_answer_key(
    exam_id: int,
    variant_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Return and validate the generated answer key for one exam variant.

    The answer key is derived from the same variant_answer_option ->
    answer_option.is_correct mapping used by exports and result grading.
    """
    async with db.transaction():
        exam = await _require_owned_exam(db, exam_id, current_user)

        variant_row = await db.fetchrow(_VARIANT_DETAIL_SELECT, variant_id, exam_id)
        if variant_row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Variant not found",
            )

        rows = await db.fetch(_VARIANT_ANSWER_KEY_ROWS_SELECT, variant_id)
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Variant has no questions",
            )

    questions_by_number: dict[int, dict] = {}
    issues: list[dict] = []

    for row in rows:
        question_number = row["question_number"]
        question = questions_by_number.setdefault(
            question_number,
            {
                "question_number": question_number,
                "question_text": row["question_text"],
                "correct_labels": [],
                "correct_options": [],
                "_has_any_option": False,
            },
        )

        if row["option_label"] is not None:
            question["_has_any_option"] = True

        if row["is_correct"] is True:
            question["correct_labels"].append(row["option_label"])
            question["correct_options"].append(
                {
                    "option_label": row["option_label"],
                    "option_text": row["option_text"],
                }
            )

    answer_key_questions = []
    for question in questions_by_number.values():
        question_issues = []

        if not question["_has_any_option"]:
            question_issues.append("No answer options are mapped for this variant question.")

        if not question["correct_labels"]:
            question_issues.append("No correct answer is mapped for this variant question.")

        for issue in question_issues:
            issues.append(
                {
                    "question_number": question["question_number"],
                    "issue": issue,
                }
            )

        answer_key_questions.append(
            {
                "question_number": question["question_number"],
                "question_text": question["question_text"],
                "correct_labels": question["correct_labels"],
                "correct_options": question["correct_options"],
                "is_valid": len(question_issues) == 0,
            }
        )

    return {
        "variant_id": variant_row["variant_id"],
        "exam_id": variant_row["exam_id"],
        "variant_label": variant_row["variant_label"],
        "status": variant_row["status"],
        "generated_at": variant_row["generated_at"],
        "exam_title": exam["exam_title"],
        "is_valid": len(issues) == 0,
        "issue_count": len(issues),
        "issues": issues,
        "questions": answer_key_questions,
    }


@router.patch(
    "/{exam_id}/variants",
    response_model=RegenerateVariantsResponse,
)
async def regenerate_exam_variants(
    exam_id: int,
    payload: RegenerateVariantsRequest,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Archive existing variants and generate a fresh set.
    
    Issue #4: Archives previous generation instead of deleting,
    preserving history for student-variant tracking and answer keys.
    """
    await _require_owned_exam(db, exam_id, current_user)
    user_id = int(current_user["sub"])
    try:
        variants = await generate_variants_for_exam(
            db,
            exam_id,
            payload.count,
            payload.strategy,
            replace_existing=True,
            user_id=user_id,
        )
    except ExamNotFinalizedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except NoExamQuestionsError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    return RegenerateVariantsResponse(
        **_variants_response(exam_id, payload.count, variants)
    )


# ============================================================================
# Issue #4, Sub-task 4.3: Variant Generation History Endpoints
# ============================================================================


@router.get(
    "/{exam_id}/variant-generations",
    response_model=GenerationSessionListResponse,
)
async def list_generation_history(
    exam_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    List all variant generation sessions for an exam (Issue #4, Sub-task 4.3).
    
    Returns both active and archived generations with metadata:
    - Who generated the variants
    - When they were generated
    - Generation parameters (count, strategy)
    - Number of variants in each generation
    - Active status
    
    Requirements: UR2.7 (manage variants), FR1.4 (audit trail)
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    generations = await list_generation_sessions(db, exam_id)
    
    return GenerationSessionListResponse(
        exam_id=exam_id,
        exam_title=exam["exam_title"],
        generations=[GenerationSessionResponse(**gen) for gen in generations],
    )


@router.post(
    "/{exam_id}/variant-generations/{generation_id}/activate",
    response_model=ActivateGenerationResponse,
)
async def activate_archived_generation(
    exam_id: int,
    generation_id: int,
    payload: ActivateGenerationRequest,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Activate (restore) an archived generation (Issue #4, Sub-task 4.3).
    
    Archives the current active generation and marks the specified generation
    as active. This allows instructors to restore a previous variant set if
    they made a mistake or want to revert changes.
    
    Safety: Only works if no results have been uploaded for current generation.
    
    Requirements: UR2.7 (restore variants), FR1.4 (audit trail)
    """
    await _require_owned_exam(db, exam_id, current_user)
    
    try:
        restored_exam_id = await activate_generation(
            db, generation_id, payload.notes
        )
        
        if restored_exam_id != exam_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Generation {generation_id} belongs to different exam",
            )
        
        # Get updated generation info
        gen = await get_generation_session(db, generation_id)
        
        # Write audit log
        await write_audit_log(
            db,
            user_id=int(current_user["sub"]),
            action="activate_generation",
            resource_type="variant_generation",
            resource_id=generation_id,
            details={
                "exam_id": exam_id,
                "generation_id": generation_id,
                "variant_count": gen["variant_count"],
                "notes": payload.notes,
            },
        )
        
        return ActivateGenerationResponse(
            generation_id=generation_id,
            exam_id=exam_id,
            is_active=True,
            variant_count=gen["variant_count"],
            message=f"Generation {generation_id} activated successfully. "
                   f"{gen['variant_count']} variants are now active.",
        )
    
    except GenerationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except GenerationIsActiveError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.delete(
    "/{exam_id}/variant-generations/{generation_id}",
    response_model=DeleteGenerationResponse,
)
async def delete_generation(
    exam_id: int,
    generation_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Permanently delete an archived generation (Issue #4, Sub-task 4.3).
    
    Deletes a generation and all its variants. Includes safety checks:
    - Generation must not be active (archive it first)
    - No student assignments to variants in this generation
    - No results uploaded for variants in this generation
    
    This operation is permanent and cannot be undone.
    
    Requirements: UR2.7 (manage variants), data integrity
    """
    await _require_owned_exam(db, exam_id, current_user)
    
    try:
        deleted_exam_id, variant_count = await delete_archived_generation(
            db, generation_id
        )
        
        if deleted_exam_id != exam_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Generation {generation_id} belongs to different exam",
            )
        
        # Write audit log
        await write_audit_log(
            db,
            user_id=int(current_user["sub"]),
            action="delete_generation",
            resource_type="variant_generation",
            resource_id=generation_id,
            details={
                "exam_id": exam_id,
                "generation_id": generation_id,
                "deleted_variant_count": variant_count,
            },
        )
        
        return DeleteGenerationResponse(
            generation_id=generation_id,
            exam_id=exam_id,
            deleted_variant_count=variant_count,
            message=f"Generation {generation_id} and {variant_count} variants deleted successfully.",
        )
    
    except GenerationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except GenerationIsActiveError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except GenerationHasAssignmentsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

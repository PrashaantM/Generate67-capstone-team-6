"""
Manual grading endpoints for short answer and fill in the blank responses.

Reached from the analysis workspace: a scanner cannot score a written answer,
so those responses arrive unscored and an instructor or TA enters their marks
here. See app/services/manual_grading.py for the two ideas the flow rests on
(application-level claim leases, and rewriting the stored score on every
change).
"""

import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth_utils import require_course_staff, require_instructor
from app.database import get_db
from app.schemas.questions import MANUALLY_GRADED_QUESTION_TYPES
from app.schemas.grading import (
    ClaimRequest,
    ConfirmBatchRequest,
    ConfirmBatchResponse,
    GradeHistoryResponse,
    GradingQueueResponse,
    GradingSessionResponse,
    RecordRemainingRequest,
    RegradeRequest,
    ResponseSearchItem,
)
from app.services.audit_log import write_audit_log
from app.services.course_access import record_ta_access, require_exam_access
from app.services.manual_grading import (
    CLAIM_MINUTES,
    DEFAULT_BATCH_SIZE,
    expire_stale_claims,
    fetch_accepted_answers,
    fetch_question_blank_keys,
    finish_grading_write,
    load_manual_exam_question,
    settle_response_marks,
)


router = APIRouter(prefix="/grading", tags=["grading"])

#: TA permission key for grading. Deliberately separate from the read-only
#: can_view_* flags: letting a TA see results must not by itself let them
#: change scores, and withdrawing grading later must not withdraw results
#: access along with it.
GRADING_PERMISSION = "grading"


def _to_float(value) -> float:
    return float(value or 0)


def _decimal(value) -> Decimal:
    return Decimal(str(value))


async def _require_grading_access(db: Any, exam_id: int, current_user: dict) -> None:
    await require_exam_access(
        db,
        exam_id,
        int(current_user["sub"]),
        GRADING_PERMISSION,
    )


async def _load_claimed_responses(
    db: Any,
    response_ids: list[int],
) -> list[dict]:
    """Student and current-mark detail for a set of responses, in queue order."""
    if not response_ids:
        return []

    rows = await db.fetch(
        """
        SELECT
            sqr.student_question_response_id,
            sqr.grading_status,
            sqr.marks_awarded,
            sqr.response_text,
            sqr.grader_comment,
            s.student_id,
            s.student_number,
            s.first_name,
            s.last_name,
            ev.variant_label,
            COALESCE(
                (
                    SELECT JSON_AGG(
                        JSON_BUILD_OBJECT(
                            'blank_key', srb.blank_key,
                            'marks_awarded', srb.marks_awarded
                        )
                        ORDER BY srb.blank_key
                    )
                    FROM student_response_blank srb
                    WHERE srb.student_question_response_id =
                        sqr.student_question_response_id
                ),
                '[]'
            ) AS blanks
        FROM student_question_response sqr
        JOIN student_exam_result ser
            ON ser.student_exam_result_id = sqr.student_exam_result_id
        JOIN student s ON s.student_id = ser.student_id
        JOIN exam_variant ev ON ev.variant_id = ser.variant_id
        WHERE sqr.student_question_response_id = ANY($1::int[])
        ORDER BY s.student_number
        """,
        response_ids,
    )

    responses = []
    for row in rows:
        blanks = row["blanks"]
        if isinstance(blanks, str):
            blanks = json.loads(blanks)
        responses.append(
            {
                **dict(row),
                "marks_awarded": _to_float(row["marks_awarded"]),
                "blanks": [
                    {
                        "blank_key": blank["blank_key"],
                        "marks_awarded": _to_float(blank["marks_awarded"]),
                    }
                    for blank in blanks
                ],
            }
        )
    return responses


async def _count_progress(db: Any, exam_question_id: int) -> dict:
    row = await db.fetchrow(
        """
        SELECT
            COUNT(*)::int AS response_count,
            COUNT(*) FILTER (
                WHERE sqr.grading_status = 'pending'
            )::int AS awaiting_count
        FROM student_question_response sqr
        JOIN variant_question vq
            ON vq.variant_question_id = sqr.variant_question_id
        JOIN student_exam_result ser
            ON ser.student_exam_result_id = sqr.student_exam_result_id
        JOIN result_upload ru ON ru.upload_id = ser.upload_id
        WHERE vq.exam_question_id = $1
          AND ru.status = 'processed'
        """,
        exam_question_id,
    )
    response_count = int(row["response_count"])
    awaiting_count = int(row["awaiting_count"])
    return {
        "response_count": response_count,
        "graded_count": response_count - awaiting_count,
        "awaiting_count": awaiting_count,
        "is_fully_graded": response_count > 0 and awaiting_count == 0,
    }


@router.get(
    "/exams/{exam_id}/questions",
    response_model=GradingQueueResponse,
)
async def list_grading_queue(
    exam_id: int,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Per-question grading progress, the entry point for the grading screen.

    Graders normally split an exam by question rather than by student, so this
    list -- not the claim mechanism -- is what the workflow is built around.
    """
    await _require_grading_access(db, exam_id, current_user)
    await expire_stale_claims(db)

    rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            eq.question_number,
            eq.marks,
            q.question_id,
            q.question_text,
            COALESCE(q.question_type, 'mc') AS question_type,
            COUNT(sqr.student_question_response_id)::int AS response_count,
            COUNT(*) FILTER (
                WHERE sqr.grading_status = 'pending'
            )::int AS awaiting_count,
            COUNT(gc.student_question_response_id)::int AS claimed_count,
            -- Composed here rather than returned as separate name columns
            -- (the convention elsewhere) because this is an aggregate: one
            -- row carries every grader currently holding work on the question.
            COALESCE(
                ARRAY_AGG(DISTINCT u.first_name || ' ' || u.last_name) FILTER (
                    WHERE u.user_id IS NOT NULL AND gs.ended_at IS NULL
                ),
                '{}'
            ) AS graders
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        LEFT JOIN variant_question vq
            ON vq.exam_question_id = eq.exam_question_id
        LEFT JOIN student_question_response sqr
            ON sqr.variant_question_id = vq.variant_question_id
        LEFT JOIN grading_claim gc
            ON gc.student_question_response_id =
                sqr.student_question_response_id
        LEFT JOIN grading_session gs
            ON gs.grading_session_id = gc.grading_session_id
        LEFT JOIN "user" u ON u.user_id = gs.grader_user_id
        WHERE eq.exam_id = $1
          AND eq.is_excluded = FALSE
          AND COALESCE(q.question_type, 'mc') = ANY($2::text[])
        GROUP BY
            eq.exam_question_id,
            eq.question_number,
            eq.marks,
            q.question_id,
            q.question_text,
            q.question_type
        ORDER BY eq.question_number
        """,
        exam_id,
        list(MANUALLY_GRADED_QUESTION_TYPES),
    )

    questions = []
    for row in rows:
        response_count = int(row["response_count"])
        awaiting_count = int(row["awaiting_count"])
        graded_count = response_count - awaiting_count

        if response_count == 0 or graded_count == 0:
            question_status = "Not started"
        elif awaiting_count == 0:
            question_status = "Complete"
        else:
            question_status = "In progress"

        questions.append(
            {
                "exam_question_id": row["exam_question_id"],
                "question_number": row["question_number"],
                "question_text": row["question_text"],
                "question_type": row["question_type"],
                "marks": _to_float(row["marks"]),
                "blank_keys": await fetch_question_blank_keys(
                    db, row["question_id"]
                ),
                "response_count": response_count,
                "graded_count": graded_count,
                "awaiting_count": awaiting_count,
                "claimed_count": int(row["claimed_count"]),
                "status": question_status,
                "graders": list(row["graders"] or []),
            }
        )

    await record_ta_access(
        db,
        current_user,
        action="ta.grading.queue.view",
        target_type="exam",
        target_id=exam_id,
    )

    return {"exam_id": exam_id, "questions": questions}


@router.post(
    "/exams/{exam_id}/questions/{exam_question_id}/claims",
    response_model=GradingSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def claim_responses(
    exam_id: int,
    exam_question_id: int,
    payload: ClaimRequest,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Reserve ungraded responses for this grader and return them to work on.

    FOR UPDATE SKIP LOCKED is what makes concurrent grading safe: two graders
    pressing this at the same moment each skip the rows the other is in the
    middle of reserving, so the same response is never handed out twice. The
    reservation itself outlives the transaction as a grading_claim row, because
    a person grades for far longer than a transaction may stay open.
    """
    await _require_grading_access(db, exam_id, current_user)
    grader_user_id = int(current_user["sub"])

    async with db.transaction():
        question = await load_manual_exam_question(db, exam_id, exam_question_id)
        await expire_stale_claims(db)

        batch_size = (
            None
            if payload.scope == "question"
            else (payload.batch_size or DEFAULT_BATCH_SIZE)
        )

        claimable = await db.fetch(
            f"""
            SELECT sqr.student_question_response_id
            FROM student_question_response sqr
            JOIN variant_question vq
                ON vq.variant_question_id = sqr.variant_question_id
            JOIN student_exam_result ser
                ON ser.student_exam_result_id = sqr.student_exam_result_id
            JOIN result_upload ru ON ru.upload_id = ser.upload_id
            WHERE vq.exam_question_id = $1
              AND ru.status = 'processed'
              AND sqr.grading_status = 'pending'
              AND NOT EXISTS (
                  SELECT 1
                  FROM grading_claim gc
                  WHERE gc.student_question_response_id =
                      sqr.student_question_response_id
              )
            ORDER BY sqr.student_question_response_id
            {"LIMIT $2" if batch_size is not None else ""}
            FOR UPDATE OF sqr SKIP LOCKED
            """,
            *( [exam_question_id, batch_size] if batch_size is not None else [exam_question_id] ),
        )

        response_ids = [row["student_question_response_id"] for row in claimable]
        if not response_ids:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No responses are awaiting grading for this question",
            )

        # Aware in UTC, so the browser reads the instant the server meant. The
        # column is timestamp without time zone and Postgres compares it against
        # now() in UTC, so the stored value stays naive; only what goes over the
        # wire carries the offset. A naive timestamp in JSON is parsed as local
        # time by Date(), which turned a sixty-minute claim into "480 minutes
        # remaining" for a grader seven hours behind UTC.
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=CLAIM_MINUTES)
        stored_expires_at = expires_at.replace(tzinfo=None)

        session_row = await db.fetchrow(
            """
            INSERT INTO grading_session (
                exam_question_id, grader_user_id, scope
            )
            VALUES ($1, $2, $3)
            RETURNING grading_session_id
            """,
            exam_question_id,
            grader_user_id,
            payload.scope,
        )
        grading_session_id = session_row["grading_session_id"]

        await db.execute(
            """
            INSERT INTO grading_claim (
                student_question_response_id, grading_session_id, expires_at
            )
            SELECT response_id, $2, $3
            FROM UNNEST($1::int[]) AS response_id
            """,
            response_ids,
            grading_session_id,
            stored_expires_at,
        )

        responses = await _load_claimed_responses(db, response_ids)
        progress = await _count_progress(db, exam_question_id)

    await write_audit_log(
        db,
        action="grading.claim",
        success=True,
        actor_user_id=grader_user_id,
        target_type="exam_question",
        target_id=exam_question_id,
        details=f"scope={payload.scope}; responses={len(response_ids)}",
    )

    return {
        "grading_session_id": grading_session_id,
        "exam_id": exam_id,
        "exam_question_id": exam_question_id,
        "question_number": question["question_number"],
        "question_text": question["question_text"],
        "question_type": question["question_type"],
        "marks": _to_float(question["marks"]),
        "blank_keys": await fetch_question_blank_keys(db, question["question_id"]),
        "accepted_answers": await fetch_accepted_answers(db, question["question_id"]),
        "scope": payload.scope,
        "expires_at": expires_at,
        "remaining_count": progress["awaiting_count"] - len(response_ids),
        "responses": responses,
    }


async def _load_open_session(
    db: Any,
    grading_session_id: int,
    grader_user_id: int,
) -> dict:
    """The caller's own open session, or the reason they cannot use it."""
    row = await db.fetchrow(
        """
        SELECT
            gs.grading_session_id,
            gs.exam_question_id,
            gs.grader_user_id,
            gs.ended_at,
            eq.exam_id,
            eq.marks,
            q.question_id
        FROM grading_session gs
        JOIN exam_question eq ON eq.exam_question_id = gs.exam_question_id
        JOIN question q ON q.question_id = eq.question_id
        WHERE gs.grading_session_id = $1
        """,
        grading_session_id,
    )

    if row is None or int(row["grader_user_id"]) != grader_user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grading session not found",
        )

    if row["ended_at"] is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Your grading batch has expired. Request a new batch",
        )

    return dict(row)


@router.put(
    "/sessions/{grading_session_id}/marks",
    response_model=ConfirmBatchResponse,
)
async def confirm_batch(
    grading_session_id: int,
    payload: ConfirmBatchRequest,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Record marks for a reserved batch and release the reservation.

    Every response still reserved by this session is settled, not only the ones
    the grader typed a mark for: working through a batch means entering marks
    for the answers that earned some and leaving the rest, so an omitted entry
    is a deliberate zero. Which is why the reservation has to still be held --
    a lapsed batch could otherwise zero responses another grader has taken.
    """
    grader_user_id = int(current_user["sub"])

    async with db.transaction():
        session = await _load_open_session(db, grading_session_id, grader_user_id)
        await _require_grading_access(db, session["exam_id"], current_user)

        claimed = await db.fetch(
            """
            SELECT
                gc.student_question_response_id,
                sqr.student_exam_result_id
            FROM grading_claim gc
            JOIN student_question_response sqr
                ON sqr.student_question_response_id =
                    gc.student_question_response_id
            WHERE gc.grading_session_id = $1
              AND gc.expires_at > now()
            """,
            grading_session_id,
        )

        if not claimed:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Your grading batch has expired. Request a new batch",
            )

        claimed_ids = {
            row["student_question_response_id"] for row in claimed
        }
        student_exam_result_ids = [row["student_exam_result_id"] for row in claimed]

        entry_by_id = {
            entry.student_question_response_id: entry
            for entry in payload.entries
        }
        stray = sorted(set(entry_by_id) - claimed_ids)
        if stray:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another grader is working on this response",
            )

        question_marks = _decimal(session["marks"])
        blank_keys = await fetch_question_blank_keys(db, session["question_id"])

        for response_id in sorted(claimed_ids):
            entry = entry_by_id.get(response_id)
            blank_marks = (
                {blank.blank_key: _decimal(blank.marks) for blank in entry.blanks}
                if entry is not None and entry.blanks
                else None
            )
            awarded = await settle_response_marks(
                db,
                response_id=response_id,
                question_marks=question_marks,
                blank_keys=blank_keys,
                marks=_decimal(entry.marks) if entry is not None and entry.marks is not None else None,
                blank_marks=blank_marks,
            )

            await db.execute(
                """
                UPDATE student_question_response
                SET
                    marks_awarded = $2::numeric,
                    is_correct = ($2::numeric >= $3::numeric),
                    grading_status = 'graded',
                    graded_by_user_id = $4,
                    graded_at = now(),
                    grader_comment = COALESCE($5, grader_comment),
                    response_text = COALESCE($6, response_text)
                WHERE student_question_response_id = $1
                """,
                response_id,
                awarded,
                question_marks,
                grader_user_id,
                entry.grader_comment if entry is not None else None,
                entry.response_text if entry is not None else None,
            )

        await db.execute(
            "DELETE FROM grading_claim WHERE grading_session_id = $1",
            grading_session_id,
        )

        if payload.end_session:
            await db.execute(
                "UPDATE grading_session SET ended_at = now() WHERE grading_session_id = $1",
                grading_session_id,
            )
        else:
            await db.execute(
                "UPDATE grading_session SET last_active_at = now() WHERE grading_session_id = $1",
                grading_session_id,
            )

        await finish_grading_write(
            db,
            exam_id=session["exam_id"],
            student_exam_result_ids=student_exam_result_ids,
        )

        progress = await _count_progress(db, session["exam_question_id"])

    await write_audit_log(
        db,
        action="grading.batch.confirm",
        success=True,
        actor_user_id=grader_user_id,
        target_type="exam_question",
        target_id=session["exam_question_id"],
        details=f"responses={len(claimed_ids)}",
    )

    return {
        "exam_question_id": session["exam_question_id"],
        "graded_count": progress["graded_count"],
        "awaiting_count": progress["awaiting_count"],
        "is_fully_graded": progress["is_fully_graded"],
    }


@router.delete(
    "/sessions/{grading_session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def release_batch(
    grading_session_id: int,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Give a reserved batch back without recording any marks."""
    grader_user_id = int(current_user["sub"])

    async with db.transaction():
        session = await _load_open_session(db, grading_session_id, grader_user_id)
        await _require_grading_access(db, session["exam_id"], current_user)

        await db.execute(
            "DELETE FROM grading_claim WHERE grading_session_id = $1",
            grading_session_id,
        )
        await db.execute(
            "UPDATE grading_session SET ended_at = now() WHERE grading_session_id = $1",
            grading_session_id,
        )


@router.post(
    "/exams/{exam_id}/questions/{exam_question_id}/record-remaining",
    response_model=ConfirmBatchResponse,
)
async def record_remaining_as_zero(
    exam_id: int,
    exam_question_id: int,
    payload: RecordRemainingRequest,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Close out whatever nobody graded, so the question can enter statistics.

    Without this a question that some students left blank -- or that a grader
    never got to -- keeps at least one pending response forever, and a question
    with any pending response is held out of the statistics. Instructor only:
    it settles other people's outstanding work.
    """
    await _require_grading_access(db, exam_id, current_user)
    instructor_id = int(current_user["sub"])

    if not payload.confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirmation is required",
        )

    async with db.transaction():
        await load_manual_exam_question(db, exam_id, exam_question_id)
        await expire_stale_claims(db)

        settled = await db.fetch(
            """
            UPDATE student_question_response sqr
            SET
                marks_awarded = 0,
                is_correct = FALSE,
                grading_status = 'graded',
                graded_by_user_id = $2,
                graded_at = now()
            WHERE sqr.student_question_response_id IN (
                SELECT inner_sqr.student_question_response_id
                FROM student_question_response inner_sqr
                JOIN variant_question vq
                    ON vq.variant_question_id = inner_sqr.variant_question_id
                JOIN student_exam_result ser
                    ON ser.student_exam_result_id =
                        inner_sqr.student_exam_result_id
                JOIN result_upload ru ON ru.upload_id = ser.upload_id
                WHERE vq.exam_question_id = $1
                  AND ru.status = 'processed'
                  AND inner_sqr.grading_status = 'pending'
                  AND NOT EXISTS (
                      SELECT 1
                      FROM grading_claim gc
                      WHERE gc.student_question_response_id =
                          inner_sqr.student_question_response_id
                  )
            )
            RETURNING sqr.student_exam_result_id
            """,
            exam_question_id,
            instructor_id,
        )

        await finish_grading_write(
            db,
            exam_id=exam_id,
            student_exam_result_ids=[
                row["student_exam_result_id"] for row in settled
            ],
        )

        progress = await _count_progress(db, exam_question_id)

    await write_audit_log(
        db,
        action="grading.record_remaining_zero",
        success=True,
        actor_user_id=instructor_id,
        target_type="exam_question",
        target_id=exam_question_id,
        details=f"responses={len(settled)}",
    )

    return {
        "exam_question_id": exam_question_id,
        "graded_count": progress["graded_count"],
        "awaiting_count": progress["awaiting_count"],
        "is_fully_graded": progress["is_fully_graded"],
    }


@router.get(
    "/exams/{exam_id}/responses",
    response_model=list[ResponseSearchItem],
)
async def search_responses(
    exam_id: int,
    search: str = Query(..., min_length=1, max_length=100),
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Find one student's hand-graded responses by student number or name.

    The path for an individual request rather than a batch: an accommodation, a
    late paper, or a student querying a mark at office hours.
    """
    await _require_grading_access(db, exam_id, current_user)

    pattern = f"%{search.strip()}%"
    rows = await db.fetch(
        """
        SELECT
            sqr.student_question_response_id,
            eq.exam_question_id,
            eq.question_number,
            eq.marks,
            q.question_text,
            q.question_id,
            sqr.grading_status,
            sqr.marks_awarded,
            sqr.grader_comment,
            sqr.response_text,
            s.student_id,
            s.student_number,
            s.first_name,
            s.last_name,
            ev.variant_label,
            COALESCE(
                (
                    SELECT JSON_AGG(
                        JSON_BUILD_OBJECT(
                            'blank_key', srb.blank_key,
                            'marks_awarded', srb.marks_awarded
                        )
                        ORDER BY srb.blank_key
                    )
                    FROM student_response_blank srb
                    WHERE srb.student_question_response_id =
                        sqr.student_question_response_id
                ),
                '[]'
            ) AS blanks
        FROM student_question_response sqr
        JOIN variant_question vq
            ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        JOIN question q ON q.question_id = eq.question_id
        JOIN student_exam_result ser
            ON ser.student_exam_result_id = sqr.student_exam_result_id
        JOIN result_upload ru ON ru.upload_id = ser.upload_id
        JOIN student s ON s.student_id = ser.student_id
        JOIN exam_variant ev ON ev.variant_id = ser.variant_id
        WHERE eq.exam_id = $1
          AND ru.status = 'processed'
          AND COALESCE(q.question_type, 'mc') = ANY($3::text[])
          AND (
            s.student_number ILIKE $2
            OR s.first_name ILIKE $2
            OR s.last_name ILIKE $2
          )
        ORDER BY s.student_number, eq.question_number
        """,
        exam_id,
        pattern,
        list(MANUALLY_GRADED_QUESTION_TYPES),
    )

    await record_ta_access(
        db,
        current_user,
        action="ta.grading.response.search",
        target_type="exam",
        target_id=exam_id,
    )

    # Cached per question rather than per row: a search for one student returns
    # one row per question, and the same question repeats across students.
    accepted_by_question: dict[int, list[dict]] = {}

    results = []
    for row in rows:
        blanks = row["blanks"]
        if isinstance(blanks, str):
            blanks = json.loads(blanks)

        question_id = row["question_id"]
        if question_id not in accepted_by_question:
            accepted_by_question[question_id] = await fetch_accepted_answers(
                db, question_id
            )

        results.append(
            {
                **dict(row),
                "marks_awarded": _to_float(row["marks_awarded"]),
                "marks": _to_float(row["marks"]),
                "accepted_answers": accepted_by_question[question_id],
                "blanks": [
                    {
                        "blank_key": blank["blank_key"],
                        "marks_awarded": _to_float(blank["marks_awarded"]),
                    }
                    for blank in blanks
                ],
            }
        )
    return results


@router.patch(
    "/responses/{response_id}",
    response_model=ConfirmBatchResponse,
)
async def regrade_response(
    response_id: int,
    payload: RegradeRequest,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Change one already-recorded mark, with a reason kept on the record.

    A grade appeal can arrive months after the exam, so the previous mark, the
    new one, who changed it and why are appended to
    student_response_grade_history rather than overwritten.
    """
    grader_user_id = int(current_user["sub"])

    async with db.transaction():
        response = await db.fetchrow(
            """
            SELECT
                sqr.student_question_response_id,
                sqr.student_exam_result_id,
                sqr.marks_awarded,
                sqr.grading_status,
                eq.exam_id,
                eq.exam_question_id,
                eq.marks,
                q.question_id,
                COALESCE(q.question_type, 'mc') AS question_type
            FROM student_question_response sqr
            JOIN variant_question vq
                ON vq.variant_question_id = sqr.variant_question_id
            JOIN exam_question eq
                ON eq.exam_question_id = vq.exam_question_id
            JOIN question q ON q.question_id = eq.question_id
            WHERE sqr.student_question_response_id = $1
            FOR UPDATE OF sqr
            """,
            response_id,
        )

        if response is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Response not found",
            )

        await _require_grading_access(db, response["exam_id"], current_user)

        if response["question_type"] not in MANUALLY_GRADED_QUESTION_TYPES:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This question is not graded manually",
            )

        held_by_other = await db.fetchval(
            """
            SELECT gs.grader_user_id
            FROM grading_claim gc
            JOIN grading_session gs
                ON gs.grading_session_id = gc.grading_session_id
            WHERE gc.student_question_response_id = $1
              AND gc.expires_at > now()
              AND gs.grader_user_id <> $2
            """,
            response_id,
            grader_user_id,
        )
        if held_by_other is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another grader is working on this response",
            )

        question_marks = _decimal(response["marks"])
        blank_keys = await fetch_question_blank_keys(db, response["question_id"])
        previous_marks = _decimal(response["marks_awarded"])

        awarded = await settle_response_marks(
            db,
            response_id=response_id,
            question_marks=question_marks,
            blank_keys=blank_keys,
            marks=_decimal(payload.marks) if payload.marks is not None else None,
            blank_marks=(
                {blank.blank_key: _decimal(blank.marks) for blank in payload.blanks}
                if payload.blanks
                else None
            ),
        )

        await db.execute(
            """
            UPDATE student_question_response
            SET
                marks_awarded = $2::numeric,
                is_correct = ($2::numeric >= $3::numeric),
                grading_status = 'graded',
                graded_by_user_id = $4,
                graded_at = now(),
                grader_comment = COALESCE($5, grader_comment),
                response_text = COALESCE($6, response_text)
            WHERE student_question_response_id = $1
            """,
            response_id,
            awarded,
            question_marks,
            grader_user_id,
            payload.grader_comment,
            payload.response_text,
        )

        await db.execute(
            """
            INSERT INTO student_response_grade_history (
                student_question_response_id,
                previous_marks,
                new_marks,
                reason,
                changed_by_user_id,
                changed_by_email_snapshot
            )
            SELECT $1, $2, $3, $4, $5, u.email
            FROM "user" u
            WHERE u.user_id = $5
            """,
            response_id,
            previous_marks,
            awarded,
            payload.reason,
            grader_user_id,
        )

        await finish_grading_write(
            db,
            exam_id=response["exam_id"],
            student_exam_result_ids=[response["student_exam_result_id"]],
        )

        progress = await _count_progress(db, response["exam_question_id"])

    await write_audit_log(
        db,
        action="grading.regrade",
        success=True,
        actor_user_id=grader_user_id,
        target_type="student_question_response",
        target_id=response_id,
        details=f"from={previous_marks}; to={awarded}",
    )

    return {
        "exam_question_id": response["exam_question_id"],
        "graded_count": progress["graded_count"],
        "awaiting_count": progress["awaiting_count"],
        "is_fully_graded": progress["is_fully_graded"],
    }


@router.get(
    "/responses/{response_id}/history",
    response_model=GradeHistoryResponse,
)
async def get_response_grade_history(
    response_id: int,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Every mark change recorded against one response, newest first."""
    exam_id = await db.fetchval(
        """
        SELECT eq.exam_id
        FROM student_question_response sqr
        JOIN variant_question vq
            ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        WHERE sqr.student_question_response_id = $1
        """,
        response_id,
    )
    if exam_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Response not found",
        )

    await _require_grading_access(db, int(exam_id), current_user)

    rows = await db.fetch(
        """
        SELECT
            h.grade_history_id,
            h.previous_marks,
            h.new_marks,
            h.reason,
            -- Live name when the account still exists, falling back to the
            -- email captured at the time. The snapshot is what makes the row
            -- answerable after an account is removed.
            u.first_name || ' ' || u.last_name AS changed_by_name,
            h.changed_by_email_snapshot AS changed_by_email,
            h.changed_at
        FROM student_response_grade_history h
        LEFT JOIN "user" u ON u.user_id = h.changed_by_user_id
        WHERE h.student_question_response_id = $1
        ORDER BY h.changed_at DESC, h.grade_history_id DESC
        """,
        response_id,
    )

    return {
        "student_question_response_id": response_id,
        "entries": [
            {
                **dict(row),
                "previous_marks": (
                    None
                    if row["previous_marks"] is None
                    else _to_float(row["previous_marks"])
                ),
                "new_marks": _to_float(row["new_marks"]),
            }
            for row in rows
        ],
    }

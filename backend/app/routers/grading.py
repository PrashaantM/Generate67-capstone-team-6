"""
Manual grading endpoints for short answer and fill in the blank responses.

Reached from the analysis workspace: a scanner cannot score a written answer,
so those responses arrive unscored and an instructor or TA enters their marks
here. Nothing is reserved: a response is written as soon as the grader has
settled it, and what keeps two graders from overwriting each other is that a
response already graded by somebody else can only be changed through a regrade.
See app/services/manual_grading.py for the rest, in particular why the stored
score has to be rewritten on every change.
"""

import json
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth_utils import require_course_staff, require_instructor
from app.database import get_db
from app.schemas.questions import MANUALLY_GRADED_QUESTION_TYPES
from app.schemas.grading import (
    ExamGradeHistoryResponse,
    GradeHistoryResponse,
    GradingQueueResponse,
    QuestionProgressResponse,
    QuestionResponsesResponse,
    RecordRemainingRequest,
    RegradeRequest,
    ResponseSearchItem,
    SaveResponseRequest,
    SaveResponseResponse,
)
from app.services.audit_log import write_audit_log
from app.services.course_access import record_ta_access, require_exam_access
from app.services.manual_grading import (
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


def _as_utc(value: datetime | None) -> datetime | None:
    """Label a stored timestamp as UTC before it is sent to a browser.

    The columns are `timestamp without time zone` holding UTC. Serialised as
    they come out of the database they carry no offset, so `new Date()` reads
    them as local time and a change made an hour ago is shown eight hours out.
    """
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=timezone.utc)


async def _require_grading_access(db: Any, exam_id: int, current_user: dict) -> None:
    await require_exam_access(
        db,
        exam_id,
        int(current_user["sub"]),
        GRADING_PERMISSION,
    )


async def _load_question_responses(
    db: Any,
    exam_question_id: int,
) -> list[dict]:
    """Every response to one question, graded or not, in student number order.

    The graded ones are not filtered out. A grader reopening a question needs
    to see what is done as much as what is left, and a response another grader
    settled has to be visible or two people repeat each other's work.
    """
    rows = await db.fetch(
        """
        SELECT
            sqr.student_question_response_id,
            sqr.grading_status,
            sqr.marks_awarded,
            sqr.response_text,
            sqr.grader_comment,
            sqr.graded_by_user_id,
            sqr.graded_at,
            u.first_name || ' ' || u.last_name AS graded_by_name,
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
        JOIN student_exam_result ser
            ON ser.student_exam_result_id = sqr.student_exam_result_id
        JOIN result_upload ru ON ru.upload_id = ser.upload_id
        JOIN student s ON s.student_id = ser.student_id
        JOIN exam_variant ev ON ev.variant_id = ser.variant_id
        LEFT JOIN "user" u ON u.user_id = sqr.graded_by_user_id
        WHERE vq.exam_question_id = $1
          AND ru.status = 'processed'
          AND sqr.grading_status IN ('pending', 'graded')
        ORDER BY s.student_number
        """,
        exam_question_id,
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
                "graded_at": _as_utc(row["graded_at"]),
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
    list is what the workflow is built around.
    """
    await _require_grading_access(db, exam_id, current_user)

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
            -- Who has graded what, as one aggregate per question rather than
            -- as separate name columns (the convention elsewhere), because a
            -- question can have any number of graders on it. Nothing here
            -- blocks anyone: it is what two people working the same question
            -- use to divide the rest between them.
            COALESCE(
                (
                    SELECT JSON_AGG(
                        JSON_BUILD_OBJECT(
                            'grader_user_id', graded.graded_by_user_id,
                            'name', graded.name,
                            'graded_count', graded.graded_count
                        )
                        ORDER BY graded.graded_count DESC, graded.name
                    )
                    FROM (
                        SELECT
                            inner_sqr.graded_by_user_id,
                            gu.first_name || ' ' || gu.last_name AS name,
                            COUNT(*)::int AS graded_count
                        FROM student_question_response inner_sqr
                        JOIN variant_question inner_vq
                            ON inner_vq.variant_question_id =
                                inner_sqr.variant_question_id
                        JOIN "user" gu
                            ON gu.user_id = inner_sqr.graded_by_user_id
                        WHERE inner_vq.exam_question_id = eq.exam_question_id
                          AND inner_sqr.grading_status = 'graded'
                        GROUP BY inner_sqr.graded_by_user_id, gu.first_name, gu.last_name
                    ) AS graded
                ),
                '[]'
            ) AS grader_progress
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        LEFT JOIN variant_question vq
            ON vq.exam_question_id = eq.exam_question_id
        LEFT JOIN student_question_response sqr
            ON sqr.variant_question_id = vq.variant_question_id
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
        grader_progress = row["grader_progress"]
        if isinstance(grader_progress, str):
            grader_progress = json.loads(grader_progress)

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
                "status": question_status,
                "grader_progress": grader_progress or [],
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


@router.get(
    "/exams/{exam_id}/questions/{exam_question_id}/responses",
    response_model=QuestionResponsesResponse,
)
async def list_question_responses(
    exam_id: int,
    exam_question_id: int,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """A question and every response to it, for the grading grid.

    Nothing is reserved by asking for this, so two graders may hold the same
    list at once and neither is turned away. What stops them overwriting each
    other is the save below, and what stops them wasting each other's time is
    that an already-graded response comes back graded, with the name of whoever
    graded it.
    """
    await _require_grading_access(db, exam_id, current_user)

    question = await load_manual_exam_question(db, exam_id, exam_question_id)
    responses = await _load_question_responses(db, exam_question_id)
    progress = await _count_progress(db, exam_question_id)

    return {
        "exam_id": exam_id,
        "exam_question_id": exam_question_id,
        "question_number": question["question_number"],
        "question_text": question["question_text"],
        "question_type": question["question_type"],
        "marks": _to_float(question["marks"]),
        "blank_keys": await fetch_question_blank_keys(db, question["question_id"]),
        "accepted_answers": await fetch_accepted_answers(db, question["question_id"]),
        "graded_count": progress["graded_count"],
        "awaiting_count": progress["awaiting_count"],
        "responses": responses,
    }


@router.put(
    "/responses/{response_id}/marks",
    response_model=SaveResponseResponse,
)
async def save_response_marks(
    response_id: int,
    payload: SaveResponseRequest,
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Record one response's marks, as soon as the grader has settled it.

    This replaces reserving a batch and confirming it at the end. What used to
    be held in the browser until Confirm is now written a response at a time,
    so closing the tab loses nothing and reopening the question shows what is
    already done.

    Nothing is locked, and nobody is refused. Anyone who may grade this exam
    may change any mark on it, including one somebody else entered: two people
    splitting a question is the ordinary case, and the one who spots a slip in
    the other's row is the one who should be able to fix it. What used to be a
    409 here traded that away for an audit trail, which is not the trade to
    make -- the trail is kept instead, by recording the change rather than
    forbidding it.

    So: a mark that already existed and is now different is appended to
    student_response_grade_history, whoever entered it. Only a reason separates
    this from a Regrade, which asks for one; here the column is left null.

    Saving the same values twice changes nothing and records nothing: a grader
    moving back through their own rows must not look like activity.
    """
    grader_user_id = int(current_user["sub"])

    async with db.transaction():
        current = await db.fetchrow(
            """
            SELECT
                sqr.student_question_response_id,
                sqr.student_exam_result_id,
                sqr.grading_status,
                sqr.marks_awarded,
                sqr.grader_comment,
                sqr.graded_by_user_id,
                eq.exam_id,
                eq.exam_question_id,
                eq.marks,
                q.question_id,
                u.first_name || ' ' || u.last_name AS graded_by_name
            FROM student_question_response sqr
            JOIN variant_question vq
                ON vq.variant_question_id = sqr.variant_question_id
            JOIN exam_question eq
                ON eq.exam_question_id = vq.exam_question_id
            JOIN question q ON q.question_id = eq.question_id
            LEFT JOIN "user" u ON u.user_id = sqr.graded_by_user_id
            WHERE sqr.student_question_response_id = $1
            FOR UPDATE OF sqr
            """,
            response_id,
        )

        if current is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Response not found",
            )

        await _require_grading_access(db, int(current["exam_id"]), current_user)

        question_marks = _decimal(current["marks"])
        previous_marks = _decimal(current["marks_awarded"])
        blank_keys = await fetch_question_blank_keys(db, current["question_id"])
        blank_marks = (
            {blank.blank_key: _decimal(blank.marks) for blank in payload.blanks}
            if payload.blanks
            else None
        )

        awarded = await settle_response_marks(
            db,
            response_id=response_id,
            question_marks=question_marks,
            blank_keys=blank_keys,
            marks=_decimal(payload.marks) if payload.marks is not None else None,
            blank_marks=blank_marks,
        )

        # Same marks, same comment: there is nothing to record and nothing to
        # rescore. Returned as it stands rather than rewritten, so a re-save
        # does not move graded_at or queue an analytics rebuild.
        unchanged = (
            current["grading_status"] == "graded"
            and previous_marks == awarded
            and (current["grader_comment"] or None)
            == (payload.grader_comment or None)
        )
        if unchanged:
            progress = await _count_progress(db, int(current["exam_question_id"]))
            return {
                "student_question_response_id": response_id,
                "exam_question_id": int(current["exam_question_id"]),
                "marks_awarded": _to_float(awarded),
                "grading_status": current["grading_status"],
                "graded_by_name": current["graded_by_name"],
                "graded_at": None,
                "graded_count": progress["graded_count"],
                "awaiting_count": progress["awaiting_count"],
                "is_fully_graded": progress["is_fully_graded"],
            }

        saved = await db.fetchrow(
            """
            UPDATE student_question_response
            SET
                marks_awarded = $2::numeric,
                is_correct = ($2::numeric >= $3::numeric),
                grading_status = 'graded',
                graded_by_user_id = $4,
                graded_at = now(),
                -- Written as sent, not COALESCEd onto what is there. The
                -- grading grid puts the feedback box in every payload and
                -- sends null for an empty one, so treating null as "leave it"
                -- left a comment with no way to take it back: it was cleared,
                -- saved, and then came back on the next refresh.
                grader_comment = $5
            WHERE student_question_response_id = $1
            RETURNING graded_at
            """,
            response_id,
            awarded,
            question_marks,
            grader_user_id,
            payload.grader_comment,
        )

        # A mark that already existed and is now different is a change to a
        # recorded grade, whoever entered it first. Kept whether or not the
        # grader who changed it is the one who set it: what the history answers
        # months later is "this student's mark moved, when, by whom", and a
        # correction to one's own entry moves it just the same. No reason is
        # asked for here -- requiring one on every click would fill the record
        # with "fix" -- so the column is left null, which is what separates a
        # grid change from a Regrade.
        if current["grading_status"] == "graded" and previous_marks != awarded:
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
                SELECT $1, $2, $3, NULL, $4, u.email
                FROM "user" u
                WHERE u.user_id = $4
                """,
                response_id,
                previous_marks,
                awarded,
                grader_user_id,
            )

        await finish_grading_write(
            db,
            exam_id=int(current["exam_id"]),
            student_exam_result_ids=[int(current["student_exam_result_id"])],
        )

        progress = await _count_progress(db, int(current["exam_question_id"]))
        grader_name = await db.fetchval(
            'SELECT first_name || \' \' || last_name FROM "user" WHERE user_id = $1',
            grader_user_id,
        )

    return {
        "student_question_response_id": response_id,
        "exam_question_id": int(current["exam_question_id"]),
        "marks_awarded": _to_float(awarded),
        "grading_status": "graded",
        "graded_by_name": grader_name,
        "graded_at": _as_utc(saved["graded_at"]),
        "graded_count": progress["graded_count"],
        "awaiting_count": progress["awaiting_count"],
        "is_fully_graded": progress["is_fully_graded"],
    }


@router.post(
    "/exams/{exam_id}/questions/{exam_question_id}/record-remaining",
    response_model=QuestionProgressResponse,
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
    response_model=QuestionProgressResponse,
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

        # No check for anyone else working on this response: nothing is
        # reserved. Regrade is the path that exists precisely because someone
        # else's mark is being changed, and the reason it demands is what makes
        # that answerable afterwards.
        question_marks = _decimal(response["marks"])
        blank_keys = await fetch_question_blank_keys(db, response["question_id"])
        previous_marks = _decimal(response["marks_awarded"])
        was_graded = response["grading_status"] == "graded"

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

        # Only when there was a mark to change. A response that had never been
        # graded is reachable from here -- the search lists it and Regrade is
        # the button beside it -- and recording that as a change wrote "0 to 3"
        # against a student who had never scored 0, in a history whose whole
        # contract is that a first grade is not a change to anything.
        if was_graded:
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
                "changed_at": _as_utc(row["changed_at"]),
            }
            for row in rows
        ],
    }


@router.get(
    "/exams/{exam_id}/grade-history",
    response_model=ExamGradeHistoryResponse,
)
async def get_exam_grade_history(
    exam_id: int,
    exam_question_id: int | None = Query(
        default=None,
        description="Limit to one question. Omit for the whole exam.",
    ),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(require_course_staff),
    db=Depends(get_db),
):
    """Every mark change recorded across one exam, newest first.

    The per-response history above is read from inside a dialog that already
    names the student and the question. This one answers the question that
    could not be asked before: what has been changed on this exam at all. A
    response could only be reached by searching for a student by name or
    number, so a change nobody remembered making was not findable.

    Only regrades appear here. A first grade is not a change to anything.
    """
    await _require_grading_access(db, exam_id, current_user)

    total = await db.fetchval(
        """
        SELECT COUNT(*)::int
        FROM student_response_grade_history h
        JOIN student_question_response sqr
            ON sqr.student_question_response_id =
                h.student_question_response_id
        JOIN variant_question vq
            ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        WHERE eq.exam_id = $1
          AND ($2::int IS NULL OR eq.exam_question_id = $2)
        """,
        exam_id,
        exam_question_id,
    )

    rows = await db.fetch(
        """
        SELECT
            h.grade_history_id,
            h.student_question_response_id,
            h.previous_marks,
            h.new_marks,
            h.reason,
            -- Live name when the account still exists, falling back to the
            -- email captured at the time. The snapshot is what makes the row
            -- answerable after an account is removed.
            u.first_name || ' ' || u.last_name AS changed_by_name,
            h.changed_by_email_snapshot AS changed_by_email,
            h.changed_at,
            eq.exam_question_id,
            eq.question_number,
            s.student_id,
            s.student_number,
            s.first_name,
            s.last_name
        FROM student_response_grade_history h
        JOIN student_question_response sqr
            ON sqr.student_question_response_id =
                h.student_question_response_id
        JOIN variant_question vq
            ON vq.variant_question_id = sqr.variant_question_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        JOIN student_exam_result ser
            ON ser.student_exam_result_id = sqr.student_exam_result_id
        JOIN student s ON s.student_id = ser.student_id
        LEFT JOIN "user" u ON u.user_id = h.changed_by_user_id
        WHERE eq.exam_id = $1
          AND ($2::int IS NULL OR eq.exam_question_id = $2)
        ORDER BY h.changed_at DESC, h.grade_history_id DESC
        LIMIT $3 OFFSET $4
        """,
        exam_id,
        exam_question_id,
        limit,
        offset,
    )

    return {
        "exam_id": exam_id,
        "total": int(total or 0),
        "entries": [
            {
                **dict(row),
                "previous_marks": (
                    None
                    if row["previous_marks"] is None
                    else _to_float(row["previous_marks"])
                ),
                "new_marks": _to_float(row["new_marks"]),
                "changed_at": _as_utc(row["changed_at"]),
            }
            for row in rows
        ],
    }

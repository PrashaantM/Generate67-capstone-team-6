"""
Manual grading of short answer and fill in the blank responses.

A scanner cannot score a written answer, so those responses are imported with
grading_status 'pending' and an instructor or TA enters their marks here. Two
things in this module carry most of the weight:

Occupancy is an application-level lease, not a database lock. A person grades
for far longer than a transaction may stay open, so a claimed response is
recorded in grading_claim with an expiry rather than held with FOR UPDATE. The
row lock is taken only for the instant a batch is handed out, with SKIP LOCKED,
so two graders pressing the same button never receive the same response.

Every mark change rewrites student_exam_result.total_score and percentage.
Analytics treats the stored percentage as authoritative once an exam has
nothing left to grade (see exam_analytics.compute_exam_summary), so leaving it
at its import-time value would publish stale scores the moment grading
finished.
"""

from decimal import Decimal
from typing import Any

from fastapi import HTTPException, status

from app.schemas.questions import MANUALLY_GRADED_QUESTION_TYPES
from app.services.exam_analytics import request_exam_analytics_refresh


#: How long a handed-out batch stays reserved. Long enough to work through a
#: batch without the reservation lapsing mid-way, short enough that a grader
#: who closes their browser frees the work the same session.
CLAIM_MINUTES = 60

#: Responses handed out per batch when a grader takes work piecemeal instead of
#: claiming a whole question. Only reached when several people split one
#: question; question-based division between graders is the common case.
DEFAULT_BATCH_SIZE = 50
MAX_BATCH_SIZE = 200


async def expire_stale_claims(db: Any) -> int:
    """Drop lapsed reservations so their responses can be handed out again.

    Swept here, on the way to handing out the next batch, rather than by a
    background job: the only thing that cares whether a claim has lapsed is
    the next grader asking for work.
    """
    return int(
        await db.fetchval(
            """
            WITH expired AS (
                DELETE FROM grading_claim
                WHERE expires_at <= now()
                RETURNING student_question_response_id
            )
            SELECT COUNT(*) FROM expired
            """
        )
        or 0
    )


async def load_manual_exam_question(
    db: Any,
    exam_id: int,
    exam_question_id: int,
) -> dict:
    """The exam question being graded, or 404/409 if it is not gradable."""
    row = await db.fetchrow(
        """
        SELECT
            eq.exam_question_id,
            eq.question_number,
            eq.marks,
            q.question_id,
            q.question_text,
            COALESCE(q.question_type, 'mc') AS question_type
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        WHERE eq.exam_id = $1
          AND eq.exam_question_id = $2
        """,
        exam_id,
        exam_question_id,
    )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        )

    if row["question_type"] not in MANUALLY_GRADED_QUESTION_TYPES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This question is not graded manually",
        )

    return dict(row)


async def fetch_question_blank_keys(db: Any, question_id: int) -> list[str]:
    """Blank keys for a fill in the blank question, in stored order.

    Read off the hidden accepted-answer rows, which are the only place a
    question's blanks are recorded. Empty for short answer.
    """
    rows = await db.fetch(
        """
        SELECT DISTINCT blank_key
        FROM answer_option
        WHERE question_id = $1
          AND COALESCE(is_displayed, TRUE) = FALSE
          AND blank_key IS NOT NULL
        ORDER BY blank_key
        """,
        question_id,
    )
    return [row["blank_key"] for row in rows]


async def fetch_accepted_answers(db: Any, question_id: int) -> list[dict]:
    """Accepted answers grouped by blank, in stored blank order.

    These are what a grader compares a written answer against, and what the
    grading screen matches a transcribed answer to so an exact hit fills in the
    marks without asking the grader to make the same call for every student.
    Short answer questions have a single group whose blank_key is None.
    """
    rows = await db.fetch(
        """
        SELECT blank_key, option_text
        FROM answer_option
        WHERE question_id = $1
          AND COALESCE(is_displayed, TRUE) = FALSE
        ORDER BY blank_key NULLS FIRST, answer_option_id
        """,
        question_id,
    )

    grouped: dict = {}
    for row in rows:
        grouped.setdefault(row["blank_key"], []).append(row["option_text"])

    return [
        {"blank_key": blank_key, "answers": answers}
        for blank_key, answers in grouped.items()
    ]


async def recalculate_student_results(
    db: Any,
    student_exam_result_ids: list[int],
) -> None:
    """Rewrite total_score and percentage from the responses' current marks.

    The percentage denominator stays the exam's full total_marks: a student's
    recorded score is their score out of the whole paper, provisional only in
    the sense that ungraded questions have not contributed yet. Analytics
    rescores against the graded subset separately while grading is in progress
    (see exam_analytics.build_graded_percentages); this is the figure that ends
    up in grade exports.
    """
    if not student_exam_result_ids:
        return

    await db.execute(
        """
        WITH totals AS (
            SELECT
                sqr.student_exam_result_id,
                SUM(sqr.marks_awarded) AS total_score
            FROM student_question_response sqr
            WHERE sqr.student_exam_result_id = ANY($1::int[])
            GROUP BY sqr.student_exam_result_id
        )
        UPDATE student_exam_result ser
        SET
            total_score = totals.total_score,
            percentage = CASE
                WHEN e.total_marks > 0
                    THEN ROUND((totals.total_score / e.total_marks) * 100, 2)
                ELSE 0
            END
        FROM totals, result_upload ru, exam e
        WHERE ser.student_exam_result_id = totals.student_exam_result_id
          AND ru.upload_id = ser.upload_id
          AND e.exam_id = ru.exam_id
        """,
        student_exam_result_ids,
    )


async def settle_response_marks(
    db: Any,
    *,
    response_id: int,
    question_marks: Decimal,
    blank_keys: list[str],
    marks: Decimal | None,
    blank_marks: dict[str, Decimal] | None,
) -> Decimal:
    """Write one response's marks, expanding per-blank marks when given.

    Returns the total awarded. A fill in the blank question may be graded
    either as a single figure or blank by blank; when blanks are supplied their
    sum becomes the response's marks, so the two never disagree.
    """
    if blank_marks:
        unknown = sorted(set(blank_marks) - set(blank_keys))
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unknown blank: {', '.join(unknown)}",
            )

        total = sum(blank_marks.values(), Decimal("0"))
        if total > question_marks:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Blank marks must not exceed the marks for this question",
            )
        if any(value < 0 for value in blank_marks.values()):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Marks must be between 0 and {question_marks}",
            )

        await db.execute(
            "DELETE FROM student_response_blank WHERE student_question_response_id = $1",
            response_id,
        )
        await db.execute(
            """
            INSERT INTO student_response_blank (
                student_question_response_id, blank_key, marks_awarded
            )
            SELECT $1, blank_key, marks_awarded
            FROM UNNEST($2::text[], $3::numeric[]) AS t(blank_key, marks_awarded)
            """,
            response_id,
            list(blank_marks.keys()),
            list(blank_marks.values()),
        )
        return total

    awarded = marks if marks is not None else Decimal("0")
    if awarded < 0 or awarded > question_marks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Marks must be between 0 and {question_marks}",
        )

    # A response regraded from per-blank marks down to a single figure must not
    # keep a breakdown that no longer adds up to what was awarded.
    await db.execute(
        "DELETE FROM student_response_blank WHERE student_question_response_id = $1",
        response_id,
    )
    return awarded


async def finish_grading_write(
    db: Any,
    *,
    exam_id: int,
    student_exam_result_ids: list[int],
) -> None:
    """Shared tail for every write: rescore the students, refresh analytics."""
    await recalculate_student_results(db, student_exam_result_ids)
    await request_exam_analytics_refresh(db, exam_id)

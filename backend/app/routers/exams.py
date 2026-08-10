import json
import re
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal, Optional

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth_utils import get_current_user, require_course_staff, require_instructor
from app.database import get_db
from app.name_validation import MAX_DISPLAY_NAME_LENGTH
from app.schemas.exams import (
    ExamCreate,
    ExamDetailResponse,
    ExamDuplicateRequest,
    ExamListItemResponse,
    ExamResponse,
    ExamUpdate,
)
from app.schemas.questions import MANUALLY_GRADED_QUESTION_TYPES
from app.schemas.variants import (
    GenerateVariantsRequest,
    GenerateVariantsResponse,
    OriginalExamAnswerKeyResponse,
    OriginalExamDetailResponse,
    VariantAnswerKeyResponse,
    VariantDetailResponse,
    VariantGenerationJobQueued,
    VariantGenerationJobStatus,
    VariantResponse,
)
from app.services.exam_history_lock import lock_exam_history
from app.services.variant_generation import (
    VariantRegenerationBlockedError,
    ensure_variants_can_be_replaced,
)
from app.services.variant_labels import attach_sequential_version_numbers, fetch_variant_version_map
from app.services.audit_log import write_audit_log
from app.services.course_access import record_ta_access
from app.services.exam_access import EXAM_OWNER_SELECT
from app.services.exam_access import require_owned_exam as _require_owned_exam_access

router = APIRouter(prefix="/exams", tags=["exams"])

_VARIANT_SELECT = """
    SELECT
        ev.variant_id,
        ev.exam_id,
        ev.variant_label,
        ev.status,
        ev.generated_at,
        ev.generation_id,
        vgs.strategy,
        vgs.count AS generation_count
    FROM exam_variant ev
    LEFT JOIN variant_generation_session vgs
      ON vgs.generation_id = ev.generation_id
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

_BLANK_KEYS_SUBQUERY = """
        (
            SELECT ARRAY_AGG(DISTINCT hidden.blank_key ORDER BY hidden.blank_key)
            FROM answer_option hidden
            WHERE hidden.question_id = q.question_id
              AND COALESCE(hidden.is_displayed, TRUE) = FALSE
              AND hidden.blank_key IS NOT NULL
        ) AS blank_keys
"""

_VARIANT_DETAIL_ROWS_SELECT = f"""
    SELECT
        vq.exam_question_id AS exam_question_id,
        vq.question_number AS question_number,
        q.question_text AS question_text,
        COALESCE(q.question_type, 'mc') AS question_type,
        vao.answer_option_id AS answer_option_id,
        vao.option_label AS option_label,
        ao.option_text AS option_text,
{_BLANK_KEYS_SUBQUERY}
    FROM variant_question vq
    JOIN exam_question eq ON eq.exam_question_id = vq.exam_question_id
    JOIN question q ON q.question_id = eq.question_id
    LEFT JOIN variant_answer_option vao
        ON vao.variant_question_id = vq.variant_question_id
    LEFT JOIN answer_option ao
        ON ao.answer_option_id = vao.answer_option_id
       AND COALESCE(ao.is_displayed, TRUE) = TRUE
    WHERE vq.variant_id = $1
      AND eq.is_excluded = FALSE
    ORDER BY vq.question_number, vao.option_label
"""



# Manually graded questions (short answer / fill in the blank) have no lettered
# choices, so their answer key is the set of accepted answers stored on the
# hidden is_displayed = FALSE rows. Those never travel through
# variant_answer_option, so they are aggregated straight off answer_option
# rather than read from the option join above.
_ACCEPTED_ANSWERS_SUBQUERY = """
        (
            SELECT JSON_AGG(
                JSON_BUILD_OBJECT(
                    'blank_key', hidden.blank_key,
                    'option_text', hidden.option_text
                )
                ORDER BY hidden.blank_key NULLS FIRST, hidden.answer_option_id
            )
            FROM answer_option hidden
            WHERE hidden.question_id = q.question_id
              AND COALESCE(hidden.is_displayed, TRUE) = FALSE
        ) AS accepted_answers
"""

_VARIANT_ANSWER_KEY_ROWS_SELECT = f"""
    SELECT
        vq.variant_question_id AS variant_question_id,
        vq.exam_question_id AS exam_question_id,
        vq.question_number AS question_number,
        q.question_text AS question_text,
        COALESCE(q.question_type, 'mc') AS question_type,
        vao.answer_option_id AS answer_option_id,
        vao.option_label AS option_label,
        ao.option_text AS option_text,
        ao.is_correct AS is_correct,
{_ACCEPTED_ANSWERS_SUBQUERY}
    FROM variant_question vq
    JOIN exam_question eq ON eq.exam_question_id = vq.exam_question_id
    JOIN question q ON q.question_id = eq.question_id
    LEFT JOIN variant_answer_option vao ON vao.variant_question_id = vq.variant_question_id
    LEFT JOIN answer_option ao ON ao.answer_option_id = vao.answer_option_id
    WHERE vq.variant_id = $1
      AND eq.is_excluded = FALSE
    ORDER BY vq.question_number, vao.option_label
"""

# The original exam was never shuffled, so its preview/answer-key read
# straight off exam_question/answer_option (in stored question_number /
# default_label order) instead of the variant_question/variant_answer_option
# join the two selects above use -- same row shape otherwise, so both
# endpoints below reuse the exact same grouping logic as their variant
# counterparts.
_ORIGINAL_EXAM_DETAIL_ROWS_SELECT = f"""
    SELECT
        eq.exam_question_id AS exam_question_id,
        eq.question_number AS question_number,
        q.question_text AS question_text,
        COALESCE(q.question_type, 'mc') AS question_type,
        ao.answer_option_id AS answer_option_id,
        ao.default_label AS option_label,
        ao.option_text AS option_text,
{_BLANK_KEYS_SUBQUERY}
    FROM exam_question eq
    JOIN question q ON q.question_id = eq.question_id
    LEFT JOIN answer_option ao
        ON ao.question_id = q.question_id
       AND COALESCE(ao.is_displayed, TRUE) = TRUE
    WHERE eq.exam_id = $1
      AND eq.is_excluded = FALSE
    ORDER BY eq.question_number, ao.default_label
"""

_ORIGINAL_EXAM_ANSWER_KEY_ROWS_SELECT = f"""
    SELECT
        eq.exam_question_id AS exam_question_id,
        eq.question_number AS question_number,
        q.question_text AS question_text,
        COALESCE(q.question_type, 'mc') AS question_type,
        ao.answer_option_id AS answer_option_id,
        ao.default_label AS option_label,
        ao.option_text AS option_text,
        ao.is_correct AS is_correct,
{_ACCEPTED_ANSWERS_SUBQUERY}
    FROM exam_question eq
    JOIN question q ON q.question_id = eq.question_id
    LEFT JOIN answer_option ao
      ON ao.question_id = q.question_id
     AND COALESCE(ao.is_displayed, TRUE) = TRUE
    WHERE eq.exam_id = $1
      AND eq.is_excluded = FALSE
    ORDER BY eq.question_number, ao.default_label
"""



def _group_accepted_answers(raw) -> list[dict]:
    """Accepted answers grouped by cloze blank, in stored blank order.

    Short answer questions store their accepted answers with a NULL blank_key,
    so they collapse into a single group whose blank_key is None.
    """
    if not raw:
        return []

    entries = json.loads(raw) if isinstance(raw, str) else raw
    grouped: dict = {}
    for entry in entries:
        grouped.setdefault(entry["blank_key"], []).append(entry["option_text"])

    return [
        {"blank_key": blank_key, "answers": answers}
        for blank_key, answers in grouped.items()
    ]


def _group_answer_key_rows(rows, *, question_noun: str) -> tuple[list[dict], list[dict]]:
    """Collapse answer-key rows into (questions, issues).

    Manually graded questions never map a lettered option or a correct answer,
    so both "nothing is mapped" checks below would report an issue for every
    one of them. They are surfaced as graded-by-hand with their accepted
    answers instead, and only count as invalid when no accepted answer was
    ever stored for them.
    """
    questions_by_number: dict[int, dict] = {}
    issues: list[dict] = []

    for row in rows:
        question_number = row["question_number"]
        question = questions_by_number.setdefault(
            question_number,
            {
                "exam_question_id": row.get("exam_question_id"),
                "question_number": question_number,
                "question_text": row["question_text"],
                "question_type": row["question_type"],
                "graded_manually": (
                    row["question_type"] in MANUALLY_GRADED_QUESTION_TYPES
                ),
                "accepted_answers": _group_accepted_answers(
                    row["accepted_answers"]
                ),
                "answer_options": [],
                "correct_labels": [],
                "correct_options": [],
                "_has_any_option": False,
            },
        )

        if row["option_label"] is not None:
            question["_has_any_option"] = True
            question["answer_options"].append(
                {
                    "answer_option_id": row.get("answer_option_id"),
                    "option_label": row["option_label"],
                    "option_text": row["option_text"],
                }
            )

        if row["is_correct"] is True:
            question["correct_labels"].append(row["option_label"])
            question["correct_options"].append(
                {
                    "answer_option_id": row.get("answer_option_id"),
                    "option_label": row["option_label"],
                    "option_text": row["option_text"],
                }
            )

    answer_key_questions = []
    for question in questions_by_number.values():
        question_issues = []

        if question["graded_manually"]:
            if not question["accepted_answers"]:
                question_issues.append(
                    f"No accepted answer is stored for this {question_noun}."
                )
        else:
            if not question["_has_any_option"]:
                question_issues.append(
                    f"No answer options are mapped for this {question_noun}."
                )

            if not question["correct_labels"]:
                question_issues.append(
                    f"No correct answer is mapped for this {question_noun}."
                )

        for issue in question_issues:
            issues.append(
                {
                    "question_number": question["question_number"],
                    "issue": issue,
                }
            )

        answer_key_questions.append(
            {
                "exam_question_id": question["exam_question_id"],
                "question_number": question["question_number"],
                "question_text": question["question_text"],
                "question_type": question["question_type"],
                "graded_manually": question["graded_manually"],
                "accepted_answers": question["accepted_answers"],
                "answer_options": question["answer_options"],
                "correct_labels": question["correct_labels"],
                "correct_options": question["correct_options"],
                "is_valid": len(question_issues) == 0,
            }
        )

    return answer_key_questions, issues


def _group_paper_rows(rows) -> list[dict]:
    """Collapse one-row-per-option preview rows into one entry per question.

    Shared by the variant and original-exam previews, which return the same row
    shape. A question with no displayed option arrives as a single row whose
    option columns are NULL and becomes an entry with no options -- the paper
    draws a write-in area for those, so it must not be dropped.
    """
    questions: list[dict] = []
    by_number: dict[int, dict] = {}

    for row in rows:
        question = by_number.get(row["question_number"])
        if question is None:
            question = {
                "exam_question_id": row.get("exam_question_id"),
                "question_number": row["question_number"],
                "question_text": row["question_text"],
                "question_type": row["question_type"],
                "blank_keys": list(row["blank_keys"] or []),
                "answer_options": [],
            }
            by_number[row["question_number"]] = question
            questions.append(question)

        if row["option_label"] is None:
            continue

        question["answer_options"].append(
            {
                "answer_option_id": row.get("answer_option_id"),
                "option_label": row["option_label"],
                "option_text": row["option_text"],
            }
        )

    return questions


async def _require_owned_offering(
    db,
    offering_id: int,
    user_id: int,
    *,
    require_active: bool = False,
) -> dict:
    """
    Validate the instructor -> course -> offering access chain (UR2.20: the
    course owner or any co-instructor added as a course_member). Despite the
    name, this is an access check, not an ownership check.
    """
    row = await db.fetchrow(
        """
        SELECT
            co.offering_id,
            co.course_id,
            co.status AS offering_status,
            c.status AS course_status
        FROM course_offering co
        JOIN course c ON c.course_id = co.course_id
        WHERE co.offering_id = $1
          AND user_can_access_course(c.course_id, $2)
        """,
        offering_id,
        user_id,
    )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course offering not found",
        )

    result = dict(row)

    if require_active:
        if result["course_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived courses cannot be modified",
            )

        if result["offering_status"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived course offerings cannot be modified",
            )

    return result


async def _require_owned_exam(db, exam_id: int, current_user: dict) -> dict:
    """
    Fetch an exam, requiring the current instructor can access its course
    (UR2.20: owner or course_member) rather than requiring they created the
    exam itself — exams are shared collaboration territory like the rest of
    the course. Thin wrapper so the ~15 call sites in this file don't need
    to change — see app.services.exam_access for the shared implementation
    (also used by exam_questions.py and variant_assignments.py).
    """
    return await _require_owned_exam_access(db, exam_id, current_user)


_EXAM_READ_SELECT = EXAM_OWNER_SELECT.replace(
    "user_can_access_course(c.course_id, $2)",
    "user_can_access_offering(e.offering_id, $2, 'exams')",
)


async def _require_exam_read_access(db, exam_id: int, current_user: dict) -> dict:
    """Fetch an exam only when course staff have offering-level exam access."""
    row = await db.fetchrow(_EXAM_READ_SELECT, exam_id, int(current_user["sub"]))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam not found")
    return dict(row)


async def _require_owned_exam_locked(db, exam_id: int, current_user: dict) -> dict:
    """Same as `_require_owned_exam`, but locks the exam row (only `e`, not
    the joined course/offering rows) until the caller's transaction ends.

    Callers must invoke this from inside `async with db.transaction():`.
    Without the lock, a status/metadata update is validated against a
    snapshot that a concurrent request can invalidate before the write
    lands — e.g. two requests both read "ready", one archives it, then
    the other's now-stale "ready -> archived" write overwrites that
    archive. See `lock_exam_history` for the same pattern applied to
    variant history mutations.
    """
    return await _require_owned_exam_access(db, exam_id, current_user, lock=True)


def _ensure_exam_course_is_active(exam_row: dict) -> None:
    """Blocks management actions on an exam whose parent course or offering
    is archived."""
    if exam_row["course_status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived courses cannot be modified",
        )

    if exam_row["offering_status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived course offerings cannot be modified",
        )


async def _ensure_exam_title_is_unique(
    db,
    offering_id: int,
    exam_title: str,
    exam_id: int | None = None,
) -> None:
    if exam_id is None:
        row = await db.fetchrow(
            """
            SELECT exam_id
            FROM exam
            WHERE offering_id = $1
              AND LOWER(TRIM(exam_title)) = LOWER(TRIM($2))
              AND status != 'archived'
            """,
            offering_id,
            exam_title,
        )
    else:
        row = await db.fetchrow(
            """
            SELECT exam_id
            FROM exam
            WHERE offering_id = $1
              AND LOWER(TRIM(exam_title)) = LOWER(TRIM($2))
              AND exam_id != $3
              AND status != 'archived'
            """,
            offering_id,
            exam_title,
            exam_id,
        )

    if row is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An exam with this title already exists for this Course Offering",
        )


#: Name of the DB-level partial unique index backstopping
#: `_ensure_exam_title_is_unique`'s SELECT-then-INSERT check, which is a
#: TOCTOU race under concurrent requests. The pre-check above stays (it gives
#: a fast, friendly error before attempting a write); this is the actual
#: guard for the race window between that check and the write.
_TITLE_UNIQUE_CONSTRAINT = "exam_title_unique_per_offering"


def _is_title_conflict(exc: asyncpg.UniqueViolationError) -> bool:
    return getattr(exc, "constraint_name", None) == _TITLE_UNIQUE_CONSTRAINT


def _validate_exam_date_not_before_tomorrow(exam_date: date | None) -> None:
    if exam_date is None:
        return

    tomorrow = date.today() + timedelta(days=1)
    if exam_date < tomorrow:
        raise HTTPException(
            status_code=400,
            detail="Exam date must be tomorrow or later.",
        )


#: Once an exam leaves "draft", it's locked to status-only updates. Each key
#: lists the statuses it may move to via a plain `{"status": ...}` PATCH;
#: anything else for that status (structural edits, or a disallowed status)
#: is rejected.
_ALLOWED_STATUS_ONLY_TRANSITIONS = {
    "ready": {"archived"},
    "analytics_available": {"archived"},
}

#: Audit-log action for a status a PATCH can move an exam to. Statuses not
#: listed here (draft, analytics_available — the latter only ever reached
#: automatically via a results upload, never through this endpoint) log no
#: status-specific entry.
_STATUS_AUDIT_ACTIONS = {
    "archived": "exam.archive",
    "ready": "exam.finalize",
}

#: The exam front page's free-text fields -- see _validate_exam_update_lifecycle.
_FRONT_PAGE_TEXT_FIELDS = {"instructions", "standard_rules", "integrity_statement"}


def _validate_exam_update_lifecycle(
    existing_exam: dict,
    exam_update: ExamUpdate,
) -> None:
    fields_set = exam_update.model_fields_set
    current_status = existing_exam["status"]

    if current_status == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived exams cannot be modified",
        )

    if current_status in _ALLOWED_STATUS_ONLY_TRANSITIONS:
        allowed_next_statuses = _ALLOWED_STATUS_ONLY_TRANSITIONS[current_status]
        if fields_set == {"status"} and exam_update.status in allowed_next_statuses:
            return

        # Instructions/Standard Rules/Academic Integrity Statement are the
        # exam's front-page text, not structural content (questions/order/
        # marks) -- editable up through analytics_available so an instructor
        # can fix a typo or reformat a note without that being blocked by
        # the same lock that protects the locked exam content.
        if fields_set and fields_set <= _FRONT_PAGE_TEXT_FIELDS:
            return

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ready exams cannot be structurally modified",
        )

    if (
        "status" in fields_set
        and exam_update.status == "draft"
        and current_status != "draft"
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Exam status cannot be reverted to draft",
        )

    if "status" in fields_set and exam_update.status == "analytics_available":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Exam status moves to analytics_available automatically after a results upload",
        )

    if (
        current_status == "draft"
        and "status" in fields_set
        and exam_update.status not in (None, "draft", "ready", "archived")
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Draft exams can only move to ready or archived",
        )


async def _validate_exam_ready_for_finalization(
    db,
    exam_id: int,
    total_marks: Decimal | float,
) -> None:
    summary = await db.fetchrow(
        """
        SELECT
            COUNT(*)::int AS question_count,
            COUNT(*) FILTER (
                WHERE q.status != 'active' OR eq.marks <= 0
            )::int AS invalid_question_count,
            COUNT(DISTINCT eq.question_number)::int AS distinct_question_numbers,
            COALESCE(MIN(eq.question_number), 0)::int AS first_question_number,
            COALESCE(MAX(eq.question_number), 0)::int AS last_question_number,
            COALESCE(SUM(eq.marks), 0)::numeric AS assigned_total_marks
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        WHERE eq.exam_id = $1
          AND eq.is_excluded = FALSE
        """,
        exam_id,
    )

    question_count = int(summary["question_count"])
    errors = []

    if question_count == 0:
        errors.append("add at least one question")
    else:
        if int(summary["invalid_question_count"]) > 0:
            errors.append("remove inactive questions and use marks greater than zero")

        numbers_are_contiguous = (
            int(summary["distinct_question_numbers"]) == question_count
            and int(summary["first_question_number"]) == 1
            and int(summary["last_question_number"]) == question_count
        )
        if not numbers_are_contiguous:
            errors.append("save a complete question order starting at 1")

        stored_total_marks = Decimal(str(total_marks))
        assigned_total_marks = Decimal(str(summary["assigned_total_marks"]))
        if stored_total_marks != assigned_total_marks:
            errors.append("make total marks match the sum of assigned question marks")

    if errors:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Exam cannot be finalized: " + "; ".join(errors) + ".",
        )


@router.get("", response_model=list[ExamListItemResponse])
async def list_exams(
    status: Optional[Literal["draft", "ready", "analytics_available", "archived"]] = None,
    course_id: int | None = Query(default=None, ge=1),
    offering_id: int | None = Query(default=None, ge=1),
    limit: int | None = Query(default=None, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    List exams for every course the current user can access (UR2.20: courses
    they created plus any they were added to as a co-instructor).

    Optional course and offering filters support reverse lookup from the
    connected course workflow. Pagination is opt-in so existing callers keep
    receiving the full array unless they explicitly provide ``limit``. Each
    row also carries the owning course, a question count, and the distinct
    question banks used by the exam's attached questions, for the Manage
    Exams table.
    """
    user_id = int(current_user["sub"])

    rows = await db.fetch(
        """
        SELECT
            e.exam_id,
            e.offering_id,
            e.created_by_user_id,
            e.exam_title,
            e.exam_date,
            e.instructions,
            e.total_marks,
            e.status,
            e.created_at,
            c.course_id,
            c.course_name,
            c.course_code,
            c.status AS course_status,
            co.section AS offering_section,
            co.term AS offering_term,
            co.year AS offering_year,
            co.status AS offering_status,
            u.first_name AS created_by_first_name,
            u.last_name AS created_by_last_name,
            COALESCE(qc.question_count, 0) AS question_count,
            COALESCE(vc.variant_count, 0) AS variant_count,
            COALESCE(bl.banks, '[]') AS banks
        FROM exam e
        JOIN course_offering co
          ON co.offering_id = e.offering_id
        JOIN course c
          ON c.course_id = co.course_id
        JOIN "user" u
          ON u.user_id = e.created_by_user_id
        LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS question_count
            FROM exam_question eq
            WHERE eq.exam_id = e.exam_id
              AND eq.is_excluded = FALSE
        ) qc ON TRUE
        LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS variant_count
            FROM exam_variant ev
            WHERE ev.exam_id = e.exam_id
        ) vc ON TRUE
        LEFT JOIN LATERAL (
            SELECT json_agg(
                DISTINCT jsonb_build_object('bank_id', qb.bank_id, 'bank_name', qb.bank_name)
            )::text AS banks
            FROM exam_question eq
            JOIN question_bank_question qbq
              ON qbq.question_id = eq.question_id
            JOIN question_bank qb
              ON qb.bank_id = qbq.bank_id
            WHERE eq.exam_id = e.exam_id
        ) bl ON TRUE
        WHERE user_can_access_offering(e.offering_id, $1, 'exams')
          AND ($2::text IS NULL OR e.status = $2::text)
          AND ($3::int IS NULL OR co.course_id = $3::int)
          AND ($4::int IS NULL OR e.offering_id = $4::int)
        ORDER BY e.created_at DESC
        LIMIT COALESCE($5::int, 2147483647)
        OFFSET $6::int
        """,
        user_id,
        status,
        course_id,
        offering_id,
        limit,
        offset,
    )

    results = []
    for row in rows:
        item = dict(row)
        item["banks"] = (
            []
            if current_user.get("role") == "ta"
            else json.loads(item["banks"]) if item["banks"] else []
        )
        results.append(item)

    await record_ta_access(
        db,
        current_user,
        action="ta.exams.list",
        target_type="exam",
    )
    return results


@router.post("", response_model=ExamResponse, status_code=201)
async def create_exam(
    exam: ExamCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Create a new exam with draft status.
    """
    user_id = int(current_user["sub"])

    _validate_exam_date_not_before_tomorrow(exam.exam_date)

    await _require_owned_offering(
        db,
        exam.offering_id,
        user_id,
        require_active=True,
    )

    await _ensure_exam_title_is_unique(
        db,
        exam.offering_id,
        exam.exam_title,
    )

    try:
        row = await db.fetchrow(
            """
            INSERT INTO exam (
                offering_id,
                created_by_user_id,
                exam_title,
                exam_date,
                instructions,
                standard_rules,
                integrity_statement,
                total_marks,
                status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'draft')
            RETURNING
                exam_id,
                offering_id,
                created_by_user_id,
                exam_title,
                exam_date,
                instructions,
                standard_rules,
                integrity_statement,
                total_marks,
                status,
                created_at
            """,
            exam.offering_id,
            user_id,
            exam.exam_title,
            exam.exam_date,
            exam.instructions,
            exam.standard_rules,
            exam.integrity_statement,
            exam.total_marks,
        )
    except asyncpg.UniqueViolationError as exc:
        if not _is_title_conflict(exc):
            raise
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An exam with this title already exists for this Course Offering",
        ) from exc

    await write_audit_log(
        db,
        action="exam.create",
        success=True,
        actor_user_id=user_id,
        target_type="exam",
        target_id=row["exam_id"],
        target_label=row["exam_title"],
    )

    return dict(row)


#add get to get a specific exam by its ID, ensuring it belongs to the current user.
# This will be useful for the frontend when viewing or editing an exam.
@router.get("/{exam_id}", response_model=ExamDetailResponse)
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
            exam.exam_id,
            exam.offering_id,
            exam.created_by_user_id,
            exam.exam_title,
            exam.exam_date,
            exam.instructions,
            exam.standard_rules,
            exam.integrity_statement,
            exam.total_marks,
            exam.status,
            exam.created_at,
            course.course_id,
            course.course_name,
            -- Unarchiving an exam is refused while its course or offering is
            -- archived (see _ensure_exam_course_is_active), so this page needs
            -- the same two statuses the list page reads to say why up front
            -- rather than only on a failed click.
            course.status AS course_status,
            course_offering.section AS offering_section,
            course_offering.term AS offering_term,
            course_offering.year AS offering_year,
            course_offering.status AS offering_status,
            user_can_access_offering(exam.offering_id, $2, 'results') AS can_view_results,
            user_can_access_offering(exam.offering_id, $2, 'analytics') AS can_view_analytics,
            COALESCE(vc.variant_count, 0) AS variant_count
        FROM exam
        JOIN course_offering ON course_offering.offering_id = exam.offering_id
        JOIN course ON course.course_id = course_offering.course_id
        LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS variant_count
            FROM exam_variant ev
            WHERE ev.exam_id = exam.exam_id
        ) vc ON TRUE
        WHERE exam.exam_id = $1
          AND user_can_access_offering(exam.offering_id, $2, 'exams')
        """,
        exam_id,
        user_id,
    )

    if not row:
        raise HTTPException(status_code=404, detail="Exam not found")

    await record_ta_access(
        db,
        current_user,
        action="ta.exam.view",
        target_type="exam",
        target_id=exam_id,
    )
    return dict(row)


# This endpoint allows updating an existing exam.
# It checks that the exam belongs to the current user and then updates the provided fields.

@router.patch("/{exam_id}", response_model=ExamResponse)
async def update_exam(
    exam_id: int,
    exam_update: ExamUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Update an existing exam.
    """
    user_id = int(current_user["sub"])
    fields_set = exam_update.model_fields_set

    if not fields_set:
        raise HTTPException(
            status_code=400,
            detail="No fields to update",
        )

    if "exam_date" in fields_set:
        _validate_exam_date_not_before_tomorrow(exam_update.exam_date)


    if "offering_id" in fields_set:
        raise HTTPException(
            status_code=400,
            detail="Offering cannot be changed after exam creation.",
        )

    try:
        async with db.transaction():
            existing_exam = await _require_owned_exam_locked(db, exam_id, current_user)
            archiving = fields_set == {"status"} and exam_update.status == "archived"
            if not archiving:
                _ensure_exam_course_is_active(existing_exam)
            _validate_exam_update_lifecycle(existing_exam, exam_update)

            if (
                "status" in fields_set
                and exam_update.status == "ready"
                and existing_exam["status"] == "draft"
            ):
                effective_total_marks = (
                    exam_update.total_marks
                    if "total_marks" in fields_set
                    else existing_exam["total_marks"]
                )
                await _validate_exam_ready_for_finalization(
                    db,
                    exam_id,
                    effective_total_marks,
                )

            if "exam_title" in fields_set:
                await _ensure_exam_title_is_unique(
                    db,
                    existing_exam["offering_id"],
                    exam_update.exam_title,
                    exam_id,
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
                    END,
                    previous_status = CASE
                        WHEN $12::boolean THEN $13::text
                        ELSE previous_status
                    END,
                    standard_rules = CASE
                        WHEN $14::boolean THEN $15::text
                        ELSE standard_rules
                    END,
                    integrity_statement = CASE
                        WHEN $16::boolean THEN $17::text
                        ELSE integrity_statement
                    END
                WHERE exam_id = $11
                RETURNING
                    exam_id,
                    offering_id,
                    created_by_user_id,
                    exam_title,
                    exam_date,
                    instructions,
                    standard_rules,
                    integrity_statement,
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
                archiving,
                existing_exam["status"],
                "standard_rules" in fields_set,
                exam_update.standard_rules,
                "integrity_statement" in fields_set,
                exam_update.integrity_statement,
            )
    except asyncpg.UniqueViolationError as exc:
        if not _is_title_conflict(exc):
            raise
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An exam with this title already exists for this Course Offering",
        ) from exc

    if not row:
        raise HTTPException(status_code=404, detail="Exam not found or you do not have permission")

    status_audit_action = _STATUS_AUDIT_ACTIONS.get(exam_update.status) if "status" in fields_set else None
    if status_audit_action:
        await write_audit_log(
            db,
            action=status_audit_action,
            success=True,
            actor_user_id=user_id,
            target_type="exam",
            target_id=row["exam_id"],
            target_label=row["exam_title"],
        )
    if fields_set & {"exam_title", "exam_date", "total_marks", "instructions", "standard_rules", "integrity_statement"}:
        await write_audit_log(
            db,
            action="exam.update_metadata",
            success=True,
            actor_user_id=user_id,
            target_type="exam",
            target_id=row["exam_id"],
            target_label=row["exam_title"],
        )

    return dict(row)


@router.delete("/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_exam(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Permanently delete a draft or archived exam.

    Only drafts and archived exams can be deleted — anything still active in
    the exam's lifecycle (finalized, completed, analytics_available) should
    be archived instead. This exists so a blank draft created by
    mistake (e.g. via "Create a New Exam") or an archived exam nobody needs
    anymore isn't stuck cluttering the list forever.
    """
    user_id = int(current_user["sub"])

    async with db.transaction():
        existing_exam = await _require_owned_exam_locked(db, exam_id, current_user)

        if existing_exam["status"] not in ("draft", "archived"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Only draft or archived exams can be deleted",
            )

        # `student_variant_assignment` cascades on exam deletion (see
        # 07_student_variant_assignment.sql). An archived exam that once reached
        # "ready"/"analytics_available" may have real student-to-variant
        # assignments (UR2.13/UR2.16) — deleting it would silently and
        # irreversibly erase the scoring-alignment record. Draft exams can never
        # have assignments (they precede variant generation), so this only ever
        # blocks the archived case.
        assignment_count = await db.fetchval(
            "SELECT COUNT(*) FROM student_variant_assignment WHERE exam_id = $1",
            exam_id,
        )
        if assignment_count:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "This exam has student variant assignments on record and cannot "
                    "be permanently deleted; leave it archived to preserve the "
                    "scoring-alignment history."
                ),
            )

        await db.execute(
            "DELETE FROM exam WHERE exam_id = $1",
            exam_id,
        )

        await write_audit_log(
            db,
            action="exam.delete",
            success=True,
            actor_user_id=user_id,
            target_type="exam",
            target_id=exam_id,
            target_label=existing_exam["exam_title"],
        )


@router.post("/{exam_id}/unarchive", response_model=ExamResponse)
async def unarchive_exam(
    exam_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Restore an archived exam to the status it held before archiving.

    An archived *offering* is deliberately not a blocker: those exams live
    under "Other Offerings -> Archived Offerings", and any instructor with
    course access may pull them back.

    A sibling section that is still *active* is different. Exams another
    instructor archived there must stay frozen on Exam Detail (Part 2 of the
    course-offering rules): co-instructors can open and duplicate them, but
    only the creating instructor may unarchive. Without that gate a
    co-instructor could flip another instructor's archived exam back to live
    in a section they do not own.
    """
    user_id = int(current_user["sub"])

    try:
        async with db.transaction():
            existing_exam = await _require_owned_exam_locked(db, exam_id, current_user)

            if existing_exam["status"] != "archived":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Only archived exams can be unarchived",
                )

            if existing_exam["course_status"] == "archived":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Archived courses cannot be modified",
                )

            # Active sibling section + someone else's archive: leave it frozen.
            offering_is_active = existing_exam.get("offering_status") != "archived"
            if (
                offering_is_active
                and int(existing_exam["created_by_user_id"]) != user_id
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=(
                        "Only the instructor who created this exam can "
                        "unarchive it while its offering is still active"
                    ),
                )

            restored_status = existing_exam["previous_status"] or "draft"

            await _ensure_exam_title_is_unique(
                db,
                existing_exam["offering_id"],
                existing_exam["exam_title"],
                exam_id,
            )

            row = await db.fetchrow(
                """
                UPDATE exam
                SET status = $1, previous_status = NULL
                WHERE exam_id = $2
                RETURNING
                    exam_id,
                    offering_id,
                    created_by_user_id,
                    exam_title,
                    exam_date,
                    instructions,
                    standard_rules,
                    integrity_statement,
                    total_marks,
                    status,
                    created_at
                """,
                restored_status,
                exam_id,
            )
    except asyncpg.UniqueViolationError as exc:
        if not _is_title_conflict(exc):
            raise
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An exam with this title already exists for this Course Offering",
        ) from exc

    if not row:
        raise HTTPException(status_code=404, detail="Exam not found or you do not have permission")

    await write_audit_log(
        db,
        action="exam.unarchive",
        success=True,
        actor_user_id=user_id,
        target_type="exam",
        target_id=row["exam_id"],
        target_label=row["exam_title"],
    )

    return dict(row)


_COPY_SUFFIX_RE = re.compile(r"\s*\(Copy(?:\s+\d+)?\)$", re.IGNORECASE)


def _strip_copy_suffix(title: str) -> str:
    """Peels off a trailing "(Copy)"/"(Copy N)" so duplicating a duplicate
    bases off the original title instead of chaining "(Copy) (Copy)"."""
    while True:
        stripped = _COPY_SUFFIX_RE.sub("", title).strip()
        if stripped == title or not stripped:
            return title
        title = stripped


async def _exam_title_taken(
    db,
    offering_id: int,
    title: str,
) -> bool:
    existing = await db.fetchrow(
        """
        SELECT exam_id
        FROM exam
        WHERE offering_id = $1
          AND LOWER(TRIM(exam_title)) = LOWER(TRIM($2))
          AND status != 'archived'
        """,
        offering_id,
        title,
    )
    return existing is not None


_EXAM_TITLE_MAX_LENGTH = MAX_DISPLAY_NAME_LENGTH


def _truncate_with_suffix(base_title: str, suffix_text: str) -> str:
    """Truncates base_title so base_title + suffix_text fits in the
    exam_title column (VARCHAR(255))."""
    max_base_length = _EXAM_TITLE_MAX_LENGTH - len(suffix_text)
    return base_title[:max_base_length] + suffix_text


async def _generate_duplicate_title(
    db,
    offering_id: int,
    source_title: str,
) -> str:
    """Generates "Title (Copy)", then "Title (Copy 1)", "Title (Copy 2)", ...

    Truncates the base title as needed so the generated candidate never
    exceeds the exam_title column's 255-character limit.
    """
    base_title = _strip_copy_suffix(source_title)
    candidate = _truncate_with_suffix(base_title, " (Copy)")
    suffix = 1
    while await _exam_title_taken(db, offering_id, candidate):
        candidate = _truncate_with_suffix(base_title, f" (Copy {suffix})")
        suffix += 1
    return candidate


async def _copy_exam_variants(db, source_exam_id: int, new_exam_id: int) -> None:
    """Deep-copies exam_variant -> variant_question -> variant_answer_option
    from the source exam onto the new one using set-based INSERT ... SELECT
    statements instead of a per-row round trip for every variant/question/option.

    variant_question references exam_question_id (not question_id), and the
    new exam_question rows just inserted have different ids than the
    source's — so old exam_question_id is bridged to new exam_question_id
    via question_number, which is identical between the two since row order
    is preserved by the earlier INSERT ... SELECT. Old and new exam_variant
    rows are similarly bridged via variant_label, which is unique per exam_id.
    """
    await db.execute(
        """
        INSERT INTO exam_variant (exam_id, variant_label, status)
        SELECT $1, variant_label, status
        FROM exam_variant
        WHERE exam_id = $2
        """,
        new_exam_id,
        source_exam_id,
    )

    await db.execute(
        """
        INSERT INTO variant_question (variant_id, exam_question_id, question_number)
        SELECT new_ev.variant_id, new_eq.exam_question_id, vq.question_number
        FROM variant_question vq
        JOIN exam_variant old_ev ON old_ev.variant_id = vq.variant_id
        JOIN exam_variant new_ev
          ON new_ev.exam_id = $1
         AND new_ev.variant_label = old_ev.variant_label
        JOIN exam_question old_eq ON old_eq.exam_question_id = vq.exam_question_id
        JOIN exam_question new_eq
          ON new_eq.exam_id = $1
         AND new_eq.question_number = old_eq.question_number
        WHERE old_ev.exam_id = $2
        """,
        new_exam_id,
        source_exam_id,
    )

    await db.execute(
        """
        INSERT INTO variant_answer_option (variant_question_id, answer_option_id, option_label)
        SELECT new_vq.variant_question_id, vao.answer_option_id, vao.option_label
        FROM variant_answer_option vao
        JOIN variant_question old_vq ON old_vq.variant_question_id = vao.variant_question_id
        JOIN exam_variant old_ev ON old_ev.variant_id = old_vq.variant_id
        JOIN exam_variant new_ev
          ON new_ev.exam_id = $1
         AND new_ev.variant_label = old_ev.variant_label
        JOIN variant_question new_vq
          ON new_vq.variant_id = new_ev.variant_id
         AND new_vq.question_number = old_vq.question_number
        WHERE old_ev.exam_id = $2
        """,
        new_exam_id,
        source_exam_id,
    )


@router.post("/{exam_id}/duplicate", response_model=ExamResponse, status_code=201)
async def duplicate_exam(
    exam_id: int,
    payload: ExamDuplicateRequest = ExamDuplicateRequest(),
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Duplicate an exam as a new draft.

    Copies attached questions (with their marks, order, and mandatory flag)
    and the construction config, but not uploaded results. Variants are only
    copied when `keep_variants` is set and the source exam is "ready" or
    "analytics_available" — every other source status either predates
    variant generation or wouldn't have variants worth keeping. The
    duplicate always starts as a draft with no exam date, since a source
    exam this far into its lifecycle likely has a date already in the past.

    `target_offering_id` lands the copy in a different offering than the
    source's — the dashboard's "Other Offerings" section uses it to pull an
    exam from an archived term or a sibling section into the offering the
    instructor is currently working in.
    """
    user_id = int(current_user["sub"])
    source = await _require_owned_exam(db, exam_id, current_user)

    # Title uniqueness is scoped per offering, so every title check below has
    # to run against wherever the copy is actually landing, not the source.
    effective_offering_id = source["offering_id"]
    if (
        payload.target_offering_id is not None
        and payload.target_offering_id != source["offering_id"]
    ):
        # Only the destination has to be active. Reading out of an archived
        # offering is the whole point of "Other Offerings -> Archived ->
        # Duplicate", so the source's own archived state is not checked here.
        target = await _require_owned_offering(
            db,
            payload.target_offering_id,
            user_id,
            require_active=True,
        )
        # Access alone would let an instructor on two courses copy an exam
        # across them, which would drag the source's questions into a course
        # they don't belong to.
        if target["course_id"] != source["course_id"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An exam can only be duplicated into an offering of the same course",
            )
        effective_offering_id = payload.target_offering_id
    else:
        _ensure_exam_course_is_active(source)

    keep_variants = payload.keep_variants and source["status"] in ("ready", "analytics_available")

    requested_title = (
        payload.exam_title.strip() if payload.exam_title is not None else None
    )
    new_title = (
        requested_title
        if requested_title is not None
        else await _generate_duplicate_title(
            db, effective_offering_id, source["exam_title"]
        )
    )
    new_instructions = payload.instructions if payload.instructions is not None else source["instructions"]
    new_standard_rules = payload.standard_rules if payload.standard_rules is not None else source.get("standard_rules")
    new_integrity_statement = (
        payload.integrity_statement if payload.integrity_statement is not None else source.get("integrity_statement")
    )

    # Retries with a freshly-regenerated title (in a fresh transaction, since
    # a failed statement aborts the current one) if two concurrent requests
    # race to duplicate the same exam and both compute e.g. "Title (Copy)".
    max_attempts = 5
    for attempt in range(max_attempts):
        try:
            async with db.transaction():
                row = await db.fetchrow(
                    """
                    INSERT INTO exam (
                        offering_id,
                        created_by_user_id,
                        exam_title,
                        exam_date,
                        instructions,
                        standard_rules,
                        integrity_statement,
                        total_marks,
                        status
                    )
                    VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, 'draft')
                    RETURNING
                        exam_id,
                        offering_id,
                        created_by_user_id,
                        exam_title,
                        exam_date,
                        instructions,
                        standard_rules,
                        integrity_statement,
                        total_marks,
                        status,
                        created_at
                    """,
                    effective_offering_id,
                    user_id,
                    new_title,
                    new_instructions,
                    new_standard_rules,
                    new_integrity_statement,
                    source["total_marks"],
                )

                new_exam_id = row["exam_id"]

                if not payload.edited_questions:
                    await db.execute(
                        """
                        INSERT INTO exam_question (
                            exam_id,
                            question_id,
                            question_number,
                            marks,
                            is_mandatory,
                            is_excluded
                        )
                        SELECT
                            $1,
                            question_id,
                            question_number,
                            marks,
                            is_mandatory,
                            is_excluded
                        FROM exam_question WHERE exam_id = $2
                        """,
                        new_exam_id, exam_id,
                    )
                else:
                    edit_rows = [
                        {
                            "exam_question_id": int(exam_question_id),
                            "question_text": edit.question_text,
                            "answer_options": edit.answer_options,
                        }
                        for exam_question_id, edit in payload.edited_questions.items()
                        if (
                            edit.question_text is not None
                            or edit.answer_options is not None
                        )
                    ]
                    # Every column an edited question carries has to be listed
                    # explicitly below, or the clone silently takes the table
                    # default instead. question_type, answer_option.is_displayed
                    # and answer_option.blank_key were missing, which turned a
                    # cloned short answer / fill in the blank question into an
                    # 'mc' whose hidden accepted answers became displayed,
                    # lettered choices -- the export then printed the answers on
                    # the students' copy and dropped the write-in area, because
                    # both are keyed off the question having no displayed
                    # choices. points, the two general_feedback columns and
                    # answer_option.feedback were dropped the same way, just
                    # without a visible symptom. Add new question /
                    # answer_option columns here.
                    #
                    # usage_count and last_used_in_exam_id are deliberately not
                    # carried over: they count this question's own use, and a
                    # fresh clone has none yet.
                    await db.execute(
                        """
                        WITH edit_data AS (
                            SELECT *
                            FROM jsonb_to_recordset($3::jsonb) AS edits(
                                exam_question_id INTEGER,
                                question_text TEXT,
                                answer_options JSONB
                            )
                        ),
                        source_rows AS (
                            SELECT
                                eq.exam_question_id,
                                eq.question_id AS source_question_id,
                                eq.question_number,
                                eq.marks,
                                eq.is_mandatory,
                                eq.is_excluded,
                                q.question_text,
                                q.question_type,
                                q.difficulty,
                                q.topic,
                                q.learning_outcome,
                                q.points,
                                q.general_feedback_correct,
                                q.general_feedback_incorrect
                            FROM exam_question eq
                            JOIN question q ON q.question_id = eq.question_id
                            WHERE eq.exam_id = $2
                        ),
                        clones AS MATERIALIZED (
                            SELECT
                                source_rows.*,
                                edit_data.question_text AS edited_question_text,
                                edit_data.answer_options,
                                nextval(
                                    pg_get_serial_sequence('question', 'question_id')
                                )::INTEGER AS new_question_id
                            FROM source_rows
                            JOIN edit_data USING (exam_question_id)
                        ),
                        inserted_questions AS (
                            INSERT INTO question (
                                question_id,
                                question_text,
                                question_type,
                                difficulty,
                                topic,
                                learning_outcome,
                                points,
                                general_feedback_correct,
                                general_feedback_incorrect,
                                status
                            )
                            SELECT
                                new_question_id,
                                COALESCE(edited_question_text, question_text),
                                question_type,
                                difficulty,
                                topic,
                                learning_outcome,
                                points,
                                general_feedback_correct,
                                general_feedback_incorrect,
                                'active'
                            FROM clones
                            RETURNING question_id
                        ),
                        inserted_options AS (
                            INSERT INTO answer_option (
                                question_id,
                                option_text,
                                default_label,
                                is_correct,
                                is_displayed,
                                blank_key,
                                feedback
                            )
                            SELECT
                                clones.new_question_id,
                                COALESCE(replacement.option_text, ao.option_text),
                                ao.default_label,
                                ao.is_correct,
                                ao.is_displayed,
                                ao.blank_key,
                                ao.feedback
                            FROM clones
                            JOIN inserted_questions
                              ON inserted_questions.question_id = clones.new_question_id
                            JOIN answer_option ao
                              ON ao.question_id = clones.source_question_id
                            -- Matches on answer_option_id, so the hidden
                            -- accepted-answer rows -- which never reach the
                            -- caller, and so are never in this payload --
                            -- fall through to ao.option_text unchanged.
                            LEFT JOIN LATERAL (
                                SELECT edited_option.option_text
                                FROM jsonb_to_recordset(
                                    COALESCE(clones.answer_options, '[]'::jsonb)
                                ) AS edited_option(
                                    answer_option_id INTEGER,
                                    option_text TEXT
                                )
                                WHERE edited_option.answer_option_id = ao.answer_option_id
                                LIMIT 1
                            ) replacement ON TRUE
                            RETURNING answer_option_id
                        ),
                        inserted_bank_links AS (
                            INSERT INTO question_bank_question (
                                bank_id,
                                question_id,
                                source_label,
                                source_exam_name,
                                source_year,
                                notes
                            )
                            SELECT
                                qbq.bank_id,
                                clones.new_question_id,
                                qbq.source_label,
                                qbq.source_exam_name,
                                qbq.source_year,
                                qbq.notes
                            FROM clones
                            JOIN inserted_questions
                              ON inserted_questions.question_id = clones.new_question_id
                            JOIN question_bank_question qbq
                              ON qbq.question_id = clones.source_question_id
                            ON CONFLICT (bank_id, question_id) DO NOTHING
                            RETURNING question_bank_question_id
                        )
                        INSERT INTO exam_question (
                            exam_id,
                            question_id,
                            question_number,
                            marks,
                            is_mandatory,
                            is_excluded
                        )
                        SELECT
                            $1,
                            COALESCE(clones.new_question_id, source_rows.source_question_id),
                            source_rows.question_number,
                            source_rows.marks,
                            source_rows.is_mandatory,
                            source_rows.is_excluded
                        FROM source_rows
                        LEFT JOIN clones USING (exam_question_id)
                        LEFT JOIN inserted_questions
                          ON inserted_questions.question_id = clones.new_question_id
                        ORDER BY source_rows.question_number, source_rows.exam_question_id
                        """,
                        new_exam_id,
                        exam_id,
                        json.dumps(edit_rows),
                    )

                await db.execute(
                    """
                    INSERT INTO exam_construction_config (
                        exam_id, number_of_versions, questions_per_exam,
                        shuffle_questions, shuffle_answers, difficulty_distribution
                    )
                    SELECT $1, number_of_versions, questions_per_exam,
                           shuffle_questions, shuffle_answers, difficulty_distribution
                    FROM exam_construction_config
                    WHERE exam_id = $2
                    """,
                    new_exam_id,
                    exam_id,
                )

                if keep_variants:
                    await _copy_exam_variants(db, exam_id, new_exam_id)
            break
        except asyncpg.UniqueViolationError as exc:
            if not _is_title_conflict(exc):
                raise
            if attempt == max_attempts - 1:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "Unable to create a uniquely titled exam copy. "
                        "Please try a different title."
                    ),
                ) from exc
            new_title = await _generate_duplicate_title(
                db,
                effective_offering_id,
                requested_title or source["exam_title"],
            )

    await write_audit_log(
        db,
        action="exam.duplicate",
        success=True,
        actor_user_id=user_id,
        target_type="exam",
        target_id=row["exam_id"],
        target_label=row["exam_title"],
    )

    return dict(row)


_ACTIVE_VARIANT_GENERATION_JOB_STATUSES = ["queued", "processing"]


async def _enqueue_variant_generation_job(
    db,
    exam_id: int,
    user_id: int,
    payload: GenerateVariantsRequest,
    *,
    replace_existing: bool,
) -> VariantGenerationJobQueued:
    """
    Enqueues a generate/regenerate job, or hands back an already-active one
    for this exam instead of enqueueing a duplicate.

    The frontend's poll for a job gives up client-side after a few minutes
    (see ExamVariantPanel.jsx's JOB_POLL_TIMEOUT_MS) without cancelling the
    still-running server-side job, and its timeout message invites the user
    to "try again" -- which calls this same endpoint a second time. Without
    a check here, that retry (or any other double-submit: a second tab, a
    double click before the button disables) would queue a second job for
    the same exam, and the worker would race the two, persisting two
    independent sets of variants instead of one.
    """
    async with db.transaction():
        # Serialize against a concurrent enqueue for the same exam (same
        # lock generate/regenerate/result-upload/variant-assignment already
        # share for exam-history changes) so two near-simultaneous requests
        # can't both see "no active job" and both insert.
        await lock_exam_history(db, exam_id)

        existing_job = await db.fetchrow(
            """
            SELECT job_id, status, replace_existing
            FROM variant_generation_job
            WHERE exam_id = $1
              AND status = ANY($2::text[])
            ORDER BY created_at DESC
            LIMIT 1
            """,
            exam_id,
            _ACTIVE_VARIANT_GENERATION_JOB_STATUSES,
        )
        if existing_job is not None:
            # A queued/processing job is only safe to hand back as "your
            # request" if it's doing the same kind of work. `replace_existing`
            # isn't just another payload field -- it changes what the worker
            # does (wipe-and-replace vs. first-time generate; see
            # worker/worker_app/tasks.py:generate_exam_variants). Reusing a
            # generate job for a regenerate request (or vice versa) would
            # report success for an operation that was never actually queued.
            if existing_job["replace_existing"] == replace_existing:
                return VariantGenerationJobQueued(
                    job_id=existing_job["job_id"],
                    status=existing_job["status"],
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "An active variant-generation job for this exam is "
                    "already "
                    + (
                        "replacing existing variants"
                        if existing_job["replace_existing"]
                        else "generating variants"
                    )
                    + " (job_id="
                    + str(existing_job["job_id"])
                    + "). Wait for it to finish before requesting a "
                    + ("replace" if replace_existing else "generate")
                    + "."
                ),
            )

        job_id = await db.fetchval(
            """
            INSERT INTO variant_generation_job (
                exam_id,
                requested_by_user_id,
                count,
                strategy,
                replace_existing,
                status
            )
            VALUES ($1, $2, $3, $4, $5, 'queued')
            RETURNING job_id
            """,
            exam_id,
            user_id,
            payload.count,
            payload.strategy,
            replace_existing,
        )
        return VariantGenerationJobQueued(job_id=job_id, status="queued")


@router.post(
    "/{exam_id}/generate-variants",
    response_model=VariantGenerationJobQueued,
    status_code=status.HTTP_202_ACCEPTED,
)
async def generate_exam_variants(
    exam_id: int,
    payload: GenerateVariantsRequest,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Enqueue randomized exam variant generation (FR13.1–FR13.5).

    The actual work — fetching questions, building permutations, and
    persisting rows to exam_variant, variant_question, and
    variant_answer_option — happens asynchronously in the worker (see
    worker/worker_app/tasks.py: generate_exam_variants). This handler only performs
    cheap synchronous validation and queues a job; poll
    GET /{exam_id}/generate-variants/jobs/{job_id} for the result.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _ensure_exam_course_is_active(exam)
    if exam["status"] != "ready":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Variants can only be generated for ready exams",
        )
    user_id = int(current_user["sub"])

    return await _enqueue_variant_generation_job(
        db, exam_id, user_id, payload, replace_existing=False
    )


@router.get(
    "/{exam_id}/generate-variants/jobs/{job_id}",
    response_model=VariantGenerationJobStatus,
)
async def get_variant_generation_job(
    exam_id: int,
    job_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """Poll the status/result of a queued generate/regenerate variants job."""
    await _require_owned_exam(db, exam_id, current_user)

    row = await db.fetchrow(
        """
        SELECT job_id, exam_id, status, result, error_message
        FROM variant_generation_job
        WHERE job_id = $1 AND exam_id = $2
        """,
        job_id,
        exam_id,
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    result = None
    raw_result = row["result"]
    if raw_result is not None:
        result = GenerateVariantsResponse(
            **(json.loads(raw_result) if isinstance(raw_result, str) else raw_result)
        )

    return VariantGenerationJobStatus(
        job_id=row["job_id"],
        exam_id=row["exam_id"],
        status=row["status"],
        result=result,
        error_message=row["error_message"],
    )


@router.get("/{exam_id}/variants", response_model=list[VariantResponse])
async def list_exam_variants(
    exam_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_course_staff),
):
    """List generated variants for an exam visible to assigned course staff."""
    await _require_exam_read_access(db, exam_id, current_user)
    await record_ta_access(
        db,
        current_user,
        action="ta.exam.variants.view",
        target_type="exam",
        target_id=exam_id,
    )
    rows = await db.fetch(_VARIANT_SELECT, exam_id)
    return attach_sequential_version_numbers(rows)


@router.get(
    "/{exam_id}/variants/{variant_id}",
    response_model=VariantDetailResponse,
)
async def get_exam_variant_detail(
    exam_id: int,
    variant_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_course_staff),
):
    """
    Return one variant's student-facing paper for preview (FR13.7).

    Questions are ordered by the variant's shuffled question order and answer
    options carry the variant's shuffled labels. Correct answers are not
    included so this preview matches the student copy.
    """
    exam = await _require_exam_read_access(db, exam_id, current_user)
    await record_ta_access(
        db,
        current_user,
        action="ta.exam.variant.view",
        target_type="exam",
        target_id=exam_id,
    )

    variant_row = await db.fetchrow(_VARIANT_DETAIL_SELECT, variant_id, exam_id)
    if variant_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Variant not found",
        )

    rows = await db.fetch(_VARIANT_DETAIL_ROWS_SELECT, variant_id)
    version_by_id = await fetch_variant_version_map(db, exam_id)

    questions = _group_paper_rows(rows)

    return VariantDetailResponse(
        variant_id=variant_row["variant_id"],
        exam_id=variant_row["exam_id"],
        variant_label=variant_row["variant_label"],
        version_number=version_by_id.get(variant_row["variant_id"]),
        status=variant_row["status"],
        generated_at=variant_row["generated_at"],
        exam_title=exam["exam_title"],
        instructions=exam.get("instructions"),
        standard_rules=exam.get("standard_rules"),
        integrity_statement=exam.get("integrity_statement"),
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
        exam = await _require_exam_read_access(db, exam_id, current_user)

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

        version_by_id = await fetch_variant_version_map(db, exam_id)

    await record_ta_access(
        db,
        current_user,
        action="ta.exam.answer_key.view",
        target_type="exam",
        target_id=exam_id,
    )

    answer_key_questions, issues = _group_answer_key_rows(
        rows,
        question_noun="variant question",
    )

    return {
        "variant_id": variant_row["variant_id"],
        "exam_id": variant_row["exam_id"],
        "variant_label": variant_row["variant_label"],
        "version_number": version_by_id.get(variant_row["variant_id"]),
        "status": variant_row["status"],
        "generated_at": variant_row["generated_at"],
        "exam_title": exam["exam_title"],
        "is_valid": len(issues) == 0,
        "issue_count": len(issues),
        "issues": issues,
        "questions": answer_key_questions,
    }


@router.get(
    "/{exam_id}/original",
    response_model=OriginalExamDetailResponse,
)
async def get_original_exam_detail(
    exam_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_course_staff),
):
    """
    Return the original (unshuffled) exam's student-facing paper for
    preview -- the same V0 row shown alongside generated variants, in the
    same shape as get_exam_variant_detail so the frontend can reuse its
    variant preview rendering. Correct answers are not included.
    """
    exam = await _require_exam_read_access(db, exam_id, current_user)
    await record_ta_access(
        db,
        current_user,
        action="ta.exam.original.view",
        target_type="exam",
        target_id=exam_id,
    )

    rows = await db.fetch(_ORIGINAL_EXAM_DETAIL_ROWS_SELECT, exam_id)

    questions = _group_paper_rows(rows)

    return OriginalExamDetailResponse(
        exam_id=exam_id,
        exam_title=exam["exam_title"],
        instructions=exam.get("instructions"),
        standard_rules=exam.get("standard_rules"),
        integrity_statement=exam.get("integrity_statement"),
        questions=questions,
    )


@router.get(
    "/{exam_id}/original/answer-key",
    response_model=OriginalExamAnswerKeyResponse,
)
async def get_original_exam_answer_key(
    exam_id: int,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Return and validate the original exam's answer key -- the same
    correct-answer mapping exports and result grading for V0 use, in the
    same shape as get_variant_answer_key.
    """
    exam = await _require_exam_read_access(db, exam_id, current_user)

    rows = await db.fetch(_ORIGINAL_EXAM_ANSWER_KEY_ROWS_SELECT, exam_id)

    await record_ta_access(
        db,
        current_user,
        action="ta.exam.original_answer_key.view",
        target_type="exam",
        target_id=exam_id,
    )

    answer_key_questions, issues = _group_answer_key_rows(
        rows,
        question_noun="question",
    )

    return {
        "exam_id": exam_id,
        "exam_title": exam["exam_title"],
        "is_valid": len(issues) == 0,
        "issue_count": len(issues),
        "issues": issues,
        "questions": answer_key_questions,
    }


@router.patch(
    "/{exam_id}/variants",
    response_model=VariantGenerationJobQueued,
    status_code=status.HTTP_202_ACCEPTED,
)
async def regenerate_exam_variants(
    exam_id: int,
    payload: GenerateVariantsRequest,
    db=Depends(get_db),
    current_user: dict = Depends(require_instructor),
):
    """
    Enqueue replacement of existing variants (blocked when historical
    references — variant assignments or uploaded results — exist).

    Like `generate_exam_variants`, the actual replacement happens
    asynchronously in the worker; this only performs the cheap synchronous
    checks (finalized status, no blocking history) that give immediate
    feedback, then queues a job. The worker re-checks the blocking-history
    condition itself as a defense against races.
    """
    exam = await _require_owned_exam(db, exam_id, current_user)
    _ensure_exam_course_is_active(exam)
    if exam["status"] != "ready":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Variants can only be generated for ready exams",
        )

    try:
        await ensure_variants_can_be_replaced(db, exam_id)
    except VariantRegenerationBlockedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    user_id = int(current_user["sub"])

    return await _enqueue_variant_generation_job(
        db, exam_id, user_id, payload, replace_existing=True
    )

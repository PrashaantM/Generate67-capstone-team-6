"""
Automatic exam question selection from linked question pools.

Issue #5 Sub-tasks 5.1–5.2: parametric exam construction.
Implements FR4.1 pool substitution driven by UR2.9 exam_construction_config.
"""

from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

import asyncpg

DIFFICULTY_LEVELS = ("easy", "medium", "hard")
DEFAULT_MARKS_BY_DIFFICULTY: dict[str, Decimal] = {
    "easy": Decimal("1"),
    "medium": Decimal("2"),
    "hard": Decimal("3"),
}


@dataclass(frozen=True)
class QuestionSelection:
    question_id: int
    difficulty: str
    marks: Decimal
    is_mandatory: bool
    question_text: str | None = None


@dataclass
class ValidationResult:
    is_valid: bool
    required: dict[str, int] = field(default_factory=dict)
    available: dict[str, int] = field(default_factory=dict)
    missing: dict[str, int] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


class NoPoolsLinkedError(LookupError):
    """Raised when an exam has no linked question pools (FR4.1 prerequisite)."""


class MissingConstructionConfigError(LookupError):
    """Raised when exam_construction_config is missing or incomplete."""


class InsufficientQuestionsError(ValueError):
    """Raised when linked pools cannot satisfy the UR2.9 difficulty distribution."""

    def __init__(self, required: dict[str, int], available: dict[str, int]):
        self.required = required
        self.available = available
        missing = {
            level: required[level] - available.get(level, 0)
            for level in DIFFICULTY_LEVELS
            if required.get(level, 0) > available.get(level, 0)
        }
        parts = [f"need {count} more {level}" for level, count in missing.items()]
        message = "Insufficient questions for difficulty distribution"
        if parts:
            message += ": " + ", ".join(parts)
        super().__init__(message)


class ExistingNonMandatoryQuestionsError(ValueError):
    """
    Raised when an exam already has non-mandatory questions attached and the
    caller didn't opt in to replacing them via clear_existing_non_mandatory.

    The check-then-insert this guards against is only race-free because
    both the count check and the insert happen inside the same
    `auto_generate_exam_questions` transaction, with the exam row locked
    first — two concurrent auto-generate calls (e.g. a double-click)
    serialize on that lock instead of both reading "no existing questions"
    and each attaching their own full set.
    """

    def __init__(self, count: int):
        self.count = count
        super().__init__(
            f"Exam already has {count} non-mandatory question(s). "
            "Generating a new exam will remove them."
        )


class MandatoryProtectionError(ValueError):
    """
    Raised when shrinking a difficulty level would require excluding a
    mandatory-flagged question. Mandatory questions are a hard floor per
    difficulty — this is never silently done, unlike the old last-resort
    fallback in `_select_removal_candidates`.
    """

    def __init__(self, conflict: dict[str, int]):
        self.conflict = conflict
        parts = [
            f"exclude {count} more {level}"
            for level, count in conflict.items()
            if count > 0
        ]
        message = "Cannot reduce difficulty distribution: mandatory question(s) would need to be excluded"
        if parts:
            message += " (need to " + ", ".join(parts) + ")"
        message += ". Unmark them as mandatory first, or keep the count higher."
        super().__init__(message)


def _parse_jsonb(value: Any) -> dict[str, Any]:
    if value is None:
        return {}
    if isinstance(value, str):
        return json.loads(value)
    return dict(value)


def _empty_difficulty_counts() -> dict[str, int]:
    return {level: 0 for level in DIFFICULTY_LEVELS}


def normalize_distribution(distribution: dict[str, Any]) -> dict[str, int]:
    normalized = _empty_difficulty_counts()
    for level in DIFFICULTY_LEVELS:
        raw = distribution.get(level, 0)
        normalized[level] = int(raw) if raw is not None else 0
    return normalized


def calculate_marks_by_difficulty(
    difficulty: str,
    marks_by_difficulty: dict[str, Decimal] | None = None,
) -> Decimal:
    lookup = marks_by_difficulty or DEFAULT_MARKS_BY_DIFFICULTY
    return lookup.get(difficulty, Decimal("1"))


def resolve_default_marks(
    points: Decimal | float | None,
    difficulty: str,
    marks_by_difficulty: dict[str, Decimal] | None = None,
    *,
    blank_count: int | None = None,
) -> Decimal:
    """Resolves the marks value for a question that has no explicit
    per-question override, in priority order:

    1. An instructor-supplied marks_by_difficulty entry for this exact
       difficulty (an explicit, in-the-moment decision for this exam).
    2. The question's own suggested points (e.g. imported from a
       Respondus "Points:" line) -- a bank-level default.
    3. calculate_marks_by_difficulty's usual difficulty-based default,
       multiplied by blank_count for a fill in the blank question.

    A marks_by_difficulty override only applies to the difficulty it
    explicitly names -- e.g. the auto-generation UI now sends only the
    difficulty levels the instructor actually touched, so a difficulty
    missing from that dict must fall through to (2)/(3) exactly as if no
    override had been given, not silently collapse to
    calculate_marks_by_difficulty's flat-1 fallback for an unlisted key.

    points == 0 (a legitimate "ungraded/practice" bank-level default, see
    schemas.questions.QuestionCreate.points) is treated the same as no
    points at all here, not as an explicit 0 -- exam_question.marks must
    stay positive (Finalize rejects any active question with marks <= 0),
    so a 0-point question falls through to the difficulty-based default
    instead of silently producing an un-finalizable 0-mark row.

    blank_count is the number of blanks in a fill in the blank question
    (0/None for every other type). It scales (3) only. A five-blank cloze
    and a one-line multiple choice are not the same amount of work, so
    leaving them both on a flat difficulty default puts the cloze into the
    exam badly underweighted, and manual grading then caps the blanks at
    that total. (1) and (2) are left alone deliberately: both are a mark
    total somebody actually chose -- the Respondus "Points:" directive is
    a total for the question, not a per-blank figure -- and multiplying an
    entered 2 into a 10 is worse than the underweighting this fixes.
    """
    has_explicit_override = (
        marks_by_difficulty is not None and difficulty in marks_by_difficulty
    )
    if has_explicit_override:
        return calculate_marks_by_difficulty(difficulty, marks_by_difficulty)
    if points is not None and points > 0:
        return Decimal(str(points))
    base = calculate_marks_by_difficulty(difficulty, None)
    # A cloze with no blanks recorded still has to be worth something, so
    # anything under 1 leaves the base default untouched.
    if blank_count is not None and blank_count > 1:
        return base * Decimal(blank_count)
    return base


def apply_difficulty_distribution(
    available_by_difficulty: dict[str, list[dict[str, Any]]],
    distribution: dict[str, int],
    rng: random.Random,
) -> list[dict[str, Any]]:
    selected: list[dict[str, Any]] = []
    for level in DIFFICULTY_LEVELS:
        count = distribution.get(level, 0)
        if count <= 0:
            continue
        pool = available_by_difficulty.get(level, [])
        if len(pool) < count:
            raise InsufficientQuestionsError(distribution, {level: len(pool)})
        selected.extend(rng.sample(pool, count))
    return selected


async def _fetch_construction_config(
    db: asyncpg.Connection,
    exam_id: int,
) -> dict[str, Any]:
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
            difficulty_distribution
        FROM exam_construction_config
        WHERE exam_id = $1
        """,
        exam_id,
    )
    if not row:
        raise MissingConstructionConfigError(
            f"Please select the difficulty distribution for the exam you want to auto-generate"
        )
    config = dict(row)
    config["difficulty_distribution"] = normalize_distribution(
        _parse_jsonb(config.get("difficulty_distribution"))
    )
    return config


async def _fetch_linked_pools(db: asyncpg.Connection, exam_id: int) -> list[dict[str, Any]]:
    rows = await db.fetch(
        """
        SELECT
            p.pool_id,
            p.exam_id,
            p.bank_id,
            p.questions_to_draw,
            p.difficulty_distribution,
            qb.bank_name
        FROM exam_question_pool p
        JOIN question_bank qb ON qb.bank_id = p.bank_id
        WHERE p.exam_id = $1
          AND qb.status = 'active'
        ORDER BY p.pool_id
        """,
        exam_id,
    )
    pools = []
    for row in rows:
        pool = dict(row)
        pool["difficulty_distribution"] = normalize_distribution(
            _parse_jsonb(pool.get("difficulty_distribution"))
        )
        pools.append(pool)
    return pools


async def _fetch_mandatory_questions(
    db: asyncpg.Connection,
    exam_id: int,
) -> list[dict[str, Any]]:
    rows = await db.fetch(
        """
        SELECT
            eq.question_id,
            eq.question_number,
            eq.marks,
            q.difficulty,
            q.question_text
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        WHERE eq.exam_id = $1
          AND eq.is_mandatory = TRUE
          AND eq.is_excluded = FALSE
        ORDER BY eq.question_number
        """,
        exam_id,
    )
    return [dict(row) for row in rows]


async def _fetch_attached_questions(
    db: asyncpg.Connection,
    exam_id: int,
) -> list[dict[str, Any]]:
    """
    Every exam_question row attached to this exam, included and
    soft-excluded alike — a soft-excluded row is still reachable at zero
    pool cost via reconciliation's reinclude path (see
    `_compute_reconciliation_plan`'s diff > 0 branch), so it counts as
    capacity here just like an included one does.
    """
    rows = await db.fetch(
        """
        SELECT
            eq.question_id,
            eq.question_number,
            eq.marks,
            q.difficulty,
            q.question_text
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        WHERE eq.exam_id = $1
        ORDER BY eq.question_number
        """,
        exam_id,
    )
    return [dict(row) for row in rows]


async def get_pool_capacity(db: asyncpg.Connection, exam_id: int) -> dict[str, int]:
    """
    Total active, non-permanently-excluded questions reachable for this exam
    at each difficulty: every question already attached to the exam
    (mandatory or not, included or soft-excluded — an instructor curating
    questions by hand shouldn't need to also link a pool for those to count,
    and a soft-excluded one can always be reincluded for free) plus whatever
    else is still available in linked pools.

    This is the single source of truth for the default shown in the
    parameter panels and the reconciliation shortfall math. It is informational
    only — saving exam_construction_config (PUT/PATCH construction-config)
    intentionally does not enforce this cap server-side, since an instructor
    can save a target distribution before linking pools or before the linked
    pools' contents can satisfy it; the cap is enforced client-side on Save
    and authoritatively at generation/reconciliation time.
    """
    attached_rows = await _fetch_attached_questions(db, exam_id)
    attached_ids = {row["question_id"] for row in attached_rows}
    attached_by_difficulty = _empty_difficulty_counts()
    for row in attached_rows:
        difficulty = row.get("difficulty")
        if difficulty in attached_by_difficulty:
            attached_by_difficulty[difficulty] += 1

    available_grouped = await _fetch_available_questions_from_pools(
        db, exam_id, exclude_question_ids=attached_ids,
    )

    return {
        level: attached_by_difficulty[level] + len(available_grouped.get(level, []))
        for level in DIFFICULTY_LEVELS
    }


async def _fetch_available_questions_from_pools(
    db: asyncpg.Connection,
    exam_id: int,
    *,
    exclude_question_ids: set[int],
) -> dict[str, list[dict[str, Any]]]:
    rows = await db.fetch(
        """
        SELECT DISTINCT ON (q.question_id)
            q.question_id,
            q.question_text,
            q.difficulty,
            q.usage_count,
            q.points,
            (
                SELECT COUNT(DISTINCT ao.blank_key)
                FROM answer_option ao
                WHERE ao.question_id = q.question_id
                  AND ao.blank_key IS NOT NULL
            ) AS blank_count
        FROM exam_question_pool ep
        JOIN question_bank qb ON qb.bank_id = ep.bank_id AND qb.status = 'active'
        JOIN question_bank_question qbq ON qbq.bank_id = ep.bank_id
        JOIN question q ON q.question_id = qbq.question_id
        WHERE ep.exam_id = $1
          AND q.status = 'active'
          AND q.difficulty IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM exam_question excluded_eq
              WHERE excluded_eq.exam_id = $1
                AND excluded_eq.question_id = q.question_id
                AND excluded_eq.is_excluded = TRUE
          )
          AND q.question_id != ALL($2::int[])
        ORDER BY q.question_id, q.usage_count ASC, q.question_id ASC
        """,
        exam_id,
        list(exclude_question_ids),
    )

    grouped = {level: [] for level in DIFFICULTY_LEVELS}
    for row in rows:
        difficulty = row["difficulty"]
        if difficulty in grouped:
            grouped[difficulty].append(dict(row))
    return grouped


def _validate_distribution_against_config(
    distribution: dict[str, int],
    questions_per_exam: int,
) -> list[str]:
    errors: list[str] = []
    total = sum(distribution.values())
    if total != questions_per_exam:
        errors.append(
            f"Difficulty distribution ({total}) must equal questions_per_exam "
            f"({questions_per_exam})."
        )
    for level in DIFFICULTY_LEVELS:
        if distribution.get(level, 0) < 0:
            errors.append(f"{level} count cannot be negative.")
    return errors


def _remaining_distribution_after_mandatory(
    distribution: dict[str, int],
    mandatory_by_difficulty: dict[str, int],
) -> dict[str, int]:
    remaining = _empty_difficulty_counts()
    for level in DIFFICULTY_LEVELS:
        remaining[level] = max(0, distribution.get(level, 0) - mandatory_by_difficulty.get(level, 0))
    return remaining


def _mandatory_difficulty_errors(mandatory_rows: list[dict[str, Any]]) -> list[str]:
    errors: list[str] = []
    for row in mandatory_rows:
        difficulty = row.get("difficulty")
        if difficulty not in DIFFICULTY_LEVELS:
            errors.append(
                f"Mandatory question {row['question_id']} must have difficulty "
                f"easy, medium, or hard."
            )
    return errors


async def validate_question_pool(
    db: asyncpg.Connection,
    exam_id: int,
) -> ValidationResult:
    result = ValidationResult(is_valid=True)

    try:
        config = await _fetch_construction_config(db, exam_id)
    except MissingConstructionConfigError as exc:
        result.is_valid = False
        result.errors.append(str(exc))
        return result

    pools = await _fetch_linked_pools(db, exam_id)
    if not pools:
        result.is_valid = False
        result.errors.append(
            "At least one question pool must be linked to the exam."
        )
        return result

    distribution = config["difficulty_distribution"]
    questions_per_exam = int(config["questions_per_exam"])
    result.errors.extend(_validate_distribution_against_config(distribution, questions_per_exam))
    if result.errors:
        result.is_valid = False
        return result

    mandatory = await _fetch_mandatory_questions(db, exam_id)
    mandatory_ids = {row["question_id"] for row in mandatory}
    mandatory_by_difficulty = _empty_difficulty_counts()
    result.errors.extend(_mandatory_difficulty_errors(mandatory))
    if result.errors:
        result.is_valid = False
        return result

    for row in mandatory:
        difficulty = row["difficulty"]
        mandatory_by_difficulty[difficulty] += 1

    available_grouped = await _fetch_available_questions_from_pools(
        db,
        exam_id,
        exclude_question_ids=mandatory_ids,
    )
    remaining = _remaining_distribution_after_mandatory(distribution, mandatory_by_difficulty)

    result.required = remaining
    result.available = {level: len(available_grouped.get(level, [])) for level in DIFFICULTY_LEVELS}
    result.missing = {
        level: max(0, remaining[level] - result.available[level])
        for level in DIFFICULTY_LEVELS
    }

    if any(result.missing[level] > 0 for level in DIFFICULTY_LEVELS):
        result.is_valid = False
        result.errors.append(
            InsufficientQuestionsError(remaining, result.available).__str__()
        )
    else:
        for level in DIFFICULTY_LEVELS:
            if remaining[level] > 0 and remaining[level] == result.available[level]:
                result.warnings.append(
                    f"Using all {remaining[level]} available {level} questions from linked pools."
                )

    return result


async def select_questions_by_criteria(
    db: asyncpg.Connection,
    exam_id: int,
    *,
    seed: str | int | None = None,
    marks_by_difficulty: dict[str, Decimal] | None = None,
) -> list[QuestionSelection]:
    validation = await validate_question_pool(db, exam_id)
    if not validation.is_valid:
        if validation.errors:
            raise ValueError(validation.errors[0])
        raise InsufficientQuestionsError(validation.required, validation.available)

    config = await _fetch_construction_config(db, exam_id)
    if seed is None:
        seed = config.get("randomization_seed")
    distribution = config["difficulty_distribution"]
    rng = random.Random(seed)

    mandatory_rows = await _fetch_mandatory_questions(db, exam_id)
    mandatory_ids = {row["question_id"] for row in mandatory_rows}
    mandatory_by_difficulty = _empty_difficulty_counts()
    selections: list[QuestionSelection] = []

    mandatory_errors = _mandatory_difficulty_errors(mandatory_rows)
    if mandatory_errors:
        raise ValueError(mandatory_errors[0])

    for row in mandatory_rows:
        difficulty = row["difficulty"]
        mandatory_by_difficulty[difficulty] += 1
        selections.append(
            QuestionSelection(
                question_id=row["question_id"],
                difficulty=difficulty,
                marks=Decimal(str(row["marks"])),
                is_mandatory=True,
                question_text=row.get("question_text"),
            )
        )

    remaining = _remaining_distribution_after_mandatory(distribution, mandatory_by_difficulty)
    available_grouped = await _fetch_available_questions_from_pools(
        db,
        exam_id,
        exclude_question_ids=mandatory_ids,
    )

    try:
        sampled = apply_difficulty_distribution(available_grouped, remaining, rng)
    except InsufficientQuestionsError as exc:
        raise InsufficientQuestionsError(exc.required, exc.available) from exc

    for row in sampled:
        difficulty = row["difficulty"]
        selections.append(
            QuestionSelection(
                question_id=row["question_id"],
                difficulty=difficulty,
                marks=resolve_default_marks(
                    row.get("points"),
                    difficulty,
                    marks_by_difficulty,
                    blank_count=row.get("blank_count"),
                ),
                is_mandatory=False,
                question_text=row.get("question_text"),
            )
        )

    return selections


async def update_question_usage(
    db: asyncpg.Connection,
    question_ids: list[int],
    exam_id: int,
) -> None:
    if not question_ids:
        return
    await db.execute(
        """
        UPDATE question
        SET usage_count = usage_count + 1,
            last_used_in_exam_id = $2
        WHERE question_id = ANY($1::int[])
        """,
        question_ids,
        exam_id,
    )


async def clear_non_mandatory_questions(
    db: asyncpg.Connection,
    exam_id: int,
) -> int:
    result = await db.execute(
        """
        DELETE FROM exam_question
        WHERE exam_id = $1 AND is_mandatory = FALSE AND is_excluded = FALSE
        """,
        exam_id,
    )

    mandatory_rows = await db.fetch(
        """
        SELECT exam_question_id
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY question_number, exam_question_id
        """,
        exam_id,
    )
    mandatory_ids = [int(row["exam_question_id"]) for row in mandatory_rows]
    if mandatory_ids:
        # Move every survivor out of the positive numbering range first so the
        # per-exam unique constraint cannot collide while gaps are closed.
        await db.execute(
            """
            UPDATE exam_question
            SET question_number = -exam_question_id
            WHERE exam_id = $1
            """,
            exam_id,
        )
        await db.execute(
            """
            UPDATE exam_question AS eq
            SET question_number = numbering.question_number
            FROM unnest($2::int[], $3::int[])
                AS numbering(exam_question_id, question_number)
            WHERE eq.exam_id = $1
              AND eq.exam_question_id = numbering.exam_question_id
            """,
            exam_id,
            mandatory_ids,
            list(range(1, len(mandatory_ids) + 1)),
        )

    return int(result.split()[-1]) if result else 0


async def _renumber_with_exclusions_last(db: asyncpg.Connection, exam_id: int) -> None:
    """
    Reassign question_number so included (is_excluded = FALSE) rows always
    occupy a gapless 1..N range and excluded rows sit after them.

    Finalization requires the included subset to be numbered 1..N with no
    gaps. Excluded rows are never deleted, so if they were left interleaved
    with included rows (e.g. because they held a low question_number before
    being excluded) they'd permanently break that contiguity. Called after
    any auto-generation step that can add, remove, or otherwise reshuffle
    exam_question rows.
    """
    rows = await db.fetch(
        """
        SELECT exam_question_id
        FROM exam_question
        WHERE exam_id = $1
        ORDER BY is_excluded ASC, question_number ASC, exam_question_id ASC
        """,
        exam_id,
    )
    ids = [int(row["exam_question_id"]) for row in rows]
    if not ids:
        return

    # Move every row out of the positive numbering range first so the
    # per-exam unique constraint cannot collide while gaps are closed.
    await db.execute(
        """
        UPDATE exam_question
        SET question_number = -exam_question_id
        WHERE exam_id = $1
        """,
        exam_id,
    )
    await db.execute(
        """
        UPDATE exam_question AS eq
        SET question_number = numbering.question_number
        FROM unnest($2::int[], $3::int[])
            AS numbering(exam_question_id, question_number)
        WHERE eq.exam_id = $1
          AND eq.exam_question_id = numbering.exam_question_id
        """,
        exam_id,
        ids,
        list(range(1, len(ids) + 1)),
    )


async def auto_generate_exam_questions(
    db: asyncpg.Connection,
    exam_id: int,
    *,
    seed: str | int | None = None,
    marks_by_difficulty: dict[str, Decimal] | None = None,
    clear_existing_non_mandatory: bool = False,
) -> dict[str, Any]:
    """
    Select questions from linked pools and attach them to the exam.

    Uses exam_construction_config as the source of truth for UR2.9 parameters.
    Mandatory questions already on the exam are preserved and counted toward the
    difficulty distribution.
    """
    async with db.transaction():
        # Lock the exam row so a concurrent auto-generate call for the same
        # exam (double-click, two open tabs) serializes on this transaction
        # instead of both reading the non-mandatory count below before
        # either has inserted anything.
        await db.fetchrow("SELECT exam_id FROM exam WHERE exam_id = $1 FOR UPDATE", exam_id)

        existing_non_mandatory = await db.fetchval(
            """
            SELECT COUNT(*)
            FROM exam_question
            WHERE exam_id = $1 AND is_mandatory = FALSE AND is_excluded = FALSE
            """,
            exam_id,
        )

        if existing_non_mandatory and not clear_existing_non_mandatory:
            raise ExistingNonMandatoryQuestionsError(existing_non_mandatory)

        if clear_existing_non_mandatory:
            await clear_non_mandatory_questions(db, exam_id)

        selections = await select_questions_by_criteria(
            db,
            exam_id,
            seed=seed,
            marks_by_difficulty=marks_by_difficulty,
        )

        mandatory_existing = {s.question_id for s in selections if s.is_mandatory}
        to_attach = [s for s in selections if not s.is_mandatory]

        max_number_row = await db.fetchrow(
            """
            SELECT COALESCE(MAX(question_number), 0) AS max_num
            FROM exam_question
            WHERE exam_id = $1
            """,
            exam_id,
        )
        next_number = int(max_number_row["max_num"]) + 1

        added_count = 0
        attached_ids: list[int] = []
        for offset, selection in enumerate(to_attach):
            inserted = await db.fetchrow(
                """
                INSERT INTO exam_question (
                    exam_id,
                    question_id,
                    question_number,
                    marks,
                    is_mandatory
                )
                VALUES ($1, $2, $3, $4, FALSE)
                ON CONFLICT (exam_id, question_id) DO NOTHING
                RETURNING question_id
                """,
                exam_id,
                selection.question_id,
                next_number + offset,
                selection.marks,
            )
            if inserted is not None:
                added_count += 1
                attached_ids.append(int(inserted["question_id"]))

        if attached_ids:
            await update_question_usage(db, attached_ids, exam_id)

        await _renumber_with_exclusions_last(db, exam_id)

        total_marks_row = await db.fetchrow(
            """
            SELECT COALESCE(SUM(marks), 0) AS total_marks
            FROM exam_question
            WHERE exam_id = $1
              AND is_excluded = FALSE
            """,
            exam_id,
        )
        total_marks = Decimal(str(total_marks_row["total_marks"]))
        await db.execute(
            """
            UPDATE exam
            SET total_marks = $2
            WHERE exam_id = $1
            """,
            exam_id,
            total_marks,
        )

    breakdown = _empty_difficulty_counts()
    for selection in selections:
        breakdown[selection.difficulty] += 1

    return {
        "exam_id": exam_id,
        "questions_added": added_count,
        "mandatory_questions": len(mandatory_existing),
        "difficulty_breakdown": breakdown,
        "total_questions": len(selections),
        "total_marks": float(total_marks),
        "selected_question_ids": [s.question_id for s in selections],
    }


# ---------------------------------------------------------------------------
# Reconciliation: keep the attached-question set matching a new
# questions_per_exam / difficulty_distribution target after the instructor
# edits exam parameters, instead of leaving the two out of sync until the
# next full auto-generate.
# ---------------------------------------------------------------------------


def _select_removal_candidates(
    rows: list[dict[str, Any]],
    count: int,
    rng: random.Random,
) -> list[dict[str, Any]]:
    """
    Pick up to `count` non-mandatory rows to soft-exclude when shrinking a
    difficulty level.

    Mandatory-flagged rows are never returned — they're a hard floor, not a
    last resort. If `count` exceeds the number of non-mandatory rows
    available, the caller (`_compute_reconciliation_plan`) is expected to
    have already flagged that as a `mandatory_conflict` before this is
    reached, so a truncated result here is never actually applied.
    """
    if count <= 0:
        return []
    non_mandatory = [row for row in rows if not row.get("is_mandatory")]
    rng.shuffle(non_mandatory)
    return non_mandatory[:count]


@dataclass
class ReconciliationPlan:
    added_by_difficulty: dict[str, int] = field(default_factory=_empty_difficulty_counts)
    removed_by_difficulty: dict[str, int] = field(default_factory=_empty_difficulty_counts)
    # Rows already on the exam (currently excluded) that are used to cover
    # part or all of a growth gap, keyed by difficulty.
    reinclude_candidates_by_difficulty: dict[str, list[dict[str, Any]]] = field(
        default_factory=lambda: {level: [] for level in DIFFICULTY_LEVELS}
    )
    # However much of a growth gap remains after reinclude candidates are
    # used up — this is what must come from fresh pool picks.
    fresh_needed_by_difficulty: dict[str, int] = field(default_factory=_empty_difficulty_counts)
    # Currently-included rows chosen to be soft-excluded to shrink a level.
    remove_candidates_by_difficulty: dict[str, list[dict[str, Any]]] = field(
        default_factory=lambda: {level: [] for level in DIFFICULTY_LEVELS}
    )
    # How much of fresh_needed_by_difficulty the linked pools can't cover.
    shortfall: dict[str, int] = field(default_factory=_empty_difficulty_counts)
    # How many mandatory rows a shrink would need to exclude at each level to
    # hit the target — mandatory questions are a hard floor, so this is
    # never actually applied (see MandatoryProtectionError).
    mandatory_conflict: dict[str, int] = field(default_factory=_empty_difficulty_counts)

    @property
    def has_shortfall(self) -> bool:
        return any(amount > 0 for amount in self.shortfall.values())

    @property
    def has_mandatory_conflict(self) -> bool:
        return any(amount > 0 for amount in self.mandatory_conflict.values())


def _compute_reconciliation_plan(
    target_distribution: dict[str, int],
    included_by_difficulty: dict[str, int],
    excluded_rows_by_difficulty: dict[str, list[dict[str, Any]]],
    included_rows_by_difficulty: dict[str, list[dict[str, Any]]],
    available_by_difficulty: dict[str, int],
    rng: random.Random | None = None,
) -> ReconciliationPlan:
    """
    Pure diff between the current attached set and a target distribution.

    Takes plain in-memory data (no DB access) so it can be exercised
    directly in unit tests; `preview_reconciliation`/`apply_reconciliation`
    fetch this data from the database and hand it to this function.
    """
    rng = rng or random.Random()
    plan = ReconciliationPlan()

    for level in DIFFICULTY_LEVELS:
        target = int(target_distribution.get(level, 0))
        current = int(included_by_difficulty.get(level, 0))
        diff = target - current

        if diff > 0:
            candidates = list(excluded_rows_by_difficulty.get(level, []))
            reinclude_count = min(diff, len(candidates))
            selected = candidates[:reinclude_count]
            plan.reinclude_candidates_by_difficulty[level] = selected

            remaining_needed = diff - reinclude_count
            plan.fresh_needed_by_difficulty[level] = remaining_needed
            plan.added_by_difficulty[level] = diff

            available = int(available_by_difficulty.get(level, 0))
            if remaining_needed > available:
                plan.shortfall[level] = remaining_needed - available
        elif diff < 0:
            excess = -diff
            plan.removed_by_difficulty[level] = excess
            rows = list(included_rows_by_difficulty.get(level, []))
            non_mandatory_available = sum(1 for row in rows if not row.get("is_mandatory"))
            if excess > non_mandatory_available:
                plan.mandatory_conflict[level] = excess - non_mandatory_available
            plan.remove_candidates_by_difficulty[level] = _select_removal_candidates(
                rows, excess, rng
            )

    return plan


async def _fetch_attached_questions_by_difficulty(
    db: asyncpg.Connection,
    exam_id: int,
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, list[dict[str, Any]]]]:
    """
    Every exam_question row attached to this exam (included and excluded
    both), split into two dicts keyed by difficulty.
    """
    rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            eq.question_id,
            eq.marks,
            eq.is_mandatory,
            eq.is_excluded,
            eq.question_number,
            q.difficulty,
            q.question_text
        FROM exam_question eq
        JOIN question q ON q.question_id = eq.question_id
        WHERE eq.exam_id = $1
        ORDER BY eq.question_number
        """,
        exam_id,
    )

    included: dict[str, list[dict[str, Any]]] = {level: [] for level in DIFFICULTY_LEVELS}
    excluded: dict[str, list[dict[str, Any]]] = {level: [] for level in DIFFICULTY_LEVELS}
    for row in rows:
        entry = dict(row)
        level = entry.get("difficulty")
        if level not in DIFFICULTY_LEVELS:
            continue
        if entry["is_excluded"]:
            excluded[level].append(entry)
        else:
            included[level].append(entry)
    return included, excluded


async def preview_reconciliation(
    db: asyncpg.Connection,
    exam_id: int,
    target_questions_per_exam: int,
    target_distribution: dict[str, Any],
) -> dict[str, Any]:
    """
    Read-only diff between the current attached set and a target
    questions_per_exam / difficulty_distribution — no mutation happens here.
    """
    target = normalize_distribution(target_distribution)
    included_rows, excluded_rows = await _fetch_attached_questions_by_difficulty(db, exam_id)
    included_by_difficulty = {
        level: len(included_rows[level]) for level in DIFFICULTY_LEVELS
    }

    all_attached_ids = {
        row["question_id"] for rows in included_rows.values() for row in rows
    }
    all_attached_ids |= {
        row["question_id"] for rows in excluded_rows.values() for row in rows
    }

    available_grouped = await _fetch_available_questions_from_pools(
        db, exam_id, exclude_question_ids=all_attached_ids,
    )
    available_by_difficulty = {
        level: len(available_grouped.get(level, [])) for level in DIFFICULTY_LEVELS
    }

    plan = _compute_reconciliation_plan(
        target,
        included_by_difficulty,
        excluded_rows,
        included_rows,
        available_by_difficulty,
    )

    reincludable_excluded = [
        row
        for level in DIFFICULTY_LEVELS
        for row in plan.reinclude_candidates_by_difficulty[level]
    ]

    return {
        "exam_id": exam_id,
        "current_questions_per_exam": sum(included_by_difficulty.values()),
        "target_questions_per_exam": int(target_questions_per_exam),
        "added_by_difficulty": plan.added_by_difficulty,
        "removed_by_difficulty": plan.removed_by_difficulty,
        "reincludable_excluded": reincludable_excluded,
        "shortfall": plan.shortfall,
        "has_shortfall": plan.has_shortfall,
        "mandatory_conflict": plan.mandatory_conflict,
        "has_mandatory_conflict": plan.has_mandatory_conflict,
        # Fresh (not-yet-attached) pool capacity per difficulty, independent
        # of any reinclude selection — the frontend uses this to bound how
        # the instructor can split newly-drawn questions across difficulties
        # in the "confirm new questions" step.
        "available_by_difficulty": available_by_difficulty,
    }


async def apply_reconciliation(
    db: asyncpg.Connection,
    exam_id: int,
    target_questions_per_exam: int,
    target_distribution: dict[str, Any],
    reinclude_question_ids: list[int] | None,
    current_user: dict[str, Any],
    seed: str | int | None = None,
    other_config_fields: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Reconcile attached questions to a new target, then persist the new
    exam_construction_config, all inside one transaction.

    The plan is always recomputed fresh from the database here (never
    trusts a client-supplied diff from a prior preview call) — mirrors how
    select_questions_by_criteria re-validates rather than trusting inputs,
    protecting against a stale preview if state changed in between.

    `other_config_fields` carries the non-reconciliation construction-config
    fields (number_of_versions, shuffle_*, randomization_seed) so a single
    "Save Preset" click can persist those alongside the reconciled
    questions_per_exam/difficulty_distribution; any left unset default to
    this codebase's usual blank-config defaults (see patch_exam_construction_config).
    """
    target = normalize_distribution(target_distribution)
    reinclude_ids = set(reinclude_question_ids or [])
    rng = random.Random(seed)

    # Deferred import: app.routers.exam_questions imports this module at
    # module load time, so importing it back here at module scope would be
    # circular. By the time apply_reconciliation actually runs, that router
    # module is already fully initialized.
    from app.routers.exam_questions import save_exam_construction_config
    from app.schemas.exam_questions import ExamConstructionConfigUpdate

    async with db.transaction():
        included_rows, excluded_rows = await _fetch_attached_questions_by_difficulty(db, exam_id)
        included_by_difficulty = {
            level: len(included_rows[level]) for level in DIFFICULTY_LEVELS
        }

        all_attached_ids = {
            row["question_id"] for rows in included_rows.values() for row in rows
        }
        all_attached_ids |= {
            row["question_id"] for rows in excluded_rows.values() for row in rows
        }

        available_grouped = await _fetch_available_questions_from_pools(
            db, exam_id, exclude_question_ids=all_attached_ids,
        )
        available_by_difficulty = {
            level: len(available_grouped.get(level, [])) for level in DIFFICULTY_LEVELS
        }

        # Only actually reinclude what the caller explicitly asked for (the
        # instructor may have unchecked some candidates in the confirmation
        # modal) — everything else about the plan is still recomputed fresh.
        requested_excluded_rows = {
            level: [
                row for row in excluded_rows.get(level, [])
                if row["question_id"] in reinclude_ids
            ]
            for level in DIFFICULTY_LEVELS
        }

        plan = _compute_reconciliation_plan(
            target,
            included_by_difficulty,
            requested_excluded_rows,
            included_rows,
            available_by_difficulty,
            rng=rng,
        )

        if plan.has_mandatory_conflict:
            # Raised before any mutation below — nothing is applied on failure.
            raise MandatoryProtectionError(dict(plan.mandatory_conflict))

        if plan.has_shortfall:
            # Raised before any mutation below — nothing is applied on failure.
            raise InsufficientQuestionsError(
                dict(plan.fresh_needed_by_difficulty), available_by_difficulty
            )

        removed_mandatory_question_ids: list[int] = []

        reincluded_ids = [
            row["exam_question_id"]
            for level in DIFFICULTY_LEVELS
            for row in plan.reinclude_candidates_by_difficulty[level]
        ]
        if reincluded_ids:
            await db.execute(
                """
                UPDATE exam_question
                SET is_excluded = FALSE
                WHERE exam_id = $1 AND exam_question_id = ANY($2::int[])
                """,
                exam_id,
                reincluded_ids,
            )

        exclude_ids: list[int] = []
        for level in DIFFICULTY_LEVELS:
            for row in plan.remove_candidates_by_difficulty[level]:
                exclude_ids.append(row["exam_question_id"])
                if row.get("is_mandatory"):
                    removed_mandatory_question_ids.append(row["question_id"])
        if exclude_ids:
            await db.execute(
                """
                UPDATE exam_question
                SET is_excluded = TRUE
                WHERE exam_id = $1 AND exam_question_id = ANY($2::int[])
                """,
                exam_id,
                exclude_ids,
            )

        max_number_row = await db.fetchrow(
            "SELECT COALESCE(MAX(question_number), 0) AS max_num FROM exam_question WHERE exam_id = $1",
            exam_id,
        )
        next_number = int(max_number_row["max_num"]) + 1

        to_insert: list[tuple[str, dict[str, Any]]] = []
        for level in DIFFICULTY_LEVELS:
            needed = plan.fresh_needed_by_difficulty[level]
            if needed <= 0:
                continue
            pool = available_grouped.get(level, [])
            sampled = rng.sample(pool, needed)
            to_insert.extend((level, row) for row in sampled)

        inserted_ids: list[int] = []
        if to_insert:
            # Single batched INSERT via unnest instead of one round trip per
            # row — offsets are assigned up front (not just on a successful
            # insert) so two rows in the same batch can never share a
            # question_number, even in the (normally unreachable, since
            # candidates are already filtered against everything attached)
            # case where an ON CONFLICT DO NOTHING skip occurs.
            question_ids = [row["question_id"] for _, row in to_insert]
            question_numbers = [next_number + offset for offset in range(len(to_insert))]
            marks_list = [
                resolve_default_marks(
                    row.get("points"), level, blank_count=row.get("blank_count")
                )
                for level, row in to_insert
            ]
            inserted_rows = await db.fetch(
                """
                INSERT INTO exam_question (
                    exam_id, question_id, question_number, marks, is_mandatory
                )
                SELECT $1, x.question_id, x.question_number, x.marks, FALSE
                FROM unnest($2::int[], $3::int[], $4::numeric[])
                    AS x(question_id, question_number, marks)
                ON CONFLICT (exam_id, question_id) DO NOTHING
                RETURNING question_id
                """,
                exam_id,
                question_ids,
                question_numbers,
                marks_list,
            )
            inserted_ids = [int(row["question_id"]) for row in inserted_rows]

        if inserted_ids:
            await update_question_usage(db, inserted_ids, exam_id)

        await _renumber_with_exclusions_last(db, exam_id)

        total_marks_row = await db.fetchrow(
            """
            SELECT COALESCE(SUM(marks), 0) AS total_marks
            FROM exam_question
            WHERE exam_id = $1
              AND is_excluded = FALSE
            """,
            exam_id,
        )
        total_marks = Decimal(str(total_marks_row["total_marks"]))
        await db.execute(
            """
            UPDATE exam
            SET total_marks = $2
            WHERE exam_id = $1
            """,
            exam_id,
            total_marks,
        )

        config_fields = dict(other_config_fields or {})
        config_fields.setdefault("number_of_versions", 1)
        config_fields.setdefault("shuffle_questions", True)
        config_fields.setdefault("shuffle_answers", True)
        config_fields.setdefault("shuffle_strategy", None)
        config_fields.setdefault("randomization_seed", None)
        config_fields["questions_per_exam"] = int(target_questions_per_exam)
        config_fields["difficulty_distribution"] = target

        config_payload = ExamConstructionConfigUpdate(**config_fields)
        new_config = await save_exam_construction_config(
            exam_id, config_payload, current_user, db
        )

    return {
        "exam_id": exam_id,
        "new_config": new_config,
        "removed_mandatory_question_ids": removed_mandatory_question_ids,
        "added_by_difficulty": plan.added_by_difficulty,
        "removed_by_difficulty": plan.removed_by_difficulty,
        "total_marks": float(total_marks),
        "reincluded_question_ids": [
            row["question_id"]
            for level in DIFFICULTY_LEVELS
            for row in plan.reinclude_candidates_by_difficulty[level]
        ],
        "inserted_question_ids": inserted_ids,
    }

"""
Reusable QuestionLabel service.

Phase 1 foundation for the topic/tag -> label migration: labels are scoped
per course (or 'global') and questions <-> labels is a many-to-many
relationship via question_label_assignment. Every add/remove is recorded in
question_label_history, carrying forward the audit behaviour that used to
live in question_tag_history.

These helpers are written defensively around missing rows (e.g. a caller
passing a label_id that no longer exists) so that dual-write call sites can
treat a failed lookup as "nothing to do" rather than raising -- the old
topic/tag columns remain the source of truth for existing readers until the
frontend cuts over to labels.
"""

from __future__ import annotations


async def get_label_by_id(db, label_id: int):
    return await db.fetchrow(
        """
        SELECT label_id, name, description, color, scope_type, course_id, usage_count, created_at
        FROM question_label
        WHERE label_id = $1
        """,
        label_id,
    )


async def get_label_by_name(db, *, course_id: int | None, name: str):
    normalized = name.strip()
    if not normalized:
        return None

    if course_id is not None:
        return await db.fetchrow(
            """
            SELECT label_id, name, description, color, scope_type, course_id, usage_count, created_at
            FROM question_label
            WHERE scope_type = 'course'
              AND course_id = $1
              AND LOWER(name) = LOWER($2)
            """,
            course_id,
            normalized,
        )

    return await db.fetchrow(
        """
        SELECT label_id, name, description, color, scope_type, course_id, usage_count, created_at
        FROM question_label
        WHERE scope_type = 'global'
          AND LOWER(name) = LOWER($1)
        """,
        normalized,
    )


async def get_or_create_label(
    db,
    *,
    course_id: int | None,
    name: str,
    description: str | None = None,
    color: str | None = None,
    created_by_user_id: int | None = None,
):
    """Find a reusable label by (course, name), creating it if missing.

    Returns None if the name is blank, or if creation raced with a concurrent
    insert and the follow-up lookup still finds nothing -- callers should
    treat that as "label assignment skipped", not a fatal error.
    """
    normalized = name.strip()
    if not normalized:
        return None

    existing = await get_label_by_name(db, course_id=course_id, name=normalized)
    if existing is not None:
        return existing

    scope_type = "course" if course_id is not None else "global"

    inserted = await db.fetchrow(
        """
        INSERT INTO question_label (name, description, color, scope_type, course_id, created_by_user_id)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT DO NOTHING
        RETURNING label_id, name, description, color, scope_type, course_id, usage_count, created_at
        """,
        normalized,
        description,
        color,
        scope_type,
        course_id,
        created_by_user_id,
    )

    if inserted is not None:
        return inserted

    # Another request created the same (course, name) label between our
    # lookup and insert; ON CONFLICT DO NOTHING means we get no row back, so
    # look it up again rather than treating this as a failure.
    return await get_label_by_name(db, course_id=course_id, name=normalized)


def label_in_scope(label: dict, course_id: int | None) -> bool:
    """True if `label` may be attached to a question belonging to `course_id`.

    Global-scope labels are always in scope. Course-scoped labels are only
    in scope for their own course -- this is the single definition of that
    rule, shared by every call site that assigns/replaces labels on a
    question (create, update, and the dedicated assign endpoint) so the
    check can't drift between them.
    """
    return not (label["scope_type"] == "course" and label["course_id"] != course_id)


async def create_label(
    db,
    *,
    course_id: int,
    name: str,
    description: str | None = None,
    color: str | None = None,
    created_by_user_id: int | None = None,
):
    """Create a course-scoped label. Returns None if the name is already taken.

    Unlike get_or_create_label (used by dual-write/CSV-import paths, where
    silently reusing an existing label is the correct behaviour), direct
    label-management creation must surface a duplicate name to the caller so
    the client can decide (its own conflict response), not merge silently.
    """
    return await db.fetchrow(
        """
        INSERT INTO question_label (name, description, color, scope_type, course_id, created_by_user_id)
        VALUES ($1, $2, $3, 'course', $4, $5)
        ON CONFLICT DO NOTHING
        RETURNING label_id, name, description, color, scope_type, course_id, usage_count, created_at
        """,
        name.strip(),
        description,
        color,
        course_id,
        created_by_user_id,
    )


async def update_label(
    db,
    *,
    label_id: int,
    name: str | None = None,
    update_description: bool = False,
    description: str | None = None,
    update_color: bool = False,
    color: str | None = None,
) -> tuple[dict | None, bool]:
    """Update a label's name/description/color.

    `update_description`/`update_color` distinguish "field omitted" from
    "field explicitly set to null" -- callers must pass True whenever the
    field was present in the request, even if its value is None, otherwise
    an explicit null can never clear a previously-set description/color.

    Returns (row, name_conflict). row is None if the label doesn't exist or
    (when renaming) the new name collides with another label in the same
    scope; name_conflict distinguishes the latter case for the caller's
    error response.
    """
    if name is not None:
        existing = await get_label_by_id(db, label_id)
        if existing is None:
            return None, False

        conflict = await get_label_by_name(db, course_id=existing["course_id"], name=name)
        if conflict is not None and conflict["label_id"] != label_id:
            return None, True

    row = await db.fetchrow(
        """
        UPDATE question_label
        SET
            name = COALESCE($2, name),
            description = CASE WHEN $3::boolean THEN $4 ELSE description END,
            color = CASE WHEN $5::boolean THEN $6 ELSE color END
        WHERE label_id = $1
        RETURNING label_id, name, description, color, scope_type, course_id, usage_count, created_at
        """,
        label_id,
        name,
        update_description,
        description,
        update_color,
        color,
    )
    return row, False


async def delete_label(db, label_id: int) -> bool:
    deleted = await db.fetchrow(
        "DELETE FROM question_label WHERE label_id = $1 RETURNING label_id",
        label_id,
    )
    return deleted is not None


async def _recalculate_usage_count(db, label_id: int) -> None:
    await db.execute(
        """
        UPDATE question_label
        SET usage_count = (
            SELECT COUNT(*) FROM question_label_assignment WHERE label_id = $1
        )
        WHERE label_id = $1
        """,
        label_id,
    )


async def assign_label(
    db,
    *,
    question_id: int,
    label_id: int,
    changed_by_user_id: int | None = None,
) -> bool:
    """Assign a label to a question. Returns True if newly assigned."""
    inserted = await db.fetchrow(
        """
        INSERT INTO question_label_assignment (question_id, label_id)
        VALUES ($1, $2)
        ON CONFLICT (question_id, label_id) DO NOTHING
        RETURNING question_label_assignment_id
        """,
        question_id,
        label_id,
    )

    if inserted is None:
        return False

    await _recalculate_usage_count(db, label_id)

    label = await get_label_by_id(db, label_id)
    label_name = label["name"] if label else ""

    await db.execute(
        """
        INSERT INTO question_label_history (
            question_id, label_id, label_name_snapshot, action, changed_by_user_id
        )
        VALUES ($1, $2, $3, 'added', $4)
        """,
        question_id,
        label_id,
        label_name,
        changed_by_user_id,
    )

    return True


async def remove_label(
    db,
    *,
    question_id: int,
    label_id: int,
    changed_by_user_id: int | None = None,
) -> bool:
    """Remove a label from a question. Returns True if it had been assigned."""
    label = await get_label_by_id(db, label_id)

    deleted = await db.fetchrow(
        """
        DELETE FROM question_label_assignment
        WHERE question_id = $1 AND label_id = $2
        RETURNING question_label_assignment_id
        """,
        question_id,
        label_id,
    )

    if deleted is None:
        return False

    await _recalculate_usage_count(db, label_id)

    await db.execute(
        """
        INSERT INTO question_label_history (
            question_id, label_id, label_name_snapshot, action, changed_by_user_id
        )
        VALUES ($1, $2, $3, 'removed', $4)
        """,
        question_id,
        label_id,
        label["name"] if label else "",
        changed_by_user_id,
    )

    return True


async def list_course_labels(db, course_id: int) -> list[dict]:
    rows = await db.fetch(
        """
        SELECT label_id, name, description, color, scope_type, course_id, usage_count, created_at
        FROM question_label
        WHERE course_id = $1
        ORDER BY name
        """,
        course_id,
    )
    return [dict(row) for row in rows]


def build_label_filter_clause(
    args: list,
    label_ids: list[int],
    match: str,
    *,
    question_alias: str = "q",
) -> str:
    """Return a SQL boolean fragment filtering `question_alias` by label_ids.

    Appends the parameter(s) it needs to `args` and returns a fragment using
    the resulting `$n` placeholders, so callers can embed it directly into a
    larger WHERE clause. Returns the literal "TRUE" (no-op) when label_ids is
    empty. Shared by question-bank listing and exam available-question
    listing so both filter identically instead of duplicating the join.

    match="any" -- question carries at least one of label_ids.
    match="all" -- question carries every one of label_ids.
    """
    if not label_ids:
        return "TRUE"

    # Dedup before use: match="all" compares a COUNT(DISTINCT ...) of matched
    # assignments against this count, so a caller-supplied duplicate (e.g. a
    # repeated query-string value) would otherwise make the count unreachable.
    deduped_label_ids = list(dict.fromkeys(label_ids))

    args.append(deduped_label_ids)
    label_ids_param = f"${len(args)}"

    if match == "all":
        args.append(len(deduped_label_ids))
        count_param = f"${len(args)}"
        return f"""(
            SELECT COUNT(DISTINCT qla.label_id)
            FROM question_label_assignment qla
            WHERE qla.question_id = {question_alias}.question_id
              AND qla.label_id = ANY({label_ids_param}::int[])
        ) = {count_param}"""

    return f"""EXISTS (
        SELECT 1 FROM question_label_assignment qla
        WHERE qla.question_id = {question_alias}.question_id
          AND qla.label_id = ANY({label_ids_param}::int[])
    )"""


async def list_question_labels(db, question_id: int) -> list[dict]:
    rows = await db.fetch(
        """
        SELECT ql.label_id, ql.name, ql.description, ql.color, ql.usage_count
        FROM question_label ql
        JOIN question_label_assignment qla ON qla.label_id = ql.label_id
        WHERE qla.question_id = $1
        ORDER BY ql.name
        """,
        question_id,
    )
    return [dict(row) for row in rows]


async def list_labels_for_questions(db, question_ids: list[int]) -> dict[int, list[dict]]:
    """Batch-fetch assigned labels for many questions in one query.

    Used by exam-question listing endpoints, which return many questions at
    once and would otherwise pay an N+1 query per row.
    """
    if not question_ids:
        return {}

    rows = await db.fetch(
        """
        SELECT qla.question_id, ql.label_id, ql.name, ql.description, ql.color, ql.usage_count
        FROM question_label_assignment qla
        JOIN question_label ql ON ql.label_id = qla.label_id
        WHERE qla.question_id = ANY($1::int[])
        ORDER BY ql.name
        """,
        question_ids,
    )

    by_question: dict[int, list[dict]] = {question_id: [] for question_id in question_ids}
    for row in rows:
        by_question[row["question_id"]].append(dict(row))

    return by_question


async def get_label_history(db, question_id: int) -> list[dict]:
    rows = await db.fetch(
        """
        SELECT label_id, label_name_snapshot, action, changed_by_user_id, changed_at
        FROM question_label_history
        WHERE question_id = $1
        ORDER BY changed_at DESC, question_label_history_id DESC
        """,
        question_id,
    )
    return [dict(row) for row in rows]

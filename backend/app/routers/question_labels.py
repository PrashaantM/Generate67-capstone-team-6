"""
Reusable QuestionLabel management and assignment routes.

Label management (GET/POST /courses/{course_id}/labels, PATCH/DELETE
/labels/{label_id}) is scoped to a course the instructor owns. Question
label assignment (GET/POST/DELETE /questions/{question_id}/labels...)
resolves ownership from the question's bank/course chain directly, since
these routes intentionally don't take a bank_id in the path (unlike the
older per-bank tag endpoints they replace).
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.question_banks import verify_course_owner
from app.routers.questions import _recalculate_bank_stats
from app.schemas.question_labels import (
    LabelSummary,
    QuestionLabelBadge,
    QuestionLabelCreate,
    QuestionLabelHistoryEntry,
    QuestionLabelUpdate,
)
from app.services import question_labels


router = APIRouter(tags=["question-labels"])


class QuestionLabelAssignmentCreate(BaseModel):
    label_id: int = Field(..., gt=0)


async def _get_owned_label(db, label_id: int, instructor_id: int) -> dict:
    """Validate that the label exists and its course belongs to instructor_id.

    Global-scope labels (course_id IS NULL) have no clear owner under the
    current course-scoped ownership model, so they are not manageable
    through these instructor-facing endpoints.
    """
    row = await db.fetchrow(
        """
        SELECT ql.label_id, ql.name, ql.description, ql.color, ql.scope_type,
               ql.course_id, ql.usage_count, ql.created_at
        FROM question_label ql
        JOIN course c ON c.course_id = ql.course_id
        WHERE ql.label_id = $1
          AND ql.scope_type = 'course'
          AND c.created_by_user_id = $2
        """,
        label_id,
        instructor_id,
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not found",
        )

    return dict(row)


async def _get_owned_question_context(db, question_id: int, instructor_id: int) -> dict:
    """Resolve a question's owning bank/course without a bank_id in the path."""
    row = await db.fetchrow(
        """
        SELECT DISTINCT ON (q.question_id)
            q.question_id,
            q.status,
            qb.bank_id,
            qb.status AS bank_status,
            c.course_id,
            c.status AS course_status
        FROM question q
        JOIN question_bank_question qbq ON qbq.question_id = q.question_id
        JOIN question_bank qb ON qb.bank_id = qbq.bank_id
        JOIN course c ON c.course_id = qb.course_id
        WHERE q.question_id = $1
          AND qb.created_by_user_id = $2
          AND c.created_by_user_id = $2
        """,
        question_id,
        instructor_id,
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        )

    return dict(row)


def _require_mutable_question(question: dict) -> None:
    if question["course_status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Questions cannot be modified under an archived course",
        )
    if question["bank_status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived question banks are read-only",
        )


@router.get(
    "/courses/{course_id}/labels",
    response_model=list[LabelSummary],
)
async def list_course_labels(
    course_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List all reusable labels defined for a course, for label management UIs."""
    instructor_id = int(current_user["sub"])
    await verify_course_owner(db, course_id, instructor_id)

    return await question_labels.list_course_labels(db, course_id)


@router.post(
    "/courses/{course_id}/labels",
    response_model=LabelSummary,
    status_code=status.HTTP_201_CREATED,
)
async def create_course_label(
    course_id: int,
    payload: QuestionLabelCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Create a new reusable label. Fails if the name is already taken in this course."""
    instructor_id = int(current_user["sub"])
    await verify_course_owner(db, course_id, instructor_id, require_active=True)

    label = await question_labels.create_label(
        db,
        course_id=course_id,
        name=payload.name,
        description=payload.description,
        color=payload.color,
        created_by_user_id=instructor_id,
    )

    if label is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A label with this name already exists in this course",
        )

    return dict(label)


@router.patch(
    "/labels/{label_id}",
    response_model=LabelSummary,
)
async def update_label(
    label_id: int,
    payload: QuestionLabelUpdate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Rename, recolor, or redescribe a label owned by the current instructor."""
    instructor_id = int(current_user["sub"])
    await _get_owned_label(db, label_id, instructor_id)

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields to update",
        )

    row, name_conflict = await question_labels.update_label(
        db,
        label_id=label_id,
        name=updates.get("name"),
        description=updates.get("description"),
        color=updates.get("color"),
    )

    if name_conflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A label with this name already exists in this course",
        )

    return dict(row)


@router.delete(
    "/labels/{label_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_label(
    label_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Delete a label. Question label history keeps a name snapshot, so past
    audit entries remain readable after the label itself is gone."""
    instructor_id = int(current_user["sub"])
    await _get_owned_label(db, label_id, instructor_id)

    await question_labels.delete_label(db, label_id)
    return None


@router.get(
    "/questions/{question_id}/labels",
    response_model=list[QuestionLabelBadge],
)
async def list_question_labels(
    question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List labels assigned to a question."""
    instructor_id = int(current_user["sub"])
    await _get_owned_question_context(db, question_id, instructor_id)

    return await question_labels.list_question_labels(db, question_id)


@router.post(
    "/questions/{question_id}/labels",
    response_model=list[QuestionLabelBadge],
    status_code=status.HTTP_201_CREATED,
)
async def assign_question_label(
    question_id: int,
    payload: QuestionLabelAssignmentCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Assign an existing label to a question, recording the change in history."""
    instructor_id = int(current_user["sub"])
    question = await _get_owned_question_context(db, question_id, instructor_id)
    _require_mutable_question(question)

    label = await question_labels.get_label_by_id(db, payload.label_id)
    if label is None or (
        label["scope_type"] == "course" and label["course_id"] != question["course_id"]
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not found",
        )

    await question_labels.assign_label(
        db,
        question_id=question_id,
        label_id=payload.label_id,
        changed_by_user_id=instructor_id,
    )
    await _recalculate_bank_stats(db, question["bank_id"])

    return await question_labels.list_question_labels(db, question_id)


@router.delete(
    "/questions/{question_id}/labels/{label_id}",
    response_model=list[QuestionLabelBadge],
)
async def remove_question_label(
    question_id: int,
    label_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Remove a label from a question, recording the change in history."""
    instructor_id = int(current_user["sub"])
    question = await _get_owned_question_context(db, question_id, instructor_id)
    _require_mutable_question(question)

    removed = await question_labels.remove_label(
        db,
        question_id=question_id,
        label_id=label_id,
        changed_by_user_id=instructor_id,
    )

    if not removed:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not assigned to this question",
        )

    await _recalculate_bank_stats(db, question["bank_id"])

    return await question_labels.list_question_labels(db, question_id)


@router.get(
    "/questions/{question_id}/labels/history",
    response_model=list[QuestionLabelHistoryEntry],
)
async def get_question_label_history(
    question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Return the full add/remove history for a question's labels, newest first."""
    instructor_id = int(current_user["sub"])
    await _get_owned_question_context(db, question_id, instructor_id)

    return await question_labels.get_label_history(db, question_id)

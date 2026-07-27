"""
Reusable QuestionLabel management and assignment routes.

Label management (GET/POST /courses/{course_id}/labels, PATCH/DELETE
/labels/{label_id}) is scoped to a course the instructor owns. Question
label assignment (GET/POST/DELETE /banks/{bank_id}/questions/{question_id}/labels...)
takes an explicit bank_id, like the rest of questions.py's routes, and
resolves ownership/course-context through that specific bank via
_get_owned_question -- a question can be linked to more than one bank (in
different courses), so the bank_id the request came through is what
determines which course's access rules and label scope apply, not an
arbitrarily chosen bank the question happens to also be linked to.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth_utils import require_instructor
from app.database import get_db
from app.routers.question_banks import verify_course_owner
from app.routers.questions import _get_owned_question, _recalculate_bank_stats
from app.schemas.question_labels import (
    LabelSummary,
    QuestionLabelBadge,
    QuestionLabelCreate,
    QuestionLabelHistoryEntry,
    QuestionLabelUpdate,
)
from app.services import question_labels
from app.services.audit_log import write_audit_log


router = APIRouter(tags=["question-labels"])


class QuestionLabelAssignmentCreate(BaseModel):
    label_id: int = Field(..., gt=0)


async def _get_owned_label(db, label_id: int, instructor_id: int) -> dict:
    """Validate that the label exists, instructor_id can access its course,
    and its course isn't archived -- this helper backs the two mutation
    endpoints (PATCH/DELETE) only, never a read, so it's safe to reject
    archived courses unconditionally here rather than per-caller.

    Global-scope labels (course_id IS NULL) have no single owning course
    under the current shared-course access model, so they are not
    manageable through these instructor-facing endpoints.
    """
    row = await db.fetchrow(
        """
        SELECT ql.label_id, ql.name, ql.description, ql.color, ql.scope_type,
               ql.course_id, ql.usage_count, ql.created_at, c.status AS course_status
        FROM question_label ql
        JOIN course c ON c.course_id = ql.course_id
        WHERE ql.label_id = $1
          AND ql.scope_type = 'course'
          AND user_can_access_course(c.course_id, $2)
        """,
        label_id,
        instructor_id,
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not found",
        )

    result = dict(row)

    if result["course_status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Labels cannot be modified under an archived course",
        )

    return result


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
    if question["status"] == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived questions cannot be modified",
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

    await write_audit_log(
        db,
        action="question_label.create",
        success=True,
        actor_user_id=instructor_id,
        target_type="question_label",
        target_id=label["label_id"],
        target_label=label["name"],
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
        update_description="description" in updates,
        description=updates.get("description"),
        update_color="color" in updates,
        color=updates.get("color"),
    )

    if name_conflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A label with this name already exists in this course",
        )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not found",
        )

    await write_audit_log(
        db,
        action="question_label.update",
        success=True,
        actor_user_id=instructor_id,
        target_type="question_label",
        target_id=label_id,
        target_label=row["name"],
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
    label = await _get_owned_label(db, label_id, instructor_id)

    async with db.transaction():
        await question_labels.delete_label(
            db, label_id, changed_by_user_id=instructor_id
        )

    await write_audit_log(
        db,
        action="question_label.delete",
        success=True,
        actor_user_id=instructor_id,
        target_type="question_label",
        target_id=label_id,
        target_label=label["name"],
    )

    return None


@router.get(
    "/banks/{bank_id}/questions/{question_id}/labels",
    response_model=list[QuestionLabelBadge],
)
async def list_question_labels(
    bank_id: int,
    question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """List labels assigned to a question, in the context of bank_id."""
    instructor_id = int(current_user["sub"])
    question = await _get_owned_question(
        db, bank_id, question_id, instructor_id, require_edit=False
    )

    return await question_labels.list_question_labels(
        db, question_id, course_id=question["course_id"]
    )


@router.post(
    "/banks/{bank_id}/questions/{question_id}/labels",
    response_model=list[QuestionLabelBadge],
    status_code=status.HTTP_201_CREATED,
)
async def assign_question_label(
    bank_id: int,
    question_id: int,
    payload: QuestionLabelAssignmentCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Assign an existing label to a question, recording the change in history."""
    instructor_id = int(current_user["sub"])
    question = await _get_owned_question(db, bank_id, question_id, instructor_id)
    _require_mutable_question(question)

    label = await question_labels.get_label_by_id(db, payload.label_id)
    if label is None or not question_labels.label_in_scope(label, question["course_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not found",
        )

    assigned = await question_labels.assign_label(
        db,
        question_id=question_id,
        label_id=payload.label_id,
        changed_by_user_id=instructor_id,
    )
    await _recalculate_bank_stats(db, bank_id)

    # Only log a real state change -- assign_label returns False when the
    # label was already assigned (a no-op), and logging an "assign" action
    # for that would misrepresent the request as a mutation that happened.
    if assigned:
        await write_audit_log(
            db,
            action="question_label.assign",
            success=True,
            actor_user_id=instructor_id,
            target_type="question",
            target_id=question_id,
            target_label=label["name"],
        )

    return await question_labels.list_question_labels(
        db, question_id, course_id=question["course_id"]
    )


@router.delete(
    "/banks/{bank_id}/questions/{question_id}/labels/{label_id}",
    response_model=list[QuestionLabelBadge],
)
async def remove_question_label(
    bank_id: int,
    question_id: int,
    label_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Remove a label from a question, recording the change in history."""
    instructor_id = int(current_user["sub"])
    question = await _get_owned_question(db, bank_id, question_id, instructor_id)
    _require_mutable_question(question)

    label = await question_labels.get_label_by_id(db, label_id)

    # A question shared with another course's bank may carry that course's
    # label too, via an assignment row that doesn't itself record course
    # context. Without this check, a collaborator on the current course
    # could delete another course's assignment on the shared question --
    # 404 here (not a scope-specific message) so a foreign label_id looks
    # the same as one that was simply never assigned.
    if label is None or not question_labels.label_in_scope(label, question["course_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Label not assigned to this question",
        )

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

    await _recalculate_bank_stats(db, bank_id)

    await write_audit_log(
        db,
        action="question_label.remove",
        success=True,
        actor_user_id=instructor_id,
        target_type="question",
        target_id=question_id,
        target_label=label["name"],
    )

    return await question_labels.list_question_labels(
        db, question_id, course_id=question["course_id"]
    )


@router.get(
    "/banks/{bank_id}/questions/{question_id}/labels/history",
    response_model=list[QuestionLabelHistoryEntry],
)
async def get_question_label_history(
    bank_id: int,
    question_id: int,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """Return the full add/remove history for a question's labels, newest first."""
    instructor_id = int(current_user["sub"])
    question = await _get_owned_question(
        db, bank_id, question_id, instructor_id, require_edit=False
    )

    return await question_labels.get_label_history(
        db, question_id, course_id=question["course_id"]
    )

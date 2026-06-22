"""
Question bank question routes.

This creates a reusable question, creates its answer options, and links the
question to an instructor-owned question bank.

Future compatibility:
- answer_option.default_label stores the original/default label: A, B, C, etc.
- variant_answer_option.option_label should store the shuffled label for a
  generated variant.
- variant answer keys/results should map through answer_option_id, not through
  label text.
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_instructor
from app.database import get_db
from app.schemas.questions import QuestionCreate, QuestionResponse


router = APIRouter(prefix="/banks", tags=["questions"])


def _default_label(index: int) -> str:
    """
    Convert a zero-based option index into the default source label.

    Example:
    0 -> A
    1 -> B
    2 -> C

    The schema caps options at 26, so A-Z is enough for Feature 8.
    """
    return chr(ord("A") + index)


@router.post(
    "/{bank_id}/questions",
    response_model=QuestionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_question(
    bank_id: int,
    payload: QuestionCreate,
    current_user: dict = Depends(require_instructor),
    db=Depends(get_db),
):
    """
    Create an MCQ question inside an instructor-owned question bank.

    Required behaviour:
    - Instructor must be authenticated.
    - Question bank must exist, be active, and belong to the instructor.
    - Question must have text.
    - Question must have at least two answer options.
    - Question must have at least one correct answer option.
    - Question is linked to the bank through question_bank_question.

    This endpoint intentionally does not implement:
    - question bank creation
    - question import
    - exam construction
    - variant generation
    - answer key export
    """
    instructor_id = int(current_user["sub"])

    bank = await db.fetchrow(
        """
        SELECT bank_id
        FROM question_bank
        WHERE bank_id = $1
          AND created_by_user_id = $2
          AND status = 'active'
        """,
        bank_id,
        instructor_id,
    )

    if not bank:
        # Return 404 instead of 403 so instructors cannot discover other users' banks.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question bank not found",
        )

    correct_indices = set(payload.correct_option_indices)

    async with db.transaction():
        question_row = await db.fetchrow(
            """
            INSERT INTO question (
                question_text,
                difficulty,
                topic,
                learning_outcome,
                status
            )
            VALUES ($1, $2, $3, $4, $5)
            RETURNING
                question_id,
                question_text,
                difficulty,
                topic,
                learning_outcome,
                status
            """,
            payload.question_text,
            payload.difficulty,
            payload.topic,
            payload.learning_outcome,
            payload.status,
        )

        question_id = question_row["question_id"]

        await db.execute(
            """
            INSERT INTO question_bank_question (
                bank_id,
                question_id
            )
            VALUES ($1, $2)
            """,
            bank_id,
            question_id,
        )

        answer_option_rows = []

        for index, answer_option in enumerate(payload.answer_options):
            answer_option_row = await db.fetchrow(
                """
                INSERT INTO answer_option (
                    question_id,
                    option_text,
                    default_label,
                    is_correct
                )
                VALUES ($1, $2, $3, $4)
                RETURNING
                    answer_option_id,
                    option_text,
                    default_label,
                    is_correct
                """,
                question_id,
                answer_option.option_text,
                _default_label(index),
                index in correct_indices,
            )

            answer_option_rows.append(dict(answer_option_row))

    return {
        **dict(question_row),
        "bank_id": bank_id,
        "answer_options": answer_option_rows,
    }
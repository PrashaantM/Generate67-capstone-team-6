from typing import Literal

from pydantic import BaseModel


class AvailableQuestionResponse(BaseModel):
    """
    Compact question metadata needed by the exam-builder selection UI.

    Full answer options are not returned here because Issue #222 only lists
    eligible questions. The frontend only needs an option count at this stage.
    """
    question_id: int
    bank_id: int
    bank_name: str
    question_text: str
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: str | None = None
    learning_outcome: str | None = None
    status: Literal["active"]
    option_count: int

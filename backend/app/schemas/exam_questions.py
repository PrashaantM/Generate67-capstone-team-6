from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.question_labels import QuestionLabelBadge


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
    question_type: str = "mc"
    #: Displayed lettered choices only, so a manually graded question reports 0
    #: rather than the number of accepted answers stored against it.
    option_count: int
    usage_count: int = 0
    points: float | None = None
    labels: list[QuestionLabelBadge] = []


class ExamQuestionCreate(BaseModel):
    question_id: int = Field(..., gt=0)
    question_number: int = Field(..., gt=0)
    # Optional: when omitted, the router falls back to the question's own
    # points (if set) and then the difficulty-based default -- see
    # resolve_default_marks in app.services.exam_auto_generation.
    marks: float | None = Field(default=None, gt=0)
    is_mandatory: bool = False
    is_excluded: bool = False
    grading_mode: Literal[
        "all_or_nothing",
        "partial_credit",
    ] = "all_or_nothing"


class ExamQuestionBulkCreate(BaseModel):
    questions: list[ExamQuestionCreate] = Field(..., min_length=1)


class ExamQuestionUpdate(BaseModel):
    question_number: int | None = Field(default=None, gt=0)
    marks: float | None = Field(default=None, gt=0)
    is_mandatory: bool | None = None
    is_excluded: bool | None = None
    #: True when the instructor excluded this question themselves, as opposed
    #: to reconciliation parking it. Both set is_excluded; only this one means
    #: "never draw this question again".
    is_user_excluded: bool | None = None
    grading_mode: Literal[
        "all_or_nothing",
        "partial_credit",
    ] | None = None


class ExamQuestionBulkGradingUpdate(BaseModel):
    grading_mode: Literal[
        "all_or_nothing",
        "partial_credit",
    ]


class ExamQuestionReorderItem(BaseModel):
    exam_question_id: int = Field(..., gt=0)
    question_number: int = Field(..., gt=0)


class ExamQuestionReorder(BaseModel):
    questions: list[ExamQuestionReorderItem] = Field(..., min_length=1)


class ExamQuestionResponse(BaseModel):
    exam_question_id: int
    exam_id: int
    question_id: int
    question_number: int
    marks: float
    is_mandatory: bool
    is_excluded: bool = False
    is_user_excluded: bool = False
    grading_mode: Literal[
        "all_or_nothing",
        "partial_credit",
    ] = "all_or_nothing"
    question_text: str
    difficulty: Literal["easy", "medium", "hard"] | None = None
    topic: str | None = None
    learning_outcome: str | None = None
    status: Literal["active", "draft", "archived"]
    question_type: str = "mc"
    #: The blanks a fill in the blank question has, read off its accepted
    #: answers. Drives the write-in lines a preview draws.
    blank_keys: list[str] = Field(default_factory=list)
    bank_id: int | None = None
    bank_name: str | None = None
    #: Displayed choices only, so a hand-graded question reports an empty list
    #: rather than its accepted answers.
    answer_options: list[str] = Field(default_factory=list)
    labels: list[QuestionLabelBadge] = []


class ExamQuestionPoolCreate(BaseModel):
    bank_id: int = Field(..., gt=0)
    questions_to_draw: int | None = Field(default=None, gt=0)
    difficulty_distribution: dict[str, int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_difficulty_distribution(self):
        allowed_difficulties = {"easy", "medium", "hard"}
        unknown_difficulties = set(self.difficulty_distribution) - allowed_difficulties

        if unknown_difficulties:
            raise ValueError(
                "difficulty_distribution can only include easy, medium, and hard"
            )

        if any(count < 0 for count in self.difficulty_distribution.values()):
            raise ValueError("difficulty_distribution values must be non-negative")

        if (
            self.questions_to_draw is not None
            and sum(self.difficulty_distribution.values()) > self.questions_to_draw
        ):
            raise ValueError(
                "difficulty_distribution total cannot exceed questions_to_draw"
            )

        return self


class ExamQuestionPoolResponse(BaseModel):
    pool_id: int
    exam_id: int
    bank_id: int
    bank_name: str
    questions_to_draw: int | None = None
    difficulty_distribution: dict[str, int]
    created_at: datetime


class ExamConstructionConfigUpdate(BaseModel):
    number_of_versions: int = Field(..., gt=0, le=100)
    questions_per_exam: int = Field(..., gt=0)
    shuffle_questions: bool = True
    shuffle_answers: bool = True
    shuffle_strategy: Literal["both", "questions", "answers"] | None = None
    randomization_seed: str | None = Field(
        default=None, min_length=16, max_length=64,
        pattern=r"^[0-9a-fA-F]+$",
    )
    difficulty_distribution: dict[str, int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_difficulty_distribution(self):
        _validate_difficulty_distribution_dict(self.difficulty_distribution, self.questions_per_exam)
        return self

    @model_validator(mode="after")
    def normalize_shuffle_strategy(self):
        if self.shuffle_strategy is not None:
            self.shuffle_questions = self.shuffle_strategy in {"both", "questions"}
            self.shuffle_answers = self.shuffle_strategy in {"both", "answers"}
        return self


class ExamConstructionConfigPatch(BaseModel):
    number_of_versions: int | None = Field(default=None, gt=0, le=100)
    questions_per_exam: int | None = Field(default=None, gt=0)
    shuffle_questions: bool | None = None
    shuffle_answers: bool | None = None
    shuffle_strategy: Literal["both", "questions", "answers"] | None = None
    difficulty_distribution: dict[str, int] | None = None
    randomization_seed: str | None = Field(
        default=None, min_length=16, max_length=64,
        pattern=r"^[0-9a-fA-F]+$",
    )

    @model_validator(mode="after")
    def validate_distribution(self):
        if self.difficulty_distribution is not None:
            # questions_per_exam may be omitted from this partial update (it
            # isn't changing), in which case the router re-validates the
            # merged total against the exam's stored questions_per_exam
            # before delegating to ExamConstructionConfigUpdate.
            _validate_difficulty_distribution_dict(self.difficulty_distribution, self.questions_per_exam)
        return self


class ExamConstructionConfigResponse(BaseModel):
    exam_id: int
    number_of_versions: int
    questions_per_exam: int
    shuffle_questions: bool
    shuffle_answers: bool
    shuffle_strategy: Literal["both", "questions", "answers"]
    randomization_seed: str | None = None
    difficulty_distribution: dict[str, int]
    updated_at: datetime


class ExamAutoGenerateRequest(BaseModel):
    randomization_seed: str | int | None = None
    clear_existing_non_mandatory: bool = False
    marks_by_difficulty: dict[str, float] | None = None

    @model_validator(mode="after")
    def validate_marks_by_difficulty(self):
        if self.marks_by_difficulty is None:
            return self

        allowed_difficulties = {"easy", "medium", "hard"}
        unknown = set(self.marks_by_difficulty) - allowed_difficulties
        if unknown:
            raise ValueError(
                "marks_by_difficulty can only include easy, medium, and hard"
            )
        if any(value <= 0 for value in self.marks_by_difficulty.values()):
            raise ValueError("marks_by_difficulty values must be positive")
        return self


class QuestionPreviewItem(BaseModel):
    question_id: int
    #: None when the question has no difficulty set — only reachable with
    #: difficulty targeting off, where questions are drawn by count alone.
    difficulty: Literal["easy", "medium", "hard"] | None = None
    marks: float
    is_mandatory: bool
    question_text: str | None = None


class SelectionPreviewResponse(BaseModel):
    is_valid: bool
    total_questions: int
    total_marks: float
    questions_by_difficulty: dict[str, int]
    available_by_difficulty: dict[str, int]
    required_by_difficulty: dict[str, int]
    sample_questions: list[QuestionPreviewItem]
    warnings: list[str]
    errors: list[str]


class PoolInfoResponse(BaseModel):
    pool_id: int
    bank_id: int
    bank_name: str
    questions_to_draw: int | None = None


class PoolAvailabilityResponse(BaseModel):
    exam_id: int
    questions_per_exam: int
    difficulty_distribution: dict[str, int]
    linked_pools: list[PoolInfoResponse]
    total_available: int
    available_by_difficulty: dict[str, int]
    required_by_difficulty: dict[str, int]
    is_valid: bool
    warnings: list[str]
    errors: list[str]
    capacity_by_difficulty: dict[str, int] = Field(default_factory=dict)
    #: Same capacity as a single number, so the panel can validate a target the
    #: instructor is editing right now without first knowing whether the *saved*
    #: config targeted difficulties. Always the per-difficulty capacity summed.
    capacity_total: int = 0


class ExamAutoGenerateResponse(BaseModel):
    exam_id: int
    questions_added: int
    mandatory_questions: int
    total_questions: int
    total_marks: float
    difficulty_breakdown: dict[str, int]
    questions: list[ExamQuestionResponse]


def _validate_difficulty_distribution_dict(
    distribution: dict[str, int],
    questions_per_exam: int | None = None,
) -> None:
    allowed_difficulties = {"easy", "medium", "hard"}
    unknown_difficulties = set(distribution) - allowed_difficulties
    if unknown_difficulties:
        raise ValueError(
            "difficulty_distribution can only include easy, medium, and hard"
        )
    if any(count < 0 for count in distribution.values()):
        raise ValueError("difficulty_distribution values must be non-negative")
    # An empty distribution is a deliberate "not decided yet" sentinel (e.g.
    # before pools are linked) and is left unconstrained; once any count is
    # given, it must exactly account for every question on the exam — a
    # partial/undershooting distribution would otherwise silently persist
    # or drive an execution step (reconciliation) with a target that
    # doesn't match questions_per_exam.
    if questions_per_exam is not None and distribution:
        total = sum(distribution.values())
        if total != questions_per_exam:
            raise ValueError(
                f"difficulty_distribution total ({total}) must equal "
                f"questions_per_exam ({questions_per_exam})"
            )


class ReconcilePreviewRequest(BaseModel):
    questions_per_exam: int = Field(..., gt=0)
    difficulty_distribution: dict[str, int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_difficulty_distribution(self):
        _validate_difficulty_distribution_dict(self.difficulty_distribution, self.questions_per_exam)
        return self


class ReconcileApplyRequest(BaseModel):
    number_of_versions: int = Field(default=1, gt=0, le=100)
    questions_per_exam: int = Field(..., gt=0)
    shuffle_questions: bool = True
    shuffle_answers: bool = True
    shuffle_strategy: Literal["both", "questions", "answers"] | None = None
    randomization_seed: str | None = Field(
        default=None, min_length=16, max_length=64,
        pattern=r"^[0-9a-fA-F]+$",
    )
    difficulty_distribution: dict[str, int] = Field(default_factory=dict)
    reinclude_question_ids: list[int] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_difficulty_distribution(self):
        _validate_difficulty_distribution_dict(self.difficulty_distribution, self.questions_per_exam)
        return self

    @model_validator(mode="after")
    def normalize_shuffle_strategy(self):
        if self.shuffle_strategy is not None:
            self.shuffle_questions = self.shuffle_strategy in {"both", "questions"}
            self.shuffle_answers = self.shuffle_strategy in {"both", "answers"}
        return self


class ReconcilableQuestionSummary(BaseModel):
    exam_question_id: int
    question_id: int
    difficulty: Literal["easy", "medium", "hard"]
    marks: float
    is_mandatory: bool
    question_text: str | None = None


class ReconciliationPreviewResponse(BaseModel):
    exam_id: int
    current_questions_per_exam: int
    target_questions_per_exam: int
    added_by_difficulty: dict[str, int]
    removed_by_difficulty: dict[str, int]
    reincludable_excluded: list[ReconcilableQuestionSummary]
    shortfall: dict[str, int]
    has_shortfall: bool
    mandatory_conflict: dict[str, int]
    has_mandatory_conflict: bool
    available_by_difficulty: dict[str, int]


class ReconciliationApplyResponse(BaseModel):
    exam_id: int
    config: ExamConstructionConfigResponse
    questions: list[ExamQuestionResponse]
    removed_mandatory_question_ids: list[int]
    added_by_difficulty: dict[str, int]
    removed_by_difficulty: dict[str, int]
    
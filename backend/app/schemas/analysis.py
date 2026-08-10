from datetime import date
from pydantic import BaseModel, Field


class VariantQuestionStat(BaseModel):
    """
    Statistics for one variant on one original exam question.

    This uses correctness statistics instead of answer labels because
    answer labels may be shuffled between variants.
    """

    variant_id: int
    variant_label: str
    version_number: int | None = None
    response_count: int
    correct_count: int
    correct_rate: float = Field(..., ge=0, le=1)


class QuestionSimilarityStat(BaseModel):
    """
    Similarity statistics for one original exam question across variants.
    """

    exam_question_id: int
    question_number: int
    similarity_score: float = Field(..., ge=0, le=1)
    variant_stats: list[VariantQuestionStat]


class ExamSimilarityResponse(BaseModel):
    """
    Overall similarity analysis for an exam.

    Supports UR2.12:
    Instructor can analyze generated exam statistics for similarity
    in answers per question.
    """

    exam_id: int
    variant_count: int
    question_count: int
    #: Questions left out of the comparison because they are not fully graded.
    #: question_count counts only the questions actually compared.
    questions_awaiting_grading: int = 0
    overall_similarity_score: float = Field(..., ge=0, le=1)
    questions: list[QuestionSimilarityStat]


class ScoreDistributionBucket(BaseModel):
    label: str
    count: int


class QuestionPerformanceStat(BaseModel):
    exam_question_id: int
    question_number: int
    response_count: int
    correct_count: int
    #: Responses still waiting for a grader. Always 0 for a machine-scored
    #: question, so an all-MC exam looks exactly as it did before.
    awaiting_grading_count: int = 0
    #: False while any response is still awaiting grading. The three item
    #: statistics below are null in that case rather than being computed from
    #: whichever responses happen to be graded already.
    is_fully_graded: bool = True
    difficulty: float | None = Field(default=None, ge=0, le=1)
    point_biserial: float | None = Field(default=None, ge=-1, le=1)
    discrimination_index: float | None = Field(default=None, ge=-1, le=1)
    general_feedback_correct: str | None = None
    general_feedback_incorrect: str | None = None


class VariantPerformanceStat(BaseModel):
    variant_id: int
    variant_label: str
    version_number: int | None = None
    student_count: int
    average_percentage: float
    standard_deviation: float
    median_percentage: float
    min_percentage: float
    max_percentage: float


class ExamSummaryResponse(BaseModel):
    """
    Class-level result summary for an uploaded exam.

    Supports UR2.24 and FR7.1 result analysis.
    """

    exam_id: int
    selected_variant_id: int | None = None
    student_count: int
    average_percentage: float
    standard_deviation: float
    median_percentage: float
    min_percentage: float
    max_percentage: float
    #: Questions left out of every figure above because they are not fully
    #: graded yet. The percentages are scored over the remaining questions, so
    #: they stay comparable between students while grading is in progress.
    questions_awaiting_grading: int = 0
    responses_awaiting_grading: int = 0
    #: Every hand-graded question on this exam, graded or not. Drives whether
    #: the grading screen is offered at all: the awaiting count above falls to
    #: zero once grading is done, but regrading one student happens after that.
    manual_grading_question_count: int = 0
    score_distribution: list[ScoreDistributionBucket]
    questions: list[QuestionPerformanceStat]
    variants: list[VariantPerformanceStat]


class ExamPerformanceTrendPoint(BaseModel):
    exam_id: int
    exam_title: str
    exam_date: date | None = None
    offering_id: int
    section: str
    term: str
    year: int
    student_count: int
    average_percentage: float
    standard_deviation: float
    median_percentage: float
    min_percentage: float
    max_percentage: float


class ExamPerformanceComparisonResponse(BaseModel):
    """
    Performance data for comparing exams across offerings and years.

    Supports UR2.18 and the year-over-year trend visualization.
    """

    course_id: int
    exam_count: int
    exams: list[ExamPerformanceTrendPoint]

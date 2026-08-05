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
    difficulty: float = Field(..., ge=0, le=1)
    point_biserial: float = Field(..., ge=-1, le=1)
    discrimination_index: float = Field(..., ge=-1, le=1)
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

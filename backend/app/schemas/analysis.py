from pydantic import BaseModel, Field


class VariantQuestionStat(BaseModel):
    """
    Statistics for one variant on one original exam question.

    This uses correctness statistics instead of answer labels because
    answer labels may be shuffled between variants.
    """

    variant_id: int
    variant_label: str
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
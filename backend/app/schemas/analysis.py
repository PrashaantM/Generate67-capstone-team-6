from pydantic import BaseModel, Field


class VariantAnswerCount(BaseModel):
    """
    Answer counts for one variant on one exam question.

    Example:
    Variant A, Question 1:
    A selected 10 times
    B selected 4 times
    blank selected 1 time
    """

    variant_id: int
    variant_label: str
    answer_counts: dict[str, int]


class QuestionSimilarity(BaseModel):
    """
    Similarity result for one question across all variants.
    """

    question_number: int
    similarity_score: float = Field(..., ge=0, le=1)
    variant_answer_counts: list[VariantAnswerCount]


class ExamAnswerSimilarityResponse(BaseModel):
    """
    Overall answer similarity analysis for an exam.

    This supports UR2.12:
    Instructor can analyze generated exam statistics for similarity
    in answers per question.
    """

    exam_id: int
    variant_count: int
    question_count: int
    overall_similarity_score: float = Field(..., ge=0, le=1)
    questions: list[QuestionSimilarity]
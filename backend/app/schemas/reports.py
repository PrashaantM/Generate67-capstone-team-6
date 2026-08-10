from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


class ReportExamAvailability(BaseModel):
    exam_id: int
    exam_title: str
    exam_date: date | None = None
    status: str
    result_count: int


class ReportFilterOfferingOption(BaseModel):
    offering_id: int
    course_id: int
    course_code: str
    course_name: str
    term: str
    year: int
    section: str
    exams: list[ReportExamAvailability] = Field(default_factory=list)


class ReportFilterOptions(BaseModel):
    offerings: list[ReportFilterOfferingOption] = Field(default_factory=list)


class StudentReportAvailability(BaseModel):
    student_id: int
    exam_ids: list[int] = Field(default_factory=list)


class OfferingReportAvailability(BaseModel):
    offering_id: int
    course_id: int
    course_code: str
    course_name: str
    term: str
    year: int
    section: str
    exams: list[ReportExamAvailability] = Field(default_factory=list)
    student_results: list[StudentReportAvailability] = Field(default_factory=list)


class ReportContext(BaseModel):
    course_id: int
    course_code: str
    course_name: str
    offering_id: int
    term: str
    year: int
    section: str
    exam_id: int
    exam_title: str
    exam_date: date | None = None
    total_marks: float
    topic_source: str = "current_question_metadata"
    generated_at: datetime


class CohortStatistics(BaseModel):
    student_count: int
    mean_percentage: float | None = None
    median_percentage: float | None = None
    population_sd: float | None = None
    min_percentage: float | None = None
    max_percentage: float | None = None


class StudentReportListItem(BaseModel):
    student_exam_result_id: int
    student_id: int
    anonymous_id: str
    student_number: str | None
    first_name: str | None = None
    last_name: str | None = None
    email: str | None = None
    variant_id: int
    variant_label: str
    generation_id: int | None = None
    total_score: float
    percentage: float
    percentile: float | None = None


class ExamReportOverview(BaseModel):
    context: ReportContext
    cohort: CohortStatistics
    students: list[StudentReportListItem] = Field(default_factory=list)


class AnswerDisplay(BaseModel):
    label: str
    text: str
    feedback: str | None = None


class TopicPerformance(BaseModel):
    topic: str
    question_count: int
    correct_count: int
    marks_awarded: float
    marks_possible: float
    percentage: float | None = None


class QuestionPerformance(BaseModel):
    exam_question_id: int
    question_number: int
    question_text: str
    topics: list[str] = Field(default_factory=list)
    selected_answer: AnswerDisplay | None = None
    correct_answers: list[AnswerDisplay] = Field(default_factory=list)
    is_correct: bool
    #: How this question's marks were settled. "Correct"/"Incorrect" alone
    #: cannot describe a hand-graded answer that earned some of its marks, and
    #: would read as a wrong answer while grading is still outstanding.
    outcome: Literal["Correct", "Incorrect", "Partial", "Not graded"] = "Incorrect"
    marks_awarded: float
    marks_possible: float
    general_feedback_correct: str | None = None
    general_feedback_incorrect: str | None = None
    item_difficulty: float | None = None
    point_biserial: float | None = None
    point_biserial_unavailable_reason: str | None = None
    discrimination_index: float | None = None
    discrimination_unavailable_reason: str | None = None


class StudentPerformanceSummary(BaseModel):
    total_score: float
    total_marks: float
    percentage: float
    percentile: float | None = None


class StudentReport(BaseModel):
    context: ReportContext
    student: StudentReportListItem
    performance: StudentPerformanceSummary
    cohort: CohortStatistics
    topics: list[TopicPerformance] = Field(default_factory=list)
    questions: list[QuestionPerformance] = Field(default_factory=list)


class BulkStudentReportExportRequest(BaseModel):
    student_ids: list[int] = Field(default_factory=list)
    anonymize: bool = False
    include_answer_key: bool = True

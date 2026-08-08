import pytest
from pydantic import ValidationError

from app.schemas.courses import CourseCreate
from app.schemas.exams import ExamCreate
from app.schemas.question_banks import QuestionBankCreate


def test_display_names_allow_common_punctuation_and_limit_length():
    course = CourseCreate(course_name="BIO 101 - Lab", course_code="BIO101")
    exam = ExamCreate(offering_id=1, exam_title="Midterm (Fall)")
    bank = QuestionBankCreate(course_id=1, bank_name="Unit 1: Cells")
    extended = CourseCreate(course_name="Intro of Java Programming", course_code="JAVA101")
    symbols = ExamCreate(offering_id=1, exam_title="CS 101/102 #2 10%")

    assert course.course_name == "BIO 101 - Lab"
    assert exam.exam_title == "Midterm (Fall)"
    assert bank.bank_name == "Unit 1: Cells"
    assert extended.course_name == "Intro of Java Programming"
    assert symbols.exam_title == "CS 101/102 #2 10%"


@pytest.mark.parametrize("value", ["", "   ", "A" * 101, "Exam<>Name"])
def test_display_names_reject_invalid_values(value):
    with pytest.raises((ValidationError, ValueError)):
        ExamCreate(offering_id=1, exam_title=value)


def test_display_name_leading_underscore_matches_frontend_rejection():
    """
    Regression test: \\w's inclusion of `_` made the backend accept a
    leading underscore that frontend/src/utils/nameValidation.js's
    \\p{L}\\p{N} start-of-name class always rejected (see that file's
    nameValidation.test.js for the mirrored case). A trailing/embedded
    underscore is unaffected on either side.
    """
    with pytest.raises((ValidationError, ValueError)):
        ExamCreate(offering_id=1, exam_title="_Leading Underscore")

    exam = ExamCreate(offering_id=1, exam_title="Embedded_Underscore")
    assert exam.exam_title == "Embedded_Underscore"

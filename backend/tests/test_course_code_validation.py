"""Unit tests for shared course-code normalization (3–4 letters + 3 digits)."""

import pytest

from app.course_code_validation import normalize_course_code
from app.schemas.courses import CourseCreate, CourseUpdate


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("COSC101", "COSC101"),
        ("cosc 101", "COSC101"),
        ("MATH 200", "MATH200"),
        ("math200", "MATH200"),
        ("BIO 110", "BIO110"),
        ("bio110", "BIO110"),
    ],
)
def test_normalize_course_code_accepts_3_or_4_letter_subjects(raw, expected):
    assert normalize_course_code(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "   ",
        "EN 101",
        "ENGLX101",
        "ENGLX 101",
        "COSC",
        "COSC ABC",
        "COSC 1",
        "COSC 12",
        "COSC 1234",
        "12COSC",
        "CO1SC101",
        "CÖSC101",
        "COSC١٢٣",
    ],
)
def test_normalize_course_code_rejects_invalid_shapes(raw):
    with pytest.raises(ValueError):
        normalize_course_code(raw)


def test_course_create_schema_normalizes_code():
    payload = CourseCreate(course_name="Biology I", course_code="bio 110")
    assert payload.course_code == "BIO110"


def test_course_update_schema_normalizes_code():
    payload = CourseUpdate(course_code="math 200")
    assert payload.course_code == "MATH200"


def test_course_create_schema_rejects_two_letter_subject():
    with pytest.raises(ValueError):
        CourseCreate(course_name="Too Short", course_code="EN 101")

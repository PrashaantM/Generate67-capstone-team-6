import io

import pytest
from fastapi import HTTPException

from app.routers.exports import (
    _build_docx,
    _build_pdf,
    _load_variant_data,
    export_variant_docx,
    export_variant_pdf,
)


class FakeDB:
    def __init__(self, meta=None, rows=None):
        self.meta = meta
        self.rows = rows if rows is not None else []

    async def fetchrow(self, query, *args):
        return self.meta

    async def fetch(self, query, *args):
        return self.rows


META = {
    "variant_id": 10,
    "variant_label": "A",
    "exam_id": 5,
    "exam_title": "Sample Exam",
    "instructions": "Choose all correct answers.",
    "exam_date": None,
    "total_marks": 10,
}


MULTI_ANSWER_ROWS = [
    {
        "question_number": 1,
        "question_text": "Select prime numbers.",
        "option_label": "A",
        "option_text": "2",
        "is_correct": True,
    },
    {
        "question_number": 1,
        "question_text": "Select prime numbers.",
        "option_label": "B",
        "option_text": "4",
        "is_correct": False,
    },
    {
        "question_number": 1,
        "question_text": "Select prime numbers.",
        "option_label": "C",
        "option_text": "3",
        "is_correct": True,
    },
]


@pytest.mark.anyio
async def test_load_variant_data_collects_multiple_correct_labels():
    meta, questions = await _load_variant_data(
        FakeDB(meta=META, rows=MULTI_ANSWER_ROWS),
        exam_id=5,
        variant_id=10,
        user_id=7,
    )

    assert meta["exam_title"] == "Sample Exam"
    assert questions[0]["correct_labels"] == ["A", "C"]
    assert questions[0]["options"] == [
        {"label": "A", "text": "2"},
        {"label": "B", "text": "4"},
        {"label": "C", "text": "3"},
    ]


@pytest.mark.anyio
async def test_load_variant_data_rejects_missing_or_unauthorized_variant():
    with pytest.raises(HTTPException) as exc:
        await _load_variant_data(FakeDB(meta=None), exam_id=5, variant_id=10, user_id=7)

    assert exc.value.status_code == 404


@pytest.mark.anyio
async def test_load_variant_data_rejects_empty_variant():
    with pytest.raises(HTTPException) as exc:
        await _load_variant_data(FakeDB(meta=META, rows=[]), exam_id=5, variant_id=10, user_id=7)

    assert exc.value.status_code == 422


def test_build_pdf_returns_pdf_bytes_with_answer_key():
    questions = [
        {
            "question_number": 1,
            "question_text": "Select prime numbers.",
            "options": [{"label": "A", "text": "2"}, {"label": "C", "text": "3"}],
            "correct_labels": ["A", "C"],
        }
    ]

    data = _build_pdf(META, questions)

    assert data.startswith(b"%PDF")
    assert len(data) > 100


def test_build_docx_returns_docx_bytes_with_answer_key():
    questions = [
        {
            "question_number": 1,
            "question_text": "Select prime numbers.",
            "options": [{"label": "A", "text": "2"}, {"label": "C", "text": "3"}],
            "correct_labels": ["A", "C"],
        }
    ]

    data = _build_docx(META, questions)

    assert data.startswith(b"PK")
    assert len(data) > 100


@pytest.mark.anyio
async def test_export_pdf_response_is_attachment_for_owner():
    response = await export_variant_pdf(
        exam_id=5,
        variant_id=10,
        current_user={"sub": "7"},
        db=FakeDB(meta=META, rows=MULTI_ANSWER_ROWS),
    )

    assert response.media_type == "application/pdf"
    assert "instructor_key.pdf" in response.headers["content-disposition"]


@pytest.mark.anyio
async def test_export_docx_response_is_attachment_for_owner():
    response = await export_variant_docx(
        exam_id=5,
        variant_id=10,
        current_user={"sub": "7"},
        db=FakeDB(meta=META, rows=MULTI_ANSWER_ROWS),
    )

    assert response.media_type == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    assert "instructor_key.docx" in response.headers["content-disposition"]

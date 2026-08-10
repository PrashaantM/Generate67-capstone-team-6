"""
Unit tests for the export endpoints (UR2.11 — PDF and DOCX download)...

Endpoints under test:
    GET /api/v1/exports/{exam_id}/variants/{variant_id}/pdf
    GET /api/v1/exports/{exam_id}/variants/{variant_id}/docx

Direct unit tests for the builder helpers:
    _build_pdf
    _build_docx
"""

import io
import os
import re
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal
from unittest.mock import AsyncMock

import pytest
from docx import Document
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
from pypdf import PdfReader

from app.database import get_db
from app.routers.exports import (
    _WRITE_IN_RULE,
    _build_docx,
    _build_pdf,
    _group_question_rows,
    router as exports_router,
)

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

exports_app = FastAPI()
exports_app.include_router(exports_router, prefix="/api/v1")


def make_token(user_id: int = 2, role: str = "instructor") -> str:
    return jwt.encode({"sub": str(user_id), "role": role}, SECRET_KEY, algorithm="HS256")


INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_token(2)}"}
OTHER_INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_token(99)}"}
ADMIN_HEADERS = {"Authorization": f"Bearer {make_token(1, role='admin')}"}

VARIANT_META = {
    "variant_id": 1,
    "variant_label": "1",
    "exam_id": 10,
    "exam_title": "Midterm Exam",
    "instructions": "Answer all questions carefully.",
    "exam_date": date(2026, 10, 15),
    "total_marks": Decimal("100.00"),
}

# The exam's full set of generated variants, used to derive the same
# sequential V1/V2 label the UI shows for VARIANT_META's variant_id. With
# only this one variant in the exam, it's the first generated one -> "V1"
# (V0 is reserved for the original exam in the UI).
VARIANT_LABEL_ROWS = [
    {"variant_id": 1, "variant_label": "1", "generated_at": datetime(2026, 1, 1, 9, 0, 0)},
]

# Two questions, two options each; option B is correct for both
QUESTION_ROWS = [
    {
        "question_number": 1,
        "question_text": "What is 1 + 1?",
        "question_type": "mc",
        "blank_keys": None,
        "option_label": "A",
        "option_text": "1",
        "is_correct": False,
    },
    {
        "question_number": 1,
        "question_text": "What is 1 + 1?",
        "question_type": "mc",
        "blank_keys": None,
        "option_label": "B",
        "option_text": "2",
        "is_correct": True,
    },
    {
        "question_number": 2,
        "question_text": "Capital of France?",
        "question_type": "mc",
        "blank_keys": None,
        "option_label": "A",
        "option_text": "London",
        "is_correct": False,
    },
    {
        "question_number": 2,
        "question_text": "Capital of France?",
        "question_type": "mc",
        "blank_keys": None,
        "option_label": "B",
        "option_text": "Paris",
        "is_correct": True,
    },
]

# Manually graded questions reach the builders as a single row whose option
# columns are NULL: the outer join in the export queries found no displayed
# option, because their only answer_option rows are hidden accepted answers.
MANUAL_QUESTION_ROWS = [
    {
        "question_number": 1,
        "question_text": "Name the process plants use to make sugar.",
        "question_type": "short_answer",
        "blank_keys": None,
        "option_label": None,
        "option_text": None,
        "is_correct": None,
    },
    {
        "question_number": 2,
        "question_text": "Water freezes at (a) and boils at (b).",
        "question_type": "cloze",
        "blank_keys": ["a", "b"],
        "option_label": None,
        "option_text": None,
        "is_correct": None,
    },
]


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = exports_app.dependency_overrides.get(get_db)
    exports_app.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            exports_app.dependency_overrides[get_db] = prev
        else:
            exports_app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def client():
    with TestClient(exports_app, raise_server_exceptions=False) as test_client:
        yield test_client


def _happy_db() -> AsyncMock:
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = VARIANT_META
    # First fetch() call loads the exam's variants for sequential labeling,
    # the second loads this variant's question rows.
    mock_db.fetch.side_effect = [VARIANT_LABEL_ROWS, QUESTION_ROWS]
    return mock_db


ORIGINAL_EXAM_META = {
    "exam_id": 10,
    "exam_title": "Midterm Exam",
    "instructions": "Answer all questions carefully.",
    "exam_date": date(2026, 10, 15),
    "total_marks": Decimal("100.00"),
}


def _happy_original_db() -> AsyncMock:
    mock_db = AsyncMock()
    mock_db.fetchrow.return_value = ORIGINAL_EXAM_META
    mock_db.fetch.return_value = QUESTION_ROWS
    return mock_db


# ---------------------------------------------------------------------------
# Authentication & authorisation
# ---------------------------------------------------------------------------

class TestExportAuth:
    def test_unauthenticated_pdf_returns_403(self, client):
        response = client.get("/api/v1/exports/10/variants/1/pdf")
        assert response.status_code == 403

    def test_unauthenticated_docx_returns_403(self, client):
        response = client.get("/api/v1/exports/10/variants/1/docx")
        assert response.status_code == 403

    def test_other_instructor_pdf_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=OTHER_INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 404

    def test_other_instructor_docx_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/variants/1/docx",
                headers=OTHER_INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 404


# ---------------------------------------------------------------------------
# 404 / 422 guard cases
# ---------------------------------------------------------------------------

class TestExportNotFound:
    def test_pdf_returns_404_when_variant_missing(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/variants/999/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 404

    def test_docx_returns_404_when_variant_missing(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/variants/999/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 404

    def test_pdf_returns_422_when_no_questions(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = VARIANT_META
        mock_db.fetch.return_value = []
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 422

    def test_docx_returns_422_when_no_questions(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = VARIANT_META
        mock_db.fetch.return_value = []
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/variants/1/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 422


# ---------------------------------------------------------------------------
# Successful PDF export
# ---------------------------------------------------------------------------

class TestExportPDF:
    def test_returns_200(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 200

    def test_content_type_is_pdf(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.headers["content-type"].startswith("application/pdf")

    def test_content_disposition_is_attachment(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        disposition = response.headers["content-disposition"]
        assert "attachment" in disposition
        assert "exam_10_variant_V1_instructor_key.pdf" in disposition

    def test_filename_uses_sequential_version_not_raw_variant_label(self, client):
        """The exported filename must match the UI's sequential V1/V2
        labeling, not the raw (potentially unrelated) variant_label. Here
        the target variant (variant_id=1, variant_label="1") was generated
        *second*, so it must be labeled V2, not V0/V1."""
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = VARIANT_META
        variant_rows = [
            {"variant_id": 5, "variant_label": "0", "generated_at": datetime(2026, 1, 1, 8, 0, 0)},
            {"variant_id": 1, "variant_label": "1", "generated_at": datetime(2026, 1, 1, 9, 0, 0)},
        ]
        mock_db.fetch.side_effect = [variant_rows, QUESTION_ROWS]

        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=INSTRUCTOR_HEADERS,
            )

        disposition = response.headers["content-disposition"]
        assert "exam_10_variant_V2_instructor_key.pdf" in disposition

    def test_response_body_is_non_empty(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert len(response.content) > 0

    def test_response_body_starts_with_pdf_magic_bytes(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.content[:4] == b"%PDF"


# ---------------------------------------------------------------------------
# Successful DOCX export
# ---------------------------------------------------------------------------

class TestExportDOCX:
    def test_returns_200(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 200

    def test_content_type_is_docx(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert "wordprocessingml" in response.headers["content-type"]

    def test_content_disposition_is_attachment(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        disposition = response.headers["content-disposition"]
        assert "attachment" in disposition
        assert "exam_10_variant_V1_instructor_key.docx" in disposition

    def test_response_body_is_non_empty(self, client):
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert len(response.content) > 0

    def test_response_body_starts_with_zip_magic_bytes(self, client):
        """DOCX files are ZIP archives; first two bytes are PK."""
        with db_override(_happy_db()):
            response = client.get(
                "/api/v1/exports/10/variants/1/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.content[:2] == b"PK"


# ---------------------------------------------------------------------------
# Original (unshuffled) exam export
# ---------------------------------------------------------------------------

class TestExportOriginalAuth:
    def test_unauthenticated_pdf_returns_403(self, client):
        response = client.get("/api/v1/exports/10/original/pdf")
        assert response.status_code == 403

    def test_unauthenticated_docx_returns_403(self, client):
        response = client.get("/api/v1/exports/10/original/docx")
        assert response.status_code == 403

    def test_other_instructor_pdf_returns_404(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/original/pdf",
                headers=OTHER_INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 404


class TestExportOriginalNotFound:
    def test_pdf_returns_404_when_exam_missing(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/999/original/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 404

    def test_docx_returns_422_when_no_questions(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = ORIGINAL_EXAM_META
        mock_db.fetch.return_value = []
        with db_override(mock_db):
            response = client.get(
                "/api/v1/exports/10/original/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 422


class TestExportOriginalPDF:
    def test_returns_200_with_pdf_content(self, client):
        with db_override(_happy_original_db()):
            response = client.get(
                "/api/v1/exports/10/original/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/pdf")
        assert response.content[:4] == b"%PDF"

    def test_filename_says_original_not_a_variant_label(self, client):
        with db_override(_happy_original_db()):
            response = client.get(
                "/api/v1/exports/10/original/pdf",
                headers=INSTRUCTOR_HEADERS,
            )
        disposition = response.headers["content-disposition"]
        assert "exam_10_original_instructor_key.pdf" in disposition

    def test_does_not_query_variant_labels(self, client):
        """The original exam has no variant_id, so unlike a variant export,
        this must not need a second fetch() call for sequential labeling."""
        mock_db = _happy_original_db()
        with db_override(mock_db):
            client.get("/api/v1/exports/10/original/pdf", headers=INSTRUCTOR_HEADERS)
        assert mock_db.fetch.call_count == 1


class TestExportOriginalDOCX:
    def test_returns_200_with_docx_content(self, client):
        with db_override(_happy_original_db()):
            response = client.get(
                "/api/v1/exports/10/original/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        assert response.status_code == 200
        assert "wordprocessingml" in response.headers["content-type"]
        assert response.content[:2] == b"PK"

    def test_filename_says_original(self, client):
        with db_override(_happy_original_db()):
            response = client.get(
                "/api/v1/exports/10/original/docx",
                headers=INSTRUCTOR_HEADERS,
            )
        disposition = response.headers["content-disposition"]
        assert "exam_10_original_instructor_key.docx" in disposition


# ---------------------------------------------------------------------------
# Unit tests for the PDF builder helper
# ---------------------------------------------------------------------------

def _make_meta(**overrides):
    base = {
        "exam_title": "Unit Test Exam",
        "variant_label": "2",
        "display_label": "V2",
        "exam_date": date(2026, 11, 1),
        "total_marks": Decimal("50.00"),
        "instructions": "Read each question carefully.",
        "course_name": "Intro to CS",
        "offering_section": "001",
        "offering_term": "Winter",
        "offering_year": 2026,
    }
    base.update(overrides)
    return base


def _make_questions():
    return [
        {
            "question_number": 1,
            "question_text": "Sample question text?",
            "options": [
                {"label": "A", "text": "Option A"},
                {"label": "B", "text": "Option B"},
            ],
            "correct_labels": ["B"],
        }
    ]


def _many_questions(count: int, extra_words: int = 0):
    """Full-width questions with four options each, so the flowables stack up
    the way a real exam's do and pages fill at a realistic rate. extra_words
    pads the question text; past about six words it wraps onto a second line,
    which changes how many questions land on a page."""
    padding = " ".join(f"detail{i}" for i in range(extra_words))
    return [
        {
            "question_number": number,
            "question_text": f"Question {number} about a topic covered in lecture {padding}?",
            "options": [
                {"label": label, "text": f"Answer choice {label} for question {number}"}
                for label in ("A", "B", "C", "D")
            ],
            "correct_labels": ["A"],
        }
        for number in range(1, count + 1)
    ]


def _questions_page_index(pdf_bytes: bytes) -> int:
    """The page the first question lands on.

    The cover is a sheet of its own, matching the preview, so the questions no
    longer begin on page 0 -- and where they do begin depends on how much the
    cover holds, which is not something a layout test should be pinned to.
    """
    for index, page in enumerate(PdfReader(io.BytesIO(pdf_bytes)).pages):
        if "1." in (page.extract_text() or ""):
            return index
    raise AssertionError("no page carries a numbered question")


def _text_baselines(pdf_bytes: bytes, page_index: int = 0):
    """[(y, text)] for one page's drawn text, ordered top of page downwards."""
    lines = []

    def visitor(text, cm, tm, _font_dict, _font_size):
        stripped = text.strip()
        if stripped:
            lines.append((cm[5] + tm[5], stripped))

    PdfReader(io.BytesIO(pdf_bytes)).pages[page_index].extract_text(visitor_text=visitor)
    lines.sort(key=lambda line: -line[0])
    return lines


class TestBuildPDF:
    def test_returns_bytes(self):
        result = _build_pdf(_make_meta(), _make_questions())
        assert isinstance(result, bytes)

    def test_starts_with_pdf_magic_bytes(self):
        result = _build_pdf(_make_meta(), _make_questions())
        assert result[:4] == b"%PDF"

    def test_produces_non_empty_output(self):
        result = _build_pdf(_make_meta(), _make_questions())
        assert len(result) > 500

    def test_works_without_optional_fields(self):
        meta = {
            "exam_title": "No Date Exam",
            "variant_label": "3",
            "display_label": "V3",
            "exam_date": None,
            "total_marks": None,
            "instructions": None,
        }
        result = _build_pdf(meta, _make_questions())
        assert result[:4] == b"%PDF"

    def test_works_with_multiple_questions(self):
        questions = [
            {
                "question_number": i,
                "question_text": f"Question {i}?",
                "options": [
                    {"label": "A", "text": "Wrong"},
                    {"label": "B", "text": "Correct"},
                ],
                "correct_labels": ["B"],
            }
            for i in range(1, 6)
        ]
        result = _build_pdf(_make_meta(), questions)
        assert result[:4] == b"%PDF"

    def test_question_with_no_correct_answer_does_not_crash(self):
        questions = [
            {
                "question_number": 1,
                "question_text": "Trick question?",
                "options": [{"label": "A", "text": "Maybe"}],
                "correct_labels": [],
            }
        ]
        result = _build_pdf(_make_meta(), questions)
        assert isinstance(result, bytes)

    @pytest.mark.parametrize("count", range(4, 26))
    def test_no_question_is_split_from_its_options(self, count):
        """
        A page break may not land between a question and its choices: the whole
        question moves to the next page instead.

        The count is swept because which question happens to straddle a page
        boundary depends on font metrics -- pinning one count would stop
        exercising the boundary after any style change.
        """
        pages = [
            page.extract_text() or ""
            for page in PdfReader(
                io.BytesIO(_build_pdf(_make_meta(), _many_questions(count)))
            ).pages
        ]

        for number in range(1, count + 1):
            prompt = f"{number}. Question {number} about"
            page = next((text for text in pages if prompt in text), None)
            assert page is not None, f"question {number} is missing"
            for label in ("A", "B", "C", "D"):
                assert f"choice {label} for question {number}" in page, (
                    f"option {label} of question {number} fell onto another page"
                )

    def test_answer_key_starts_on_new_page(self):
        """
        Located by content rather than by page index: the cover is a sheet of
        its own now, so the questions start on page 2 and the key after them.
        """
        result = _build_pdf(_make_meta(), _make_questions())
        pages = [page.extract_text() or "" for page in PdfReader(io.BytesIO(result)).pages]

        questions_page = next(
            index for index, text in enumerate(pages) if "Sample question text?" in text
        )
        assert "Answer Key" not in pages[questions_page]
        assert "Answer Key" in pages[questions_page + 1]

    def test_no_blank_page_before_the_answer_key(self):
        """Question spacing must not be able to push an empty page in front of
        the Answer Key. It used to: a trailing Spacer after the last question
        on a full page overflowed onto a page of its own, and the PageBreak
        then left that page blank. The question count is swept rather than
        pinned because which count fills a page exactly depends on font
        metrics -- pinning one would stop catching the bug after any style
        change. Both a single-line and a wrapping question text are swept,
        since the two fill pages at different rates. Against the old builder
        this fails at 5, 11, 17, 23, 29 and 35 wrapping questions."""
        for extra_words in (0, 8):
            for count in range(1, 41):
                pdf = _build_pdf(_make_meta(), _many_questions(count, extra_words))
                blank = [
                    number
                    for number, page in enumerate(PdfReader(io.BytesIO(pdf)).pages, start=1)
                    if not (page.extract_text() or "").strip()
                ]
                assert not blank, (
                    f"{count} questions (extra_words={extra_words}) "
                    f"produced blank page(s) {blank}"
                )

    def test_questions_are_spaced_further_apart_than_their_options(self):
        """The gap before a question has to read as a bigger break than the gap
        between two options of the same question, otherwise the page is one
        undifferentiated column and question boundaries disappear. Asserted as
        a comparison rather than a point value so it survives font changes."""
        pdf = _build_pdf(_make_meta(), _many_questions(5))
        lines = _text_baselines(pdf, page_index=_questions_page_index(pdf))

        option_gaps = []
        question_gaps = []
        for (prev_y, prev_text), (y, text) in zip(lines, lines[1:]):
            gap = prev_y - y
            if re.match(r"^[A-C]\.\s", prev_text) and re.match(r"^[B-D]\.\s", text):
                option_gaps.append(gap)
            elif re.match(r"^D\.\s", prev_text) and re.match(r"^\d+\.\s", text):
                question_gaps.append(gap)

        assert option_gaps and question_gaps
        assert min(question_gaps) > max(option_gaps) + 4

    def test_first_question_starts_at_the_top_of_its_own_page(self):
        """
        Nothing of the cover may trail onto the questions page, and no stray
        Spacer may push question 1 down it. The cover ends in a hard page break
        now, so question 1 should be the first thing drawn on the page that
        follows -- which is also why the older version of this test, comparing
        the header-to-question-1 gap against later question gaps, no longer has
        a header above question 1 to measure.
        """
        pdf = _build_pdf(_make_meta(), _many_questions(5))
        page_index = _questions_page_index(pdf)
        lines = _text_baselines(pdf, page_index=page_index)

        assert lines[0][1].startswith("1."), (
            f"{lines[0][1]!r} is drawn above question 1 on page {page_index}"
        )


# ---------------------------------------------------------------------------
# Unit tests for the DOCX builder helper
# ---------------------------------------------------------------------------

class TestBuildDOCX:
    def test_returns_bytes(self):
        result = _build_docx(_make_meta(), _make_questions())
        assert isinstance(result, bytes)

    def test_starts_with_zip_magic_bytes(self):
        result = _build_docx(_make_meta(), _make_questions())
        assert result[:2] == b"PK"

    def test_produces_non_empty_output(self):
        result = _build_docx(_make_meta(), _make_questions())
        assert len(result) > 500

    def test_works_without_optional_fields(self):
        meta = {
            "exam_title": "No Extras Exam",
            "variant_label": "4",
            "display_label": "V4",
            "exam_date": None,
            "total_marks": None,
            "instructions": None,
        }
        result = _build_docx(meta, _make_questions())
        assert result[:2] == b"PK"

    def test_works_with_multiple_questions(self):
        questions = [
            {
                "question_number": i,
                "question_text": f"Question {i}?",
                "options": [
                    {"label": "A", "text": "Wrong"},
                    {"label": "B", "text": "Right"},
                ],
                "correct_labels": ["B"],
            }
            for i in range(1, 6)
        ]
        result = _build_docx(_make_meta(), questions)
        assert result[:2] == b"PK"

    def test_question_with_no_correct_answer_does_not_crash(self):
        questions = [
            {
                "question_number": 1,
                "question_text": "Trick question?",
                "options": [{"label": "A", "text": "Maybe"}],
                "correct_labels": [],
            }
        ]
        result = _build_docx(_make_meta(), questions)
        assert isinstance(result, bytes)

    def test_no_empty_paragraph_precedes_the_answer_key_page_break(self):
        """The DOCX equivalent of the PDF blank-page bug. An empty paragraph
        sitting between the last question and the hard page break lands at the
        top of a page whenever the questions fill one exactly, leaving that
        page blank. Word decides pagination at render time, so this asserts
        the structure that causes it rather than the rendered page count, and
        a manual open in Word is still worth doing before release."""
        result = _build_docx(_make_meta(), _many_questions(5))
        paragraphs = Document(io.BytesIO(result)).paragraphs

        # The last break, not the first: the first one ends the cover sheet.
        break_index = max(
            index
            for index, paragraph in enumerate(paragraphs)
            if 'w:type="page"' in paragraph._element.xml
        )

        assert break_index > 0
        assert paragraphs[break_index - 1].text.strip(), (
            "an empty paragraph sits directly before the answer key page break"
        )


# ---------------------------------------------------------------------------
# Rich-text rendering: Instructions / Standard Rules / Academic Integrity
# Statement, in both the PDF and DOCX builders.
# ---------------------------------------------------------------------------

def _pdf_text(pdf_bytes: bytes) -> str:
    return "\n".join(page.extract_text() for page in PdfReader(io.BytesIO(pdf_bytes)).pages)


def _docx_paragraphs(docx_bytes: bytes):
    return Document(io.BytesIO(docx_bytes)).paragraphs


def _docx_all_text(docx_bytes: bytes) -> str:
    """Paragraph text plus table cell text.

    The front page's fill-in fields are laid out in tables, so a paragraph-only
    read would miss them entirely.
    """
    document = Document(io.BytesIO(docx_bytes))
    return "\n".join(
        [paragraph.text for paragraph in document.paragraphs]
        + [
            cell.text
            for table in document.tables
            for row in table.rows
            for cell in row.cells
        ]
    )


class TestFrontPage:
    """
    The exported cover page has to say what the on-screen one says.

    ExamFrontPage.jsx is what an instructor looks at and approves before
    printing, so anything the export leaves out is something nobody approved.
    Its older design showed database identifiers instead and omitted the course,
    the term, the date and every line a student writes on.
    """

    #: Every element the preview's front page shows, bar the rich-text sections
    #: (covered by TestRichTextRendering*) and the exam title. Field labels are
    #: upper-cased because the preview's are: .factLabel and .studentInfoField
    #: both carry text-transform: uppercase.
    EXPECTED = (
        "The University of British Columbia",
        "Okanagan Campus",
        "Intro to CS",
        "Winter 2026 · Section 001",
        "DATE",
        "TIME ALLOWED",
        "TOTAL MARKS",
        "FAMILY NAME",
        "FIRST NAME",
        "STUDENT NUMBER",
        "SIGNATURE",
    )

    @pytest.mark.parametrize(
        "render",
        [
            pytest.param(lambda meta, qs: _pdf_text(_build_pdf(meta, qs)), id="pdf"),
            pytest.param(lambda meta, qs: _docx_all_text(_build_docx(meta, qs)), id="docx"),
        ],
    )
    def test_carries_every_element_of_the_preview(self, render):
        text = render(_make_meta(), _make_questions())

        for element in self.EXPECTED:
            assert element in text, f"{element!r} missing from the exported front page"

        # The title carries which paper this is, the way the preview's heading
        # does, rather than a separate line below it.
        assert "Unit Test Exam — V2" in text

        # November 1, 2026 was a Sunday.
        assert "Sunday, November 1, 2026" in text
        # 50.00 reads 50, matching the preview's formatMarks.
        assert "50" in text

    @pytest.mark.parametrize(
        "render",
        [
            pytest.param(lambda meta, qs: _pdf_text(_build_pdf(meta, qs)), id="pdf"),
            pytest.param(lambda meta, qs: _docx_all_text(_build_docx(meta, qs)), id="docx"),
        ],
    )
    def test_leaves_out_database_identifiers(self, render):
        """No use to a student, and the preview never showed them."""
        text = render(
            _make_meta(variant_id=7, generation_id=3), _make_questions()
        )

        assert "Variant ID" not in text
        assert "Generation ID" not in text

    def test_docx_lays_the_facts_out_as_the_pdf_and_preview_do(self):
        """
        Label above value, three across -- a row of cells, not one run-together
        line. Asserting the shape and not just the words, because the DOCX front
        page was built as "Date: — | Time Allowed: ___ | Total Marks: 50" while
        the PDF drew a table, which is exactly the sort of drift the substring
        checks above sail straight past.
        """
        document = Document(io.BytesIO(_build_docx(_make_meta(), _make_questions())))
        rows = [
            [cell.text for cell in row.cells]
            for table in document.tables
            for row in table.rows
        ]

        assert ["DATE", "TIME ALLOWED", "TOTAL MARKS"] in rows

    def test_docx_rules_the_name_fields_separately(self):
        """
        Three rules with gaps between them, not one line across the page.

        Word draws the borders of adjacent cells as a single continuous edge, so
        the name fields' rules need empty columns of their own between them --
        the PDF's layout. Without them the three merged into one rule, which is
        what the DOCX looked like while the PDF was already right.
        """
        document = Document(io.BytesIO(_build_docx(_make_meta(), _make_questions())))
        table = next(
            table
            for table in document.tables
            if table.rows[0].cells[0].text == "FAMILY NAME"
        )

        assert [cell.text for cell in table.rows[0].cells] == [
            "FAMILY NAME", "", "FIRST NAME", "", "STUDENT NUMBER",
        ]
        ruled = [
            index
            for index, cell in enumerate(table.rows[1].cells)
            if "<w:bottom" in cell._tc.xml
        ]
        assert ruled == [0, 2, 4], "a gap column carries a rule, joining two fields"

    @pytest.mark.parametrize(
        "render",
        [
            pytest.param(lambda meta, qs: _pdf_text(_build_pdf(meta, qs)), id="pdf"),
            pytest.param(lambda meta, qs: _docx_all_text(_build_docx(meta, qs)), id="docx"),
        ],
    )
    def test_invents_no_separators_of_its_own(self, render):
        """The preview has no pipes on it, so neither exported paper may."""
        text = render(_make_meta(), _make_questions())
        front_page = text.split("Sample question text?")[0]

        assert "|" not in front_page

    def test_omits_a_course_line_it_has_no_value_for(self):
        """The original-exam export of an exam with no section, for instance."""
        meta = _make_meta(course_name=None, offering_section=None)
        text = _pdf_text(_build_pdf(meta, _make_questions()))

        assert "Intro to CS" not in text
        assert "Winter 2026" in text
        assert "Section" not in text.split("Unit Test Exam")[0]

    def test_pdf_leaves_a_fact_with_no_value_blank(self):
        """
        No dash and no rule where a value is missing: an invigilator writes Time
        Allowed in on the day, and a placeholder gets in the way of that.

        Asserted line by line rather than on the whole text, because an em dash
        legitimately appears in the title, which reads "Exam — V2".
        """
        text = _pdf_text(
            _build_pdf(_make_meta(exam_date=None, total_marks=None), _make_questions())
        )
        lines = [line.strip() for line in text.splitlines()]

        assert "DATE" in lines
        assert "TIME ALLOWED" in lines
        assert "—" not in lines
        assert not [line for line in lines if "____" in line]

    def test_docx_leaves_a_fact_with_no_value_blank(self):
        """The value row of the facts table, which is where a placeholder went."""
        document = Document(
            io.BytesIO(
                _build_docx(
                    _make_meta(exam_date=None, total_marks=None), _make_questions()
                )
            )
        )
        facts_table = next(
            table
            for table in document.tables
            if [cell.text for cell in table.rows[0].cells]
            == ["DATE", "TIME ALLOWED", "TOTAL MARKS"]
        )

        assert [cell.text for cell in facts_table.rows[1].cells] == ["", "", ""]


class TestRichTextRenderingPDF:
    def test_default_standard_rules_and_integrity_statement_render_when_uncustomized(self):
        meta = _make_meta(standard_rules=None, integrity_statement=None)
        text = _pdf_text(_build_pdf(meta, _make_questions()))

        assert "STANDARD RULES" in text
        assert "This exam paper must not be removed from the examination room." in text
        # The declaration carries no heading of its own on the preview, so
        # the exported paper gives it none either -- only its text.
        assert "Academic Integrity Statement" not in text
        assert "Academic Integrity Policy" in text

    def test_custom_standard_rules_and_integrity_statement_override_the_defaults(self):
        meta = _make_meta(
            standard_rules="<ul><li>Bring your student ID.</li></ul>",
            integrity_statement="<p>Custom pledge text.</p>",
        )
        text = _pdf_text(_build_pdf(meta, _make_questions()))

        assert "Bring your student ID." in text
        assert "Custom pledge text." in text
        assert "This exam paper must not be removed" not in text
        assert "Academic Integrity Policy" not in text

    def test_rich_instructions_content_renders(self):
        meta = _make_meta(instructions="<p>Bring a <b>calculator</b>.</p><ul><li>No talking</li></ul>")
        text = _pdf_text(_build_pdf(meta, _make_questions()))

        assert "Bring a calculator." in text
        assert "No talking" in text

    def test_no_instructions_section_when_an_instructor_wrote_none(self):
        """
        Heading and all, rather than a heading over a line saying there is
        nothing to read: that is wasted space on paper a student works through.
        Standard Rules and the Integrity Statement still render, their defaults
        being real content.
        """
        meta = _make_meta(instructions=None)
        text = _pdf_text(_build_pdf(meta, _make_questions()))

        assert "INSTRUCTIONS TO STUDENTS" not in text
        assert "STANDARD RULES" in text
        assert "Academic Integrity Policy" in text

    def test_does_not_crash_on_a_numbered_list(self):
        meta = _make_meta(instructions="<ol><li>Step one</li><li>Step two</li></ol>")
        text = _pdf_text(_build_pdf(meta, _make_questions()))

        assert "Step one" in text
        assert "Step two" in text


class TestRichTextRenderingDOCX:
    def test_bold_and_italic_runs_are_preserved(self):
        meta = _make_meta(instructions="<p>Bring a <b>calculator</b> and <i>a pen</i>.</p>")
        paragraphs = _docx_paragraphs(_build_docx(meta, _make_questions()))

        instructions_para = next(p for p in paragraphs if "calculator" in p.text)
        bold_run = next(r for r in instructions_para.runs if r.text == "calculator")
        italic_run = next(r for r in instructions_para.runs if r.text == "a pen")
        assert bold_run.bold is True
        assert italic_run.italic is True

    def test_bullet_list_items_use_the_list_bullet_style(self):
        meta = _make_meta(standard_rules="<ul><li>Rule one</li><li>Rule two</li></ul>")
        paragraphs = _docx_paragraphs(_build_docx(meta, _make_questions()))

        rule_paragraphs = [p for p in paragraphs if p.text in ("Rule one", "Rule two")]
        assert len(rule_paragraphs) == 2
        assert all(p.style.name == "List Bullet" for p in rule_paragraphs)

    def test_numbered_list_items_use_the_list_number_style(self):
        meta = _make_meta(instructions="<ol><li>Step one</li><li>Step two</li></ol>")
        paragraphs = _docx_paragraphs(_build_docx(meta, _make_questions()))

        step_paragraphs = [p for p in paragraphs if p.text in ("Step one", "Step two")]
        assert len(step_paragraphs) == 2
        assert all(p.style.name == "List Number" for p in step_paragraphs)

    def test_font_face_maps_to_a_real_docx_font_name(self):
        meta = _make_meta(instructions='<p><font face="mono">code</font></p>')
        paragraphs = _docx_paragraphs(_build_docx(meta, _make_questions()))

        code_para = next(p for p in paragraphs if p.text == "code")
        assert code_para.runs[0].font.name == "Courier New"

    def test_default_standard_rules_and_integrity_statement_render_when_uncustomized(self):
        meta = _make_meta(standard_rules=None, integrity_statement=None)
        paragraphs = _docx_paragraphs(_build_docx(meta, _make_questions()))
        text = "\n".join(p.text for p in paragraphs)

        assert "This exam paper must not be removed from the examination room." in text
        assert "Academic Integrity Policy" in text


class TestManuallyGradedQuestionExports:
    """Short answer / fill in the blank questions on an exported paper.

    Their only answer_option rows are hidden accepted answers, so the export
    queries outer-join to nothing and they arrive with no options at all. They
    must still reach the paper with somewhere to write, because an exam that
    silently drops them leaves nothing for the student to answer and nothing
    for the instructor to grade.
    """

    def test_grouping_keeps_a_question_that_has_no_displayed_options(self):
        questions = _group_question_rows(MANUAL_QUESTION_ROWS)

        assert [q["question_number"] for q in questions] == [1, 2]
        assert all(q["options"] == [] for q in questions)
        assert all(q["correct_labels"] == [] for q in questions)

    def test_grouping_carries_type_and_blank_keys(self):
        questions = _group_question_rows(MANUAL_QUESTION_ROWS)

        assert questions[0]["question_type"] == "short_answer"
        assert questions[0]["blank_keys"] == []
        assert questions[1]["question_type"] == "cloze"
        assert questions[1]["blank_keys"] == ["a", "b"]

    def test_pdf_gives_short_answer_stacked_lines_to_write_on(self):
        questions = _group_question_rows(MANUAL_QUESTION_ROWS[:1])
        text = _pdf_text(_build_pdf(_make_meta(), questions))

        assert "Name the process plants use to make sugar." in text
        assert "Answer:" in text
        # Matched on the write-in rule's own length: the front page also draws
        # ruled lines (Time Allowed, the name fields), and a bare "___" prefix
        # would count those too.
        rule_lines = [
            line for line in text.split("\n") if line.strip() == _WRITE_IN_RULE
        ]
        assert len(rule_lines) == 3

    def test_pdf_puts_every_blank_on_one_line(self):
        """Side by side, in the order the sentence above reads them."""
        questions = _group_question_rows(MANUAL_QUESTION_ROWS[1:])
        text = _pdf_text(_build_pdf(_make_meta(), questions))

        assert "Answer:" in text
        answer_line = next(line for line in text.split("\n") if "(a)" in line)
        assert "(b)" in answer_line
        assert answer_line.index("(a)") < answer_line.index("(b)")

    def test_pdf_answer_key_says_the_question_is_graded_by_hand(self):
        questions = _group_question_rows(MANUAL_QUESTION_ROWS)
        text = _pdf_text(_build_pdf(_make_meta(), questions))

        assert text.count("Graded manually") == 2

    def test_docx_gives_short_answer_a_write_in_area(self):
        questions = _group_question_rows(MANUAL_QUESTION_ROWS[:1])
        text = "\n".join(p.text for p in _docx_paragraphs(_build_docx(_make_meta(), questions)))

        assert "Answer:" in text

    def test_docx_puts_every_blank_on_one_line(self):
        questions = _group_question_rows(MANUAL_QUESTION_ROWS[1:])
        text = "\n".join(p.text for p in _docx_paragraphs(_build_docx(_make_meta(), questions)))

        assert "Answer:" in text
        answer_line = next(line for line in text.split("\n") if "(a)" in line)
        assert "(b)" in answer_line

    def test_a_choiceless_mc_question_is_not_called_hand_graded(self):
        """A multiple choice question whose options never got mapped.

        It has no choices to letter, so it still needs somewhere to write, but
        answering the key with "Graded manually" presented a broken question as
        a deliberate one and stopped the export saying anything was wrong.
        """
        rows = [
            {
                "question_number": 1,
                "question_text": "What is 1 + 1?",
                "question_type": "mc",
                "blank_keys": None,
                "option_label": None,
                "option_text": None,
                "is_correct": None,
            }
        ]
        questions = _group_question_rows(rows)
        text = _pdf_text(_build_pdf(_make_meta(), questions))

        assert "Graded manually" not in text
        # Still given a write-in area rather than exported with nothing at all.
        assert "Answer:" in text

    def test_lettered_questions_get_no_write_in_area(self):
        questions = _group_question_rows(QUESTION_ROWS)
        text = _pdf_text(_build_pdf(_make_meta(), questions))

        assert "Answer:" not in text
        assert "Answers:" not in text
        assert "Graded manually" not in text

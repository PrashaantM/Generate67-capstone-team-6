import io

from docx import Document

from app.parsers.question_respondus import parse_question_respondus
from app.parsers.respondus_binary import (
    extract_docx_text,
    extract_rtf_text,
    renumber_blocks_by_position,
)

"""
Tests for extracting plain text from .docx and .rtf so it can be fed into
the existing Respondus text-format parser, and for renumbering the parsed
blocks by question position (since line numbers from extracted text are
never meaningful to the user for these formats).
"""


def _build_docx(*lines: str) -> bytes:
    document = Document()
    for line in lines:
        document.add_paragraph(line)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


class TestExtractDocxText:
    def test_extracts_paragraph_text_in_order(self):
        content = _build_docx("1. What is 2+2?", "A. 3", "*B. 4")
        text = extract_docx_text(content)

        assert text == "1. What is 2+2?\nA. 3\n*B. 4"

    def test_extracted_text_parses_as_respondus_questions(self):
        content = _build_docx(
            "1. What is 2+2?", "A. 3", "*B. 4",
            "2. What is the capital of France?", "*A. Paris", "B. London",
        )
        text = extract_docx_text(content)
        blocks, file_errors, _ = parse_question_respondus(text.encode("utf-8"), {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload is not None
        assert blocks[1].payload is not None


class TestExtractRtfText:
    def test_strips_rtf_control_words_and_keeps_plain_text(self):
        rtf = (
            r"{\rtf1\ansi\deff0"
            r"{\fonttbl{\f0 Arial;}}"
            r"\f0\fs24 1. What is 2+2?\par "
            r"A. 3\par "
            r"*B. 4\par"
            r"}"
        )
        text = extract_rtf_text(rtf.encode("utf-8"))

        assert "1. What is 2+2?" in text
        assert "A. 3" in text
        assert "*B. 4" in text
        assert "\\par" not in text
        assert "fonttbl" not in text

    def test_extracted_text_parses_as_respondus_questions(self):
        rtf = (
            r"{\rtf1\ansi\deff0"
            r"\f0\fs24 1. What is 2+2?\par "
            r"A. 3\par "
            r"*B. 4\par"
            r"}"
        )
        text = extract_rtf_text(rtf.encode("utf-8"))
        blocks, file_errors, _ = parse_question_respondus(text.encode("utf-8"), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "What is 2+2?"


class TestRenumberBlocksByPosition:
    def test_replaces_row_with_1_based_position(self):
        content = (
            "1. What is 2+2?\nA. 3\n*B. 4\n"
            "2. Second question?\n*A. Yes\nB. No\n"
        )
        blocks, _, _ = parse_question_respondus(content.encode("utf-8"), {})
        # Line numbers from the parser would be 1 and 4 -- renumbering
        # replaces them with the blocks' 1-based position instead.
        assert [block.row for block in blocks] == [1, 4]

        renumbered = renumber_blocks_by_position(blocks)
        assert [block.row for block in renumbered] == [1, 2]
        # Payload/issues are otherwise untouched.
        assert renumbered[0].payload == blocks[0].payload
        assert renumbered[1].payload == blocks[1].payload

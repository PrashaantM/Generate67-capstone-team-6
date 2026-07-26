import io
from pathlib import Path

from docx import Document

from app.parsers.question_respondus import parse_question_respondus
from app.parsers.respondus_binary import (
    extract_docx_text,
    extract_rtf_text,
    renumber_blocks_by_position,
)

RESPONDUS_TEST_FIXTURES_DIR = Path(__file__).parent / "fixtures" / "respondus_test"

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


class TestSampleBankDocxAndRtfFixtures:
    # sample_respondus.docx/.rtf hold the same content as
    # sample_respondus.txt (see test_question_respondus_parser.py's
    # TestParseQuestionRespondusSampleBankFixtures) -- extracting +
    # parsing + renumbering them must produce the identical 8 valid
    # questions, just with `row` as a 1-based question position instead of
    # a file line number.
    def _run(self, extractor, filename):
        content = (RESPONDUS_TEST_FIXTURES_DIR / filename).read_bytes()
        text = extractor(content)
        blocks, file_errors, file_warnings = parse_question_respondus(
            text.encode("utf-8"), {}
        )
        assert file_errors == []
        assert file_warnings == []
        return renumber_blocks_by_position(blocks)

    def _assert_matches_sample_respondus(self, blocks):
        assert len(blocks) == 8
        assert [block.row for block in blocks] == list(range(1, 9))
        assert all(block.payload is not None for block in blocks)
        assert all(block.issues == [] for block in blocks)

        expected_correct_indices = [
            [1], [0], [1, 2], [1, 2, 3], [1], [1], [1], [0, 2],
        ]
        assert [block.payload.correct_option_indices for block in blocks] == (
            expected_correct_indices
        )

        # Q5's [img: ...] tag and Q6's [HTML] block must not have merged
        # the following question into them.
        assert blocks[4].payload.question_text == (
            "The interferometer, shown here Picture of an interferometer, "
            "was used by which scientist?"
        )
        assert blocks[4].warnings == ["⚠ Image skipped; replaced with alt text"]
        assert blocks[5].payload.question_text == "Which data structure uses FIFO ordering?"

    def test_sample_respondus_docx_matches_the_txt_fixture(self):
        blocks = self._run(extract_docx_text, "sample_respondus.docx")
        self._assert_matches_sample_respondus(blocks)

    def test_sample_respondus_rtf_matches_the_txt_fixture(self):
        blocks = self._run(extract_rtf_text, "sample_respondus.rtf")
        self._assert_matches_sample_respondus(blocks)

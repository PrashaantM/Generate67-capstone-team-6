import csv
import io

import pytest
from docx import Document
from pypdf import PdfReader

from app.parsers.question_aiken import parse_question_aiken
from app.parsers.question_blackboard import parse_question_blackboard
from app.parsers.question_respondus import parse_question_respondus
from app.parsers.question_respondus_csv import parse_question_respondus_csv
from app.parsers.respondus_binary import extract_docx_text, extract_rtf_text
from app.services.question_export_builders import (
    build_aiken,
    build_blackboard,
    build_printable_docx,
    build_printable_pdf,
    build_respondus_csv,
    build_respondus_docx,
    build_respondus_rtf,
    build_respondus_txt,
    classify_question,
    render_export,
)


def _mc_question(text="What is 2+2?", correct_index=1):
    options = [
        {"option_text": "3", "is_correct": correct_index == 0},
        {"option_text": "4", "is_correct": correct_index == 1},
    ]
    return {
        "question_text": text,
        "difficulty": "easy",
        "topic": None,
        "learning_outcome": None,
        "answer_options": options,
    }


def _tf_question(correct_is_true=True):
    return {
        "question_text": "The sky is blue.",
        "difficulty": "easy",
        "topic": None,
        "learning_outcome": None,
        "answer_options": [
            {"option_text": "True", "is_correct": correct_is_true},
            {"option_text": "False", "is_correct": not correct_is_true},
        ],
    }


def _ma_question():
    return {
        "question_text": "Which are primes?",
        "difficulty": "medium",
        "topic": None,
        "learning_outcome": None,
        "answer_options": [
            {"option_text": "2", "is_correct": True},
            {"option_text": "4", "is_correct": False},
            {"option_text": "5", "is_correct": True},
        ],
    }


class TestClassifyQuestion:
    def test_classifies_true_false(self):
        assert classify_question(_tf_question()) == "TF"

    def test_classifies_single_correct_as_mc(self):
        assert classify_question(_mc_question()) == "MC"

    def test_classifies_multiple_correct_as_ma(self):
        assert classify_question(_ma_question()) == "MA"

    def test_true_false_text_is_case_insensitive(self):
        question = _tf_question()
        question["answer_options"][0]["option_text"] = "TRUE"
        question["answer_options"][1]["option_text"] = "false"
        assert classify_question(question) == "TF"

    def test_two_options_not_true_false_is_mc(self):
        assert classify_question(_mc_question()) == "MC"


class TestBuildAiken:
    def test_builds_a_well_formed_block(self):
        text, skipped = build_aiken([_mc_question()])

        assert skipped == 0
        assert text == "What is 2+2?\nA. 3\nB. 4\nANSWER: B"

    def test_joins_multiple_blocks_with_a_blank_line(self):
        text, skipped = build_aiken([_mc_question(), _tf_question()])

        assert skipped == 0
        assert "\n\n" in text
        assert text.count("ANSWER:") == 2

    def test_skips_questions_with_more_than_one_correct_option(self):
        text, skipped = build_aiken([_mc_question(), _ma_question()])

        assert skipped == 1
        assert "primes" not in text

    def test_skips_all_when_every_question_has_multiple_correct_options(self):
        text, skipped = build_aiken([_ma_question()])

        assert skipped == 1
        assert text == ""

    def test_round_trips_through_the_aiken_import_parser(self):
        questions = [_mc_question(), _tf_question(correct_is_true=False)]
        text, skipped = build_aiken(questions)

        blocks, file_errors = parse_question_aiken(
            text.encode("utf-8"), difficulties={1: "easy", 2: "easy"}
        )

        assert skipped == 0
        assert file_errors == []
        assert len(blocks) == 2
        assert all(block.issues == [] for block in blocks)

        first, second = blocks
        assert first.payload.question_text == "What is 2+2?"
        assert [opt.option_text for opt in first.payload.answer_options] == ["3", "4"]
        assert first.payload.correct_option_indices == [1]

        assert second.payload.question_text == "The sky is blue."
        assert second.payload.correct_option_indices == [1]


class TestBuildBlackboard:
    def test_builds_an_mc_line(self):
        line, skipped = build_blackboard([_mc_question()])

        assert skipped == 0
        assert line == "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect"

    def test_builds_an_ma_line(self):
        line, skipped = build_blackboard([_ma_question()])

        assert skipped == 0
        assert line == "MA\tWhich are primes?\t2\tcorrect\t4\tincorrect\t5\tcorrect"

    def test_builds_a_tf_line(self):
        line, skipped = build_blackboard([_tf_question(correct_is_true=False)])

        assert skipped == 0
        assert line == "TF\tThe sky is blue.\tfalse"

    def test_joins_multiple_questions_with_newlines(self):
        text, skipped = build_blackboard([_mc_question(), _tf_question()])

        assert skipped == 0
        assert text.count("\n") == 1
        assert len(text.split("\n")) == 2

    def test_round_trips_through_the_blackboard_import_parser(self):
        questions = [_mc_question(), _ma_question(), _tf_question(correct_is_true=False)]
        text, skipped = build_blackboard(questions)

        assert skipped == 0
        blocks, file_errors = parse_question_blackboard(
            text.encode("utf-8"), difficulties={1: "easy", 2: "medium", 3: "easy"}
        )

        assert file_errors == []
        assert len(blocks) == 3
        assert all(block.issues == [] for block in blocks)

        mc_block, ma_block, tf_block = blocks
        assert mc_block.payload.correct_option_indices == [1]
        assert ma_block.payload.correct_option_indices == [0, 2]
        assert tf_block.payload.correct_option_indices == [1]


class TestBuildRespondusTxt:
    def test_builds_a_numbered_mc_block(self):
        text, skipped = build_respondus_txt([_mc_question()])

        assert skipped == 0
        assert text == "1. What is 2+2?\nA. 3\n*B. 4"

    def test_marks_every_correct_option_and_declares_mr_for_multi_answer(self):
        text, skipped = build_respondus_txt([_ma_question()])

        assert skipped == 0
        assert text.startswith("Type: MR\n1. Which are primes?")
        assert "*A. 2" in text
        assert "B. 4" in text and "*B. 4" not in text
        assert "*C. 5" in text

    def test_numbers_questions_sequentially(self):
        text, skipped = build_respondus_txt([_mc_question(), _tf_question(), _ma_question()])

        assert skipped == 0
        assert "1. What is 2+2?" in text
        assert "2. The sky is blue." in text
        assert "3. Which are primes?" in text

    def test_round_trips_through_the_respondus_txt_import_parser(self):
        questions = [_mc_question(), _tf_question(correct_is_true=False), _ma_question()]
        text, skipped = build_respondus_txt(questions)

        assert skipped == 0
        blocks, file_errors, file_warnings = parse_question_respondus(
            text.encode("utf-8"), difficulties={1: "easy", 2: "easy", 3: "medium"}
        )

        assert file_errors == []
        assert file_warnings == []
        assert len(blocks) == 3
        assert all(block.issues == [] for block in blocks)

        mc_block, tf_block, ma_block = blocks
        assert mc_block.payload.correct_option_indices == [1]
        assert tf_block.payload.correct_option_indices == [1]
        assert ma_block.payload.correct_option_indices == [0, 2]

    def test_round_trips_points_and_feedback_through_the_respondus_txt_import_parser(self):
        question = _mc_question()
        question["points"] = 2.5
        question["general_feedback_correct"] = "Yes, that's right."
        question["general_feedback_incorrect"] = "No, try again."
        question["answer_options"][1]["feedback"] = "Correct choice."

        text, skipped = build_respondus_txt([question])

        assert skipped == 0
        assert "Points: 2.5" in text

        blocks, file_errors, file_warnings = parse_question_respondus(
            text.encode("utf-8"), difficulties={1: "easy"}
        )

        assert file_errors == []
        assert file_warnings == []
        assert len(blocks) == 1
        assert blocks[0].issues == []
        payload = blocks[0].payload
        assert payload.points == 2.5
        assert payload.general_feedback_correct == "Yes, that's right."
        assert payload.general_feedback_incorrect == "No, try again."
        assert payload.answer_options[1].feedback == "Correct choice."
        assert payload.answer_options[0].feedback is None

    def test_omits_points_and_feedback_lines_when_not_set(self):
        text, skipped = build_respondus_txt([_mc_question()])

        assert skipped == 0
        assert "Points:" not in text
        assert "~" not in text
        assert "@" not in text


class TestBuildRespondusRtf:
    def test_round_trips_through_rtf_extraction_and_the_respondus_parser(self):
        questions = [_mc_question(), _ma_question()]
        rtf_bytes, skipped = build_respondus_rtf(questions)

        assert skipped == 0
        extracted = extract_rtf_text(rtf_bytes)
        blocks, file_errors, file_warnings = parse_question_respondus(
            extracted.encode("utf-8"), difficulties={1: "easy", 2: "medium"}
        )

        assert file_errors == []
        assert file_warnings == []
        assert len(blocks) == 2
        assert all(block.issues == [] for block in blocks)
        assert blocks[0].payload.correct_option_indices == [1]
        assert blocks[1].payload.correct_option_indices == [0, 2]

    def test_escapes_rtf_special_characters(self):
        question = _mc_question(text="What is {2+2}\\3?")
        rtf_bytes, skipped = build_respondus_rtf([question])

        assert skipped == 0
        assert b"\\{2+2\\}\\\\3" in rtf_bytes

    def test_round_trips_smart_quotes_and_accented_text(self):
        question = _mc_question(text="Café's “special” naïve résumé?")
        rtf_bytes, skipped = build_respondus_rtf([question])

        assert skipped == 0
        # The output must stay pure ASCII: RTF \uN escapes, not raw UTF-8/Python escapes.
        rtf_bytes.decode("ascii")
        assert "é".encode("utf-8") not in rtf_bytes
        assert b"\\u233?" in rtf_bytes  # é (e-acute)
        assert b"\\u8220?" in rtf_bytes  # “ (left double quote)
        assert b"\\u8221?" in rtf_bytes  # ” (right double quote)
        assert b"\\u239?" in rtf_bytes  # ï (i-diaeresis)

        extracted = extract_rtf_text(rtf_bytes)
        blocks, file_errors, file_warnings = parse_question_respondus(
            extracted.encode("utf-8"), difficulties={1: "easy"}
        )

        assert file_errors == []
        assert file_warnings == []
        assert len(blocks) == 1
        assert blocks[0].payload.question_text == question["question_text"]

    def test_encodes_astral_characters_as_a_surrogate_pair(self):
        # U+1F600 (\U0001f600) is above the BMP, so RTF represents it as
        # the two UTF-16 surrogate units, each as its own signed \uN escape.
        # (striprtf's reader can't recombine surrogate pairs back into a
        # single code point, so this checks the emitted bytes directly
        # rather than round-tripping through extract_rtf_text/the parser.)
        question = _mc_question(text="Emoji check: \U0001f600 works?")
        rtf_bytes, skipped = build_respondus_rtf([question])

        assert skipped == 0
        rtf_bytes.decode("ascii")
        assert b"\\u-10179?\\u-8704?" in rtf_bytes


class TestBuildRespondusDocx:
    def test_round_trips_through_docx_extraction_and_the_respondus_parser(self):
        questions = [_mc_question(), _ma_question()]
        docx_bytes, skipped = build_respondus_docx(questions)

        assert skipped == 0
        extracted = extract_docx_text(docx_bytes)
        blocks, file_errors, file_warnings = parse_question_respondus(
            extracted.encode("utf-8"), difficulties={1: "easy", 2: "medium"}
        )

        assert file_errors == []
        assert file_warnings == []
        assert len(blocks) == 2
        assert all(block.issues == [] for block in blocks)
        assert blocks[0].payload.correct_option_indices == [1]
        assert blocks[1].payload.correct_option_indices == [0, 2]


class TestBuildRespondusCsv:
    def test_writes_type_and_correct_answer_columns(self):
        csv_bytes, skipped = build_respondus_csv([_mc_question()])
        assert skipped == 0
        row = csv_bytes.decode("utf-8").strip().split(",")

        assert row[0] == "MC"
        assert row[3] == "What is 2+2?"
        assert row[4] == "B"

    def test_writes_topic_and_difficulty_columns(self):
        question = _mc_question()
        question["topic"] = "arithmetic"
        question["difficulty"] = "easy"
        csv_bytes, skipped = build_respondus_csv([question])

        assert skipped == 0
        fields = csv_bytes.decode("utf-8").strip().split(",")
        # Type,Title,Points,Wording,Correct,Choice1-10(10),Feedback1-10(10),Topic,Difficulty,Meta1-4
        assert fields[-6] == "arithmetic"
        assert fields[-5] == "easy"

    def test_round_trips_through_the_respondus_csv_import_parser(self):
        questions = [_mc_question(), _tf_question(correct_is_true=False), _ma_question()]
        csv_bytes, skipped = build_respondus_csv(questions)

        assert skipped == 0
        blocks, file_errors = parse_question_respondus_csv(
            csv_bytes, difficulties={1: "easy", 2: "easy", 3: "medium"}
        )

        assert file_errors == []
        assert len(blocks) == 3
        assert all(block.issues == [] for block in blocks)

        mc_block, tf_block, ma_block = blocks
        assert mc_block.payload.correct_option_indices == [1]
        assert tf_block.payload.correct_option_indices == [1]
        assert ma_block.payload.correct_option_indices == [0, 2]

    def test_writes_points_and_choice_feedback_columns(self):
        question = _mc_question()
        question["points"] = 5
        question["general_feedback_correct"] = "Correct!"
        question["answer_options"][0]["feedback"] = "Feedback for A"
        question["answer_options"][1]["feedback"] = "Feedback for B"
        csv_bytes, skipped = build_respondus_csv([question])

        assert skipped == 0
        fields = next(csv.reader(io.StringIO(csv_bytes.decode("utf-8"))))
        # Type,Title,Points,Wording,Correct,Choice1-10(5..14),
        # Feedback1-10(15..24),Topic,Difficulty,Meta1-4
        assert fields[2] == "5"
        assert fields[15] == "Feedback for A"
        assert fields[16] == "Feedback for B"
        assert fields[17] == ""
        # General (~/@) feedback has no column in this fixed layout -- only
        # per-choice feedback round-trips through CSV.
        assert "Correct!" not in fields

    def test_omits_points_when_not_set(self):
        csv_bytes, skipped = build_respondus_csv([_mc_question()])

        assert skipped == 0
        fields = next(csv.reader(io.StringIO(csv_bytes.decode("utf-8"))))
        assert fields[2] == ""

    def test_neutralizes_formula_like_values_to_prevent_csv_injection(self):
        question = _mc_question(text="=cmd|'/c calc'!A0")
        question["topic"] = "+HYPERLINK(\"http://evil\")"
        question["difficulty"] = "-2+3"
        question["answer_options"] = [
            {"option_text": "@SUM(A1:A9)", "is_correct": False},
            {"option_text": "4", "is_correct": True},
        ]
        csv_bytes, skipped = build_respondus_csv([question])

        assert skipped == 0
        fields = next(csv.reader(io.StringIO(csv_bytes.decode("utf-8"))))

        assert fields[3] == "'=cmd|'/c calc'!A0"
        assert fields[5] == "'@SUM(A1:A9)"
        assert fields[-6] == "'+HYPERLINK(\"http://evil\")"
        assert fields[-5] == "'-2+3"
        # Values that don't start with a formula-trigger character are untouched.
        assert fields[6] == "4"


class TestRenderExport:
    def test_aiken_included_count_excludes_skipped_questions(self):
        content, included_count = render_export(
            "aiken", "txt", [_mc_question(), _ma_question()]
        )

        assert included_count == 1
        assert b"primes" not in content

    def test_blackboard_included_count_is_the_full_question_count(self):
        content, included_count = render_export(
            "blackboard", "txt", [_mc_question(), _ma_question()]
        )

        assert included_count == 2
        assert b"primes" in content

    def test_respondus_dispatches_by_extension(self):
        questions = [_mc_question()]

        txt_content, txt_count = render_export("respondus", "txt", questions)
        csv_content, csv_count = render_export("respondus", "csv", questions)

        assert txt_count == 1
        assert csv_count == 1
        assert txt_content.startswith(b"1. What is 2+2?")
        assert csv_content.startswith(b"MC,")

    # The export router rejects these pairs before we get here, so these are
    # guards against a future caller skipping that check -- an unhandled pair
    # must fail loudly instead of falling through to another format's builder.
    def test_rejects_an_extension_respondus_does_not_support(self):
        with pytest.raises(ValueError):
            render_export("respondus", "pdf", [_mc_question()])

    def test_rejects_an_extension_printable_does_not_support(self):
        with pytest.raises(ValueError):
            render_export("printable", "txt", [_mc_question()])

    def test_rejects_an_unknown_format(self):
        with pytest.raises(ValueError):
            render_export("moodle_xml", "txt", [_mc_question()])


def _short_answer_question():
    return {
        "question_text": "Capital of France?",
        "question_type": "short_answer",
        "difficulty": "easy",
        "topic": None,
        "learning_outcome": None,
        "answer_options": [
            {
                "option_text": "Paris",
                "is_correct": True,
                "is_displayed": False,
            },
            {
                "option_text": "paris",
                "is_correct": True,
                "is_displayed": False,
            },
        ],
    }


class TestFillInExports:
    """Written answers go out through each format's own fill-in type code.

    The point of using the real codes rather than flattening to lettered
    choices is that our own parsers read them back as the same question type,
    so a bank survives an export/import round trip. Each format is checked by
    parsing its own output.
    """

    def test_aiken_still_skips_a_written_answer(self):
        """AIKEN's ANSWER: line holds one option letter and nothing else."""
        text, skipped = build_aiken([_mc_question(), _short_answer_question()])

        assert skipped == 1
        assert "Capital of France?" not in text
        assert "Paris" not in text

    def test_blackboard_writes_short_answer_as_sr(self):
        text, skipped = build_blackboard([_mc_question(), _short_answer_question()])

        assert skipped == 0
        sr_line = next(line for line in text.split("\n") if line.startswith("SR\t"))
        assert sr_line.split("\t") == ["SR", "Capital of France?", "Paris", "paris"]

    def test_blackboard_short_answer_round_trips(self):
        text, _ = build_blackboard([_short_answer_question()])

        blocks, file_errors = parse_question_blackboard(
            text.encode("utf-8"), difficulties={1: "easy"}
        )
        payload = blocks[0].payload

        assert file_errors == []

        assert blocks[0].issues == []
        assert payload.question_type == "short_answer"
        assert [answer.answer_text for answer in payload.accepted_answers] == [
            "Paris",
            "paris",
        ]

    def test_blackboard_writes_fill_in_the_blank_as_fib_plus(self):
        text, skipped = build_blackboard([_cloze_question()])

        assert skipped == 0
        assert text.startswith("FIB_PLUS\t")

    def test_blackboard_fill_in_the_blank_round_trips_with_its_blanks(self):
        """FIB_PLUS is the only code here that carries the blank keys."""
        text, _ = build_blackboard([_cloze_question()])

        blocks, file_errors = parse_question_blackboard(
            text.encode("utf-8"), difficulties={1: "medium"}
        )
        payload = blocks[0].payload

        assert file_errors == []

        assert blocks[0].issues == []
        assert payload.question_type == "cloze"
        assert {
            (answer.blank_key, answer.answer_text)
            for answer in payload.accepted_answers
        } == {("a", "Paris"), ("b", "France")}

    def test_respondus_txt_writes_short_answer_as_type_f(self):
        text, skipped = build_respondus_txt([_short_answer_question()])

        assert skipped == 0
        assert text.startswith("Type: F")
        assert "A. Paris" in text
        assert "B. paris" in text

    def test_respondus_txt_short_answer_round_trips(self):
        text, _ = build_respondus_txt([_short_answer_question()])

        blocks, file_errors, file_warnings = parse_question_respondus(
            text.encode("utf-8"), difficulties={1: "easy"}
        )
        payload = blocks[0].payload

        assert file_errors == []
        assert file_warnings == []

        assert blocks[0].issues == []
        assert payload.question_type == "short_answer"
        assert [answer.answer_text for answer in payload.accepted_answers] == [
            "Paris",
            "paris",
        ]

    def test_respondus_txt_drops_blank_keys_from_fill_in_the_blank(self):
        """The Respondus text format has no notion of which blank an answer is for.

        A fill in the blank question therefore comes back as a short answer
        accepting the same strings, rather than not coming back at all.
        """
        text, skipped = build_respondus_txt([_cloze_question()])

        assert skipped == 0
        blocks, file_errors, file_warnings = parse_question_respondus(
            text.encode("utf-8"), difficulties={1: "medium"}
        )
        payload = blocks[0].payload

        assert file_errors == []
        assert file_warnings == []

        assert blocks[0].issues == []
        assert payload.question_type == "short_answer"
        assert [answer.answer_text for answer in payload.accepted_answers] == [
            "Paris",
            "France",
        ]

    def test_respondus_csv_writes_short_answer_as_fb(self):
        content, skipped = build_respondus_csv([_short_answer_question()])

        assert skipped == 0
        row = next(csv.reader(io.StringIO(content.decode("utf-8"))))
        assert row[0] == "FB"
        assert row[3] == "Capital of France?"
        # Accepted answers live in Correct Answer; the Choice columns are for
        # lettered options, which this question type has none of.
        assert row[4] == "Paris, paris"
        assert all(cell == "" for cell in row[5:15])

    def test_respondus_csv_short_answer_round_trips(self):
        content, _ = build_respondus_csv([_short_answer_question()])

        blocks, file_errors = parse_question_respondus_csv(
            content, difficulties={1: "easy"}
        )
        payload = blocks[0].payload

        assert file_errors == []

        assert blocks[0].issues == []
        assert payload.question_type == "short_answer"
        assert [answer.answer_text for answer in payload.accepted_answers] == [
            "Paris",
            "paris",
        ]

    def test_a_written_answer_with_no_accepted_answers_is_skipped(self):
        """Nothing to compare against means nothing to write."""
        empty = {**_short_answer_question(), "answer_options": []}

        for builder in (build_blackboard, build_respondus_txt):
            text, skipped = builder([empty])
            assert skipped == 1
            assert text == ""

        content, skipped = build_respondus_csv([empty])
        assert skipped == 1
        assert content == b""


def _cloze_question():
    return {
        "question_text": "[a] is the capital of [b].",
        "question_type": "cloze",
        "difficulty": "medium",
        "topic": None,
        "learning_outcome": None,
        "answer_options": [
            {
                "option_text": "Paris",
                "is_correct": True,
                "is_displayed": False,
                "blank_key": "a",
            },
            {
                "option_text": "France",
                "is_correct": True,
                "is_displayed": False,
                "blank_key": "b",
            },
        ],
    }


class TestBuildPrintablePdf:
    def test_returns_pdf_bytes(self):
        result = build_printable_pdf([_mc_question()])
        assert result[:4] == b"%PDF"

    def test_includes_every_question_type_without_skipping(self):
        questions = [
            _mc_question(),
            _ma_question(),
            _tf_question(),
            _short_answer_question(),
            _cloze_question(),
        ]
        result = build_printable_pdf(questions)
        pages = PdfReader(io.BytesIO(result)).pages
        text = "\n".join(page.extract_text() or "" for page in pages)

        assert "What is 2+2?" in text
        assert "Which are primes?" in text
        assert "sky is blue" in text
        assert "Capital of France?" in text
        assert "capital of" in text

    def test_answer_key_is_on_a_separate_page(self):
        result = build_printable_pdf([_mc_question()])
        pages = PdfReader(io.BytesIO(result)).pages

        assert len(pages) >= 2
        assert "Answer Key" not in (pages[0].extract_text() or "")
        assert "Answer Key" in (pages[1].extract_text() or "")

    def test_short_answer_accepted_answers_hidden_until_the_answer_key(self):
        result = build_printable_pdf([_short_answer_question()])
        pages = PdfReader(io.BytesIO(result)).pages
        question_page_text = pages[0].extract_text() or ""
        answer_key_text = "\n".join(page.extract_text() or "" for page in pages[1:])

        assert "Paris" not in question_page_text
        assert "Paris" in answer_key_text

    def test_long_answer_key_value_wraps_inside_the_answer_column(self):
        # A plain string cell is drawn on a single line and runs off the page,
        # so a long short answer/cloze answer has to reach the table as a
        # Paragraph: still present in full, but broken across lines. Extracted
        # text keeps off-page runs, so presence alone would not catch this --
        # the answer must not come back as one unbroken line.
        long_answer = (
            "photosynthesis converts light energy into chemical energy stored in "
            "glucose using carbon dioxide and water while releasing oxygen"
        )
        question = _short_answer_question()
        question["answer_options"] = [
            {"option_text": long_answer, "is_correct": True, "is_displayed": False}
        ]

        result = build_printable_pdf([question])
        pages = PdfReader(io.BytesIO(result)).pages
        answer_key_text = "\n".join(page.extract_text() or "" for page in pages[1:])

        assert long_answer not in answer_key_text
        assert long_answer in " ".join(answer_key_text.split())

    def test_mc_answer_key_shows_the_correct_letter(self):
        result = build_printable_pdf([_mc_question()])  # correct option is index 1 -> B
        pages = PdfReader(io.BytesIO(result)).pages
        answer_key_text = "\n".join(page.extract_text() or "" for page in pages[1:])

        assert "B" in answer_key_text

    def test_ma_answer_key_lists_every_correct_letter(self):
        result = build_printable_pdf([_ma_question()])  # correct options are index 0, 2 -> A, C
        pages = PdfReader(io.BytesIO(result)).pages
        answer_key_text = "\n".join(page.extract_text() or "" for page in pages[1:])

        assert "A" in answer_key_text
        assert "C" in answer_key_text

    def test_includes_points_and_feedback(self):
        question = _mc_question()
        question["points"] = 5
        question["general_feedback_correct"] = "Nice work"
        question["answer_options"][0]["feedback"] = "Feedback for A"
        result = build_printable_pdf([question])
        pages = PdfReader(io.BytesIO(result)).pages
        question_page_text = pages[0].extract_text() or ""

        assert "Points: 5" in question_page_text
        assert "Nice work" in question_page_text
        assert "Feedback for A" in question_page_text

    def test_uses_given_title(self):
        result = build_printable_pdf([_mc_question()], title="Midterm Bank")
        pages = PdfReader(io.BytesIO(result)).pages
        assert "Midterm Bank" in (pages[0].extract_text() or "")

    def test_uses_given_title_as_the_pdf_document_title(self):
        # ReportLab fills in "(anonymous)" when no title is set, and that is
        # what a PDF viewer shows in its tab/window title.
        result = build_printable_pdf([_mc_question()], title="Midterm Bank")

        assert PdfReader(io.BytesIO(result)).metadata.get("/Title") == "Midterm Bank"

    def test_renders_reportlab_markup_characters_in_question_text_literally(self):
        question = _mc_question(text="Which value satisfies x < 5 && y > 2?")
        result = build_printable_pdf([question])
        text = PdfReader(io.BytesIO(result)).pages[0].extract_text() or ""

        assert "Which value satisfies x < 5 && y > 2?" in text

    def test_renders_markup_looking_option_text_literally_instead_of_as_tags(self):
        question = _mc_question()
        question["answer_options"][0]["option_text"] = "<b>literal text</b>"
        result = build_printable_pdf([question])
        text = PdfReader(io.BytesIO(result)).pages[0].extract_text() or ""

        assert "<b>literal text</b>" in text

    def test_renders_special_characters_in_feedback_and_metadata_literally(self):
        question = _mc_question()
        question["topic"] = "A & B < C"
        question["general_feedback_correct"] = "Correct: x < 5 & y > 2"
        question["answer_options"][0]["feedback"] = "<i>see notes</i>"
        result = build_printable_pdf([question])
        text = PdfReader(io.BytesIO(result)).pages[0].extract_text() or ""

        assert "A & B < C" in text
        assert "Correct: x < 5 & y > 2" in text
        assert "<i>see notes</i>" in text

    def test_renders_special_characters_in_title_literally(self):
        result = build_printable_pdf([_mc_question()], title="Algebra <101> & Beyond")
        text = PdfReader(io.BytesIO(result)).pages[0].extract_text() or ""

        assert "Algebra <101> & Beyond" in text


class TestBuildPrintableDocx:
    def test_returns_bytes(self):
        result = build_printable_docx([_mc_question()])
        assert isinstance(result, bytes)

    def test_includes_every_question_type_without_skipping(self):
        questions = [_mc_question(), _short_answer_question(), _cloze_question()]
        result = build_printable_docx(questions)
        text = extract_docx_text(result)

        assert "What is 2+2?" in text
        assert "Capital of France?" in text
        assert "capital of" in text

    def test_answer_key_appears_after_every_question(self):
        result = build_printable_docx([_mc_question(), _short_answer_question()])
        text = extract_docx_text(result)

        assert text.index("Answer Key") > text.index("Capital of France?")

    def test_short_answer_accepted_answers_only_in_the_answer_key(self):
        result = build_printable_docx([_short_answer_question()])
        text = extract_docx_text(result)
        answer_key_index = text.index("Answer Key")

        assert "Paris" not in text[:answer_key_index]
        assert "Paris" in text[answer_key_index:]

    def test_cloze_answer_key_includes_each_blank_key(self):
        result = build_printable_docx([_cloze_question()])
        text = extract_docx_text(result)
        answer_key_text = text[text.index("Answer Key"):]

        assert "a:" in answer_key_text
        assert "b:" in answer_key_text

    def test_uses_given_title(self):
        result = build_printable_docx([_mc_question()], title="Midterm Bank")
        assert "Midterm Bank" in extract_docx_text(result)

    def test_uses_given_title_as_the_document_title(self):
        result = build_printable_docx([_mc_question()], title="Midterm Bank")

        assert Document(io.BytesIO(result)).core_properties.title == "Midterm Bank"


class TestRenderExportPrintable:
    def test_dispatches_pdf(self):
        content, included_count = render_export(
            "printable", "pdf", [_mc_question(), _short_answer_question()]
        )

        assert included_count == 2
        assert content[:4] == b"%PDF"

    def test_dispatches_docx(self):
        content, included_count = render_export("printable", "docx", [_mc_question()])

        assert included_count == 1
        assert "What is 2+2?" in extract_docx_text(content)

    def test_passes_title_through(self):
        content, _ = render_export("printable", "docx", [_mc_question()], title="My Bank")
        assert "My Bank" in extract_docx_text(content)

    def test_hidden_accepted_answers_are_not_exported_as_mc_choices(self):
        # Even if question_type were missing, is_displayed=false rows must not
        # appear as lettered choices on an otherwise MC question.
        question = _mc_question()
        question["answer_options"].append(
            {
                "option_text": "secret-accepted",
                "is_correct": True,
                "is_displayed": False,
            }
        )
        text, skipped = build_blackboard([question])

        assert skipped == 0
        assert "secret-accepted" not in text

    def test_render_export_counts_a_written_answer_blackboard_can_write(self):
        content, included_count = render_export(
            "blackboard",
            "txt",
            [_mc_question(), _short_answer_question()],
        )

        assert included_count == 2
        assert b"Capital of France?" in content

    def test_render_export_excludes_a_written_answer_aiken_cannot_write(self):
        content, included_count = render_export(
            "aiken",
            "txt",
            [_mc_question(), _short_answer_question()],
        )

        assert included_count == 1
        assert b"Capital of France?" not in content

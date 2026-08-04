import csv
import io

from app.parsers.question_aiken import parse_question_aiken
from app.parsers.question_blackboard import parse_question_blackboard
from app.parsers.question_respondus import parse_question_respondus
from app.parsers.question_respondus_csv import parse_question_respondus_csv
from app.parsers.respondus_binary import extract_docx_text, extract_rtf_text
from app.services.question_export_builders import (
    build_aiken,
    build_blackboard,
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


class TestSkipShortAnswerClozeExports:
    def test_aiken_skips_short_answer(self):
        text, skipped = build_aiken([_mc_question(), _short_answer_question()])

        assert skipped == 1
        assert "Capital of France?" not in text
        assert "Paris" not in text

    def test_blackboard_skips_short_answer(self):
        text, skipped = build_blackboard([_mc_question(), _short_answer_question()])

        assert skipped == 1
        assert "Capital of France?" not in text
        assert "Paris" not in text

    def test_respondus_skips_short_answer(self):
        text, skipped = build_respondus_txt([_mc_question(), _short_answer_question()])

        assert skipped == 1
        assert "Capital of France?" not in text
        assert "Paris" not in text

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

    def test_render_export_included_count_excludes_short_answer(self):
        content, included_count = render_export(
            "blackboard",
            "txt",
            [_mc_question(), _short_answer_question()],
        )

        assert included_count == 1
        assert b"Capital of France?" not in content

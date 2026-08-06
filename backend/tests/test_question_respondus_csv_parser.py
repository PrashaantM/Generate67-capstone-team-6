import csv
import io
from pathlib import Path

from app.parsers.question_respondus_csv import parse_question_respondus_csv

RESPONDUS_TEST_FIXTURES_DIR = Path(__file__).parent / "fixtures" / "respondus_test"

"""
Tests for the Respondus CSV parser.

Columns (no header row): Type, Title/ID, Points, Question Wording,
Correct Answer, Choice 1..Choice 10, feedback columns, Topic, Difficulty
Level, Meta 1..Meta 4. Only Type through Choice 10 are ever read.

Line numbers are not meaningful for CSV, so `row` holds each record's
1-based position among all located records (blank lines excluded).

Parsing is lenient: every record that can be located is returned (valid or
not) so a full preview can be rendered, and only invalid records are
skipped at import time. The only case with nothing at all is a file with no
question record whatsoever.
"""


def _row(*fields: str) -> str:
    buffer = io.StringIO()
    csv.writer(buffer).writerow(fields)
    return buffer.getvalue()


class TestParseQuestionRespondusCsvMC:
    def test_parses_valid_mc_with_letter_answer(self):
        content = _row("MC", "", "", "What is 2+2?", "B", "3", "4").encode("utf-8")
        blocks, file_errors = parse_question_respondus_csv(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is not None
        assert block.payload.question_text == "What is 2+2?"
        assert [o.option_text for o in block.payload.answer_options] == ["3", "4"]
        assert block.payload.correct_option_indices == [1]
        assert block.source_meta["source_label"] == "Respondus"

    def test_parses_valid_mc_with_numeric_answer(self):
        content = _row("MC", "", "", "What is 2+2?", "2", "3", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload.correct_option_indices == [1]

    def test_answer_letter_is_case_insensitive(self):
        content = _row("mc", "", "", "What is 2+2?", "b", "3", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [1]

    def test_answer_not_matching_any_option_is_reported(self):
        content = _row("MC", "", "", "What is 2+2?", "Z", "3", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert "does not match any option" in blocks[0].issues[0]

    def test_missing_choice_1_is_reported(self):
        content = _row("MC", "", "", "What is 2+2?", "A").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert "Missing required field: Choice 1" in blocks[0].issues

    def test_fewer_than_two_choices_is_invalid(self):
        content = _row("MC", "", "", "What is 2+2?", "A", "3").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert "At least two answer options are required" in blocks[0].issues

    def test_gap_between_choice_columns_is_reported(self):
        content = _row("MC", "", "", "What is 2+2?", "A", "3", "", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert "contiguous" in blocks[0].issues[0]

    def test_missing_question_wording_is_reported(self):
        content = _row("MC", "", "", "", "A", "3", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert "Missing required field: Question Wording" in blocks[0].issues


class TestParseQuestionRespondusCsvTF:
    def test_parses_true_via_number(self):
        content = _row("TF", "", "", "The sky is blue.", "1").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert [o.option_text for o in blocks[0].payload.answer_options] == ["True", "False"]
        assert blocks[0].payload.correct_option_indices == [0]

    def test_parses_false_via_letter(self):
        content = _row("TF", "", "", "The sky is blue.", "B").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload.correct_option_indices == [1]

    def test_parses_the_word_true_case_insensitively(self):
        content = _row("TF", "", "", "The sky is blue.", "TRUE").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload.correct_option_indices == [0]

    def test_invalid_tf_answer_is_reported(self):
        content = _row("TF", "", "", "The sky is blue.", "maybe").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert "TF answer must be 1/A/true or 2/B/false" in blocks[0].issues

    def test_tf_does_not_require_a_choice_column(self):
        content = _row("TF", "", "", "The sky is blue.", "1").encode("utf-8")
        blocks, file_errors = parse_question_respondus_csv(content, {})

        assert file_errors == []
        assert blocks[0].payload is not None


class TestParseQuestionRespondusCsvMR:
    def test_parses_space_separated_letters(self):
        content = _row("MR", "", "", "Select all primes.", "A B", "2", "3", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_parses_comma_separated_numbers(self):
        content = _row("MR", "", "", "Select all primes.", "1,2", "2", "3", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_trailing_separator_is_acceptable(self):
        content = _row("MR", "", "", "Select all primes.", "A, B,", "2", "3", "4").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_entry_not_matching_any_option_is_reported(self):
        content = _row("MR", "", "", "Select all primes.", "A Z", "2", "3").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert "does not match any option" in blocks[0].issues[0]


def _row_full(type_code, points, question, correct, choices, feedbacks=()):
    """Builds a full-width row (Choice 1..10, Feedback 1..10 padded with
    blanks) the way build_respondus_csv writes them, so Feedback N always
    lands in its real column regardless of how few choices are given."""
    fields = [type_code, "", points, question, correct]
    fields += list(choices) + [""] * (10 - len(choices))
    fields += list(feedbacks) + [""] * (10 - len(feedbacks))
    return _row(*fields)


class TestParseQuestionRespondusCsvPointsAndFeedback:
    def test_points_column_sets_the_points_value(self):
        content = _row_full(
            "MC", "2.5", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points == 2.5

    def test_blank_points_column_leaves_points_unset(self):
        content = _row_full(
            "MC", "", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None

    def test_points_of_zero_is_accepted(self):
        content = _row_full(
            "MC", "0", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points == 0

    def test_invalid_points_value_is_warned_and_ignored_not_fatal(self):
        content = _row_full(
            "MC", "not-a-number", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None
        assert any("not a valid number" in warning for warning in blocks[0].warnings)

    def test_negative_points_value_is_warned_and_ignored(self):
        content = _row_full(
            "MC", "-1", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None
        assert any("zero or greater" in warning for warning in blocks[0].warnings)

    def test_infinite_points_value_is_warned_and_ignored_not_a_crash(self):
        # float("Infinity") doesn't raise, and inf is neither negative nor
        # unbounded by Pydantic's ge=0 -- without an explicit finite check,
        # this used to reach the database and blow up with an unhandled
        # asyncpg.NumericValueOutOfRangeError instead of a row warning.
        content = _row_full(
            "MC", "Infinity", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None
        assert any("not a valid number" in warning for warning in blocks[0].warnings)

    def test_negative_infinite_points_value_is_warned_and_ignored(self):
        content = _row_full(
            "MC", "-Infinity", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None
        assert any("not a valid number" in warning for warning in blocks[0].warnings)

    def test_nan_points_value_is_warned_and_ignored(self):
        content = _row_full(
            "MC", "nan", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None
        assert any("not a valid number" in warning for warning in blocks[0].warnings)

    def test_feedback_columns_pair_positionally_with_choices(self):
        content = _row_full(
            "MC",
            "",
            "What is 2+2?",
            "B",
            ["3", "4"],
            feedbacks=["Too low.", "Correct!"],
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        options = blocks[0].payload.answer_options
        assert options[0].option_text == "3"
        assert options[0].feedback == "Too low."
        assert options[1].option_text == "4"
        assert options[1].feedback == "Correct!"

    def test_feedback_beyond_the_choice_count_is_ignored(self):
        content = _row_full(
            "MC",
            "",
            "What is 2+2?",
            "B",
            ["3", "4"],
            feedbacks=["Too low.", "Correct!", "Unused, no matching choice"],
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert len(blocks[0].payload.answer_options) == 2

    def test_choice_without_matching_feedback_column_has_no_feedback(self):
        content = _row_full(
            "MC", "", "What is 2+2?", "B", ["3", "4"]
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert [o.feedback for o in blocks[0].payload.answer_options] == [None, None]

    def test_tf_feedback_pairs_with_true_false_by_position(self):
        content = _row_full(
            "TF",
            "",
            "The sky is blue.",
            "1",
            [],
            feedbacks=["Correct!", "Incorrect."],
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        options = blocks[0].payload.answer_options
        assert options[0].option_text == "True"
        assert options[0].feedback == "Correct!"
        assert options[1].option_text == "False"
        assert options[1].feedback == "Incorrect."

    def test_points_applies_to_fb_short_answer_too(self):
        content = _row_full(
            "FB", "1.5", "The chemical symbol for water is.", "H2O; water", []
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points == 1.5


class TestParseQuestionRespondusCsvUnsupportedTypes:
    def test_fb_parses_to_short_answer(self):
        content = _row(
            "FB", "", "", "The chemical symbol for water is.", "H2O; water"
        ).encode("utf-8")
        blocks, file_errors = parse_question_respondus_csv(content, {})

        assert file_errors == []
        assert blocks[0].issues == []
        assert blocks[0].payload.question_type == "short_answer"
        assert [a.answer_text for a in blocks[0].payload.accepted_answers] == [
            "H2O",
            "water",
        ]

    def test_fb_requires_correct_answer(self):
        content = _row("FB", "", "", "The answer is ___.", "").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert blocks[0].issues == [
            "FB requires at least one accepted answer in Correct Answer"
        ]

    def test_es_is_skipped_and_reported(self):
        content = _row("ES", "", "", "Write an essay.", "").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unsupported question type (ES)"]

    def test_unrecognized_type_is_skipped_and_reported(self):
        content = _row("MT", "", "", "Match these.", "").encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unsupported question type (MT)"]

    def test_unsupported_type_never_blocks_valid_records(self):
        content = (
            _row("MC", "", "", "What is 2+2?", "B", "3", "4")
            + _row("ES", "", "", "Write an essay.", "")
            + _row("TF", "", "", "The sky is blue.", "1")
        ).encode("utf-8")
        blocks, file_errors = parse_question_respondus_csv(content, {})

        assert file_errors == []
        assert len(blocks) == 3
        assert blocks[0].payload is not None
        assert blocks[1].payload is None
        assert blocks[2].payload is not None


class TestParseQuestionRespondusCsvFileLevel:
    def test_rejects_empty_file(self):
        blocks, file_errors = parse_question_respondus_csv(b"", {})

        assert blocks == []
        assert file_errors[0].message == "Respondus CSV file is empty"

    def test_falls_back_to_cp1252_for_a_non_utf8_file(self):
        content = _row("MC", "", "", "Café question?", "A", "Oui", "Non").encode("cp1252")

        blocks, file_errors = parse_question_respondus_csv(content, {1: "easy"})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].issues == []
        assert blocks[0].payload.question_text == "Café question?"

    def test_blank_lines_between_records_are_ignored(self):
        content = (
            _row("MC", "", "", "Q1?", "A", "x", "y")
            + "\n"
            + _row("MC", "", "", "Q2?", "B", "x", "y")
        ).encode("utf-8")
        blocks, file_errors = parse_question_respondus_csv(content, {})

        assert file_errors == []
        assert len(blocks) == 2
        assert [block.row for block in blocks] == [1, 2]

    def test_no_records_at_all_is_the_true_no_rows_case(self):
        # Every "row" here decodes to cells that are all blank once stripped,
        # so no record is ever located -- distinct from a truly empty file.
        blocks, file_errors = parse_question_respondus_csv(b",,,\n, , ,\n", {})

        assert blocks == []
        assert file_errors[0].message == "Respondus CSV file has no question rows"

    def test_whitespace_only_file_is_the_empty_file_case(self):
        blocks, file_errors = parse_question_respondus_csv(b"   \n\n  \n", {})

        assert blocks == []
        assert file_errors[0].message == "Respondus CSV file is empty"

    def test_row_holds_question_position_not_a_line_number(self):
        content = (
            _row("MC", "", "", "Q1?", "A", "x", "y")
            + "\n\n"
            + _row("MC", "", "", "Q2?", "B", "x", "y")
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {})

        assert [block.row for block in blocks] == [1, 2]

    def test_partial_file_keeps_valid_records_and_reports_the_broken_one(self):
        content = (
            _row("MC", "", "", "Q1?", "A", "x", "y")
            + _row("MC", "", "", "Broken", "A", "onlyone")
        ).encode("utf-8")
        blocks, file_errors = parse_question_respondus_csv(content, {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload is not None
        assert blocks[1].payload is None


class TestParseQuestionRespondusCsvDifficulty:
    def test_applies_a_different_difficulty_to_each_record_individually(self):
        content = (
            _row("MC", "", "", "Q1?", "A", "x", "y")
            + _row("MC", "", "", "Q2?", "B", "x", "y")
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {1: "easy", 2: "hard"})

        assert [block.payload.difficulty for block in blocks] == ["easy", "hard"]

    def test_a_record_missing_from_the_difficulties_map_defaults_to_medium(self):
        content = (
            _row("MC", "", "", "Q1?", "A", "x", "y")
            + _row("MC", "", "", "Q2?", "B", "x", "y")
        ).encode("utf-8")
        blocks, _ = parse_question_respondus_csv(content, {1: "hard"})

        assert [block.payload.difficulty for block in blocks] == ["hard", "medium"]


class TestParseQuestionRespondusCsvSampleBankFixture:
    def test_sample_respondus_csv_is_seven_valid_one_unsupported(self):
        # Columns: Type, Title/ID, Points, Question Wording, Correct
        # Answer, Choice 1... Topic/Difficulty columns (not present here)
        # are ignored regardless.
        fixture_path = RESPONDUS_TEST_FIXTURES_DIR / "sample_respondus.csv"
        blocks, file_errors = parse_question_respondus_csv(fixture_path.read_bytes(), {})

        assert file_errors == []
        assert len(blocks) == 8

        valid_indices = [i for i, block in enumerate(blocks) if block.payload is not None]
        assert valid_indices == [0, 1, 2, 3, 4, 5, 7]

        # Record 1: MC, correct answer given by letter (B).
        assert blocks[0].issues == []
        assert blocks[0].payload.correct_option_indices == [1]

        # Record 2: TF, correct answer "true".
        assert blocks[1].issues == []
        assert blocks[1].payload.correct_option_indices == [0]

        # Record 3: MR, correct answer "b,c".
        assert blocks[2].issues == []
        assert blocks[2].payload.correct_option_indices == [1, 2]

        # Record 4: MC, correct answer given by number (2).
        assert blocks[3].issues == []
        assert blocks[3].payload.correct_option_indices == [1]

        # Record 5: TF, correct answer given by letter (B -> false).
        assert blocks[4].issues == []
        assert blocks[4].payload.correct_option_indices == [1]

        # Record 6: MR, correct answer "a c" (space-separated).
        assert blocks[5].issues == []
        assert blocks[5].payload.correct_option_indices == [0, 2]

        # Record 7: ES (essay) is not a supported type.
        assert blocks[6].payload is None
        assert blocks[6].issues == ["Unsupported question type (ES)"]

        # Record 8: FB → short_answer with synonyms from Correct Answer.
        assert blocks[7].issues == []
        assert blocks[7].payload.question_type == "short_answer"
        assert [a.answer_text for a in blocks[7].payload.accepted_answers] == [
            "LIFO",
            "lifo",
        ]


class TestParseQuestionRespondusCsvUnterminatedQuote:
    def test_an_unterminated_quote_does_not_crash_and_produces_an_invalid_record(self):
        # Python's csv.reader treats an unclosed quote as extending that
        # field all the way to end-of-file rather than raising an error --
        # so an unclosed quote on one row can silently swallow every row
        # meant to come after it into a single garbled field, rather than
        # failing loudly with a clear "malformed CSV" message. Documented
        # here rather than fixed: PapaParse (the frontend's CSV engine for
        # this same format, see respondusCsvParser.js) may behave
        # differently on the same input -- see the matching frontend test.
        content = (
            'MC,,,"What is 2+2?,A,3,4\n'
            "MC,,,Second question?,A,5,6\n"
        ).encode("utf-8")

        blocks, file_errors = parse_question_respondus_csv(content, {1: "easy"})

        assert file_errors == []
        # Both rows were absorbed into the single unclosed-quote field --
        # only one record comes out, not two.
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "Missing required field: Choice 1" in blocks[0].issues

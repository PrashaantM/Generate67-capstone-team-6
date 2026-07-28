from pathlib import Path

from app.parsers.question_blackboard import parse_question_blackboard

"""
Tests for the Blackboard tab-delimited parser.

Parsing is lenient: every question line that can be located is returned
(valid or not) so a full preview can be rendered, and only invalid lines are
skipped at import time. The only case where nothing is returned at all is a
file with no question line whatsoever.
"""


def _bb(*lines: str) -> bytes:
    return ("\n".join(lines) + "\n").encode("utf-8")


BLACKBOARD_TEST_FIXTURES_DIR = Path(__file__).parent / "fixtures" / "blackboard_test"


class TestParseQuestionBlackboardMC:
    def test_parses_valid_mc_question(self):
        content = _bb("MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect")
        blocks, file_errors = parse_question_blackboard(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is not None
        assert block.payload.question_text == "What is 2+2?"
        assert [o.option_text for o in block.payload.answer_options] == ["3", "4"]
        assert block.payload.correct_option_indices == [1]
        assert block.source_meta["source_label"] == "Blackboard"

    def test_mc_with_zero_correct_is_invalid(self):
        content = _bb("MC\tQuestion?\tYes\tincorrect\tNo\tincorrect")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "MC must have exactly one option marked correct" in blocks[0].issues

    def test_mc_with_more_than_one_correct_is_invalid(self):
        content = _bb("MC\tQuestion?\tYes\tcorrect\tNo\tcorrect")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "MC must have exactly one option marked correct" in blocks[0].issues

    def test_fewer_than_two_options_is_invalid(self):
        content = _bb("MC\tQuestion?\tYes\tcorrect")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "At least two answer options are required" in blocks[0].issues

    def test_malformed_line_missing_fields(self):
        content = _bb("MC\tQuestion?")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "Malformed line: fewer fields than the type requires" in blocks[0].issues

    def test_field_that_is_neither_correct_nor_incorrect(self):
        content = _bb("MC\tQuestion?\tYes\tmaybe\tNo\tincorrect")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert any("maybe" in issue for issue in blocks[0].issues)

    def test_last_option_missing_its_marker_is_malformed(self):
        # "No" has no trailing correct/incorrect marker, leaving an odd
        # number of trailing fields.
        content = _bb("MC\tQuestion?\tYes\tcorrect\tNo")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "Malformed line: fewer fields than the type requires" in blocks[0].issues


class TestParseQuestionBlackboardMA:
    def test_parses_valid_ma_question_with_multiple_correct(self):
        content = _bb(
            "MA\tSelect all primes\t2\tcorrect\t3\tcorrect\t4\tincorrect"
        )
        blocks, file_errors = parse_question_blackboard(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is not None
        assert block.payload.correct_option_indices == [0, 1]

    def test_ma_with_zero_correct_is_invalid(self):
        content = _bb("MA\tQuestion?\tYes\tincorrect\tNo\tincorrect")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "MA must have at least two options marked correct" in blocks[0].issues

    def test_ma_with_only_one_option_is_invalid(self):
        content = _bb("MA\tQuestion?\tYes\tcorrect")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "At least two answer options are required" in blocks[0].issues


class TestParseQuestionBlackboardTF:
    def test_parses_true_answer(self):
        content = _bb("TF\tThe sky is blue.\ttrue")
        blocks, file_errors = parse_question_blackboard(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is not None
        assert [o.option_text for o in block.payload.answer_options] == ["True", "False"]
        assert block.payload.correct_option_indices == [0]

    def test_parses_false_answer_case_insensitively(self):
        content = _bb("TF\tThe sky is green.\tFALSE")
        blocks, _ = parse_question_blackboard(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [1]

    def test_answer_neither_true_nor_false_is_invalid(self):
        content = _bb("TF\tQuestion?\tmaybe")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "TF answer must be true or false" in blocks[0].issues

    def test_malformed_tf_line_missing_answer_field(self):
        content = _bb("TF\tQuestion?")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "Malformed line: fewer fields than the type requires" in blocks[0].issues


class TestParseQuestionBlackboardUnsupportedTypes:
    def test_unsupported_type_is_skipped_and_reported(self):
        content = _bb("ESS\tWrite an essay about photosynthesis.")
        blocks, file_errors = parse_question_blackboard(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unsupported question type (ESS)"]

    def test_unrecognized_type_code_is_skipped_and_reported(self):
        content = _bb("XYZ\tSomething")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unsupported question type (XYZ)"]

    def test_every_documented_unsupported_type_code_is_reported(self):
        # FIB / FIB_PLUS / SR are supported as cloze / short_answer (FR3.5).
        for type_code in ("ESS", "MAT", "ORD", "NUM", "OP"):
            content = _bb(f"{type_code}\tSome content")
            blocks, file_errors = parse_question_blackboard(content, {})

            assert file_errors == []
            assert len(blocks) == 1
            assert blocks[0].payload is None
            assert blocks[0].issues == [f"Unsupported question type ({type_code})"]

    def test_fib_without_accepted_answers_is_reported(self):
        content = _bb("FIB\tSome content")
        blocks, file_errors = parse_question_blackboard(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["FIB requires at least one accepted answer"]

    def test_type_code_alone_with_no_other_fields_is_malformed(self):
        content = _bb("MC")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "Malformed line: fewer fields than the type requires" in blocks[0].issues

    def test_missing_type_code_is_reported_as_unsupported(self):
        # A line starting with a tab has an empty first field, so there is
        # no type code to recognize at all.
        content = _bb("\tSome content")
        blocks, _ = parse_question_blackboard(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unsupported question type ()"]

    def test_unsupported_line_never_blocks_valid_lines(self):
        content = _bb(
            "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect",
            "MAT\tMatch these\tleft\tright",
            "TF\tThe sky is blue.\ttrue",
        )
        blocks, file_errors = parse_question_blackboard(content, {})

        assert file_errors == []
        assert len(blocks) == 3
        assert blocks[0].payload is not None
        assert blocks[1].payload is None
        assert blocks[1].issues == ["Unsupported question type (MAT)"]
        assert blocks[2].payload is not None


class TestParseQuestionBlackboardFileLevel:
    def test_rejects_empty_file(self):
        blocks, file_errors = parse_question_blackboard(b"", {})

        assert blocks == []
        assert file_errors[0].message == "Blackboard file is empty"

    def test_falls_back_to_cp1252_for_a_non_utf8_file(self):
        content = "MC\tCafé question?\tOui\tcorrect\tNon\tincorrect\n".encode("cp1252")

        blocks, file_errors = parse_question_blackboard(content, {1: "easy"})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].issues == []
        assert blocks[0].payload.question_text == "Café question?"

    def test_whitespace_only_file_is_the_true_no_rows_case(self):
        blocks, file_errors = parse_question_blackboard(b"   \n\n  \n", {})

        assert blocks == []
        assert file_errors[0].message == "Blackboard file is empty"

    def test_blank_line_between_records_is_not_skipped_and_is_reported_as_an_error(self):
        # Unlike AIKEN, Blackboard has no blank-line block separator -- one
        # line is always one question, so a blank line between records is
        # itself processed as a (malformed) line and reported, not ignored.
        content = "MC\tQuestion 1?\tYes\tcorrect\tNo\tincorrect\n\n\nTF\tQuestion 2?\ttrue\n"
        blocks, file_errors = parse_question_blackboard(content.encode("utf-8"), {})

        assert file_errors == []
        assert len(blocks) == 4
        assert blocks[0].payload is not None
        assert blocks[1].payload is None
        assert blocks[1].issues == ["Unsupported question type ()"]
        assert blocks[2].payload is None
        assert blocks[2].issues == ["Unsupported question type ()"]
        assert blocks[3].payload is not None

    def test_line_numbers_reflect_actual_file_position(self):
        content = "MC\tQ1?\tYes\tcorrect\tNo\tincorrect\n\nTF\tQ2?\ttrue\n"
        blocks, _ = parse_question_blackboard(content.encode("utf-8"), {})

        assert [block.row for block in blocks] == [1, 2, 3]
        assert blocks[1].issues == ["Unsupported question type ()"]

    def test_a_files_final_trailing_newline_does_not_create_a_bogus_extra_row(self):
        # A closing newline is normal file hygiene, not a blank record --
        # only blank lines that appear *within* the file should be reported.
        content = "MC\tQ1?\tYes\tcorrect\tNo\tincorrect\n"
        blocks, _ = parse_question_blackboard(content.encode("utf-8"), {})

        assert len(blocks) == 1

    def test_partial_file_keeps_valid_questions_and_reports_the_broken_one(self):
        content = (
            "MC\tQ1?\tYes\tcorrect\tNo\tincorrect\n"
            "MC\tBroken\tOnlyOneOption\tcorrect\n"
        )
        blocks, file_errors = parse_question_blackboard(content.encode("utf-8"), {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload is not None
        assert blocks[1].payload is None


class TestParseQuestionBlackboardDifficulty:
    # Mirrors app.parsers.question_aiken's difficulty handling: the caller
    # (the shared import preview UI) resolves one difficulty per located
    # question ahead of time and passes it in, keyed by 1-based position
    # among all located lines -- not the raw file line number, since blank
    # lines are skipped and would otherwise leave numbering gaps.
    def test_applies_a_different_difficulty_to_each_question_individually(self):
        content = _bb(
            "MC\tQ1?\tYes\tcorrect\tNo\tincorrect",
            "TF\tQ2?\ttrue",
        )
        blocks, _ = parse_question_blackboard(content, {1: "easy", 2: "hard"})

        assert [block.payload.difficulty for block in blocks] == ["easy", "hard"]

    def test_a_question_missing_from_the_difficulties_map_defaults_to_medium(self):
        content = _bb(
            "MC\tQ1?\tYes\tcorrect\tNo\tincorrect",
            "TF\tQ2?\ttrue",
        )
        blocks, _ = parse_question_blackboard(content, {1: "hard"})

        assert [block.payload.difficulty for block in blocks] == ["hard", "medium"]

    def test_difficulty_is_keyed_by_line_number_unaffected_by_blank_or_unsupported_lines(self):
        # Every file line -- blank or unsupported-type included -- occupies
        # its own line number, so a valid question's difficulty must be
        # looked up by its own line, never shifted by other lines before it.
        content = (
            "MC\tQ1?\tYes\tcorrect\tNo\tincorrect\n"
            "\n"
            "ESS\tWrite an essay.\n"
            "TF\tQ2?\ttrue\n"
        )
        blocks, _ = parse_question_blackboard(content.encode("utf-8"), {1: "easy", 4: "hard"})

        mc_block, blank_block, ess_block, tf_block = blocks
        assert mc_block.payload.difficulty == "easy"
        assert blank_block.payload is None  # blank line, no difficulty to check
        assert ess_block.payload is None  # unsupported type, no difficulty to check
        assert tf_block.payload.difficulty == "hard"


class TestParseQuestionBlackboardSampleBankFixtures:
    def test_sample_bank_blackboard_is_ten_valid_questions(self):
        # Every line is a well-formed "type code <TAB> ..." record -- all
        # ten must import cleanly. MC x5 / MA x2 / TF x3, including two MA
        # questions with more than one correct option.
        fixture_path = BLACKBOARD_TEST_FIXTURES_DIR / "sample_bank_blackboard.txt"
        blocks, file_errors = parse_question_blackboard(fixture_path.read_bytes(), {})

        assert file_errors == []
        assert len(blocks) == 10
        assert all(block.payload is not None for block in blocks)
        assert all(block.issues == [] for block in blocks)

        # Question 4 (MA): GET/PUT/DELETE correct, FETCH incorrect.
        assert blocks[3].payload.correct_option_indices == [0, 1, 3]
        # Question 7 (MA): Merge Sort/Quick Sort/Bubble Sort correct,
        # Binary Search incorrect.
        assert blocks[6].payload.correct_option_indices == [0, 2, 3]

    def test_sample_bank_blackboard_broken_is_twenty_lines_three_valid(self):
        fixture_path = BLACKBOARD_TEST_FIXTURES_DIR / "sample_bank_blackboard_broken.txt"
        blocks, file_errors = parse_question_blackboard(fixture_path.read_bytes(), {})

        assert file_errors == []
        assert len(blocks) == 20

        # Line 1 (MC) + line 12 (FIB → cloze, FR3.5) + line 20 (TF) are valid.
        valid_indices = [i for i, block in enumerate(blocks) if block.payload is not None]
        assert valid_indices == [0, 11, 19]

        # Line 1: normal MC, valid.
        assert blocks[0].issues == []

        # Line 2: MC with two options marked correct (Stack and Deque).
        assert blocks[1].payload is None
        assert blocks[1].issues == ["MC must have exactly one option marked correct"]

        # Line 3: MC with no option marked correct.
        assert blocks[2].payload is None
        assert blocks[2].issues == ["MC must have exactly one option marked correct"]

        # Line 4: MC with only one option.
        assert blocks[3].payload is None
        assert "At least two answer options are required" in blocks[3].issues

        # Line 5: MA with no option marked correct.
        assert blocks[4].payload is None
        assert blocks[4].issues == ["MA must have at least two options marked correct"]

        # Line 6: MA with only one option.
        assert blocks[5].payload is None
        assert "At least two answer options are required" in blocks[5].issues

        # Line 7: a marker that is neither "correct" nor "incorrect" ("wrong").
        assert blocks[6].payload is None
        assert any("wrong" in issue for issue in blocks[6].issues)

        # Line 8: TF answer is "maybe".
        assert blocks[7].payload is None
        assert blocks[7].issues == ["TF answer must be true or false"]

        # Line 9: TF with no answer field at all.
        assert blocks[8].payload is None
        assert "Malformed line: fewer fields than the type requires" in blocks[8].issues

        # Line 10: MC whose last option has no correct/incorrect marker.
        assert blocks[9].payload is None
        assert "Malformed line: fewer fields than the type requires" in blocks[9].issues

        # Line 11: ESS remains unsupported.
        assert blocks[10].payload is None
        assert blocks[10].issues == ["Unsupported question type (ESS)"]

        # Line 12: FIB is supported as cloze with accepted-answer synonyms.
        assert blocks[11].issues == []
        assert blocks[11].payload.question_type == "cloze"
        assert [a.answer_text for a in blocks[11].payload.accepted_answers] == [
            "LIFO",
            "lifo",
            "Last In First Out",
        ]

        # Lines 13-17: remaining unsupported / unrecognized type codes.
        for index, type_code in (
            (12, "MAT"),
            (13, "ORD"),
            (14, "NUM"),
            (15, "OP"),
            (16, "XYZ"),
        ):
            assert blocks[index].payload is None
            assert blocks[index].issues == [f"Unsupported question type ({type_code})"]

        # Lines 18-19: a question meant to read "MC <TAB> Which planet is
        # closest to the sun? <TAB> Mercury <TAB> correct <TAB> ..." got
        # split across two lines by a stray newline after "MC". Blackboard
        # has no continuation/merging between lines -- each is parsed
        # independently, so this becomes two malformed/unsupported rows,
        # not one valid question.
        assert blocks[17].payload is None  # line 18: "MC" alone, no fields
        assert "Malformed line: fewer fields than the type requires" in blocks[17].issues
        assert blocks[18].payload is None  # line 19: no type code at all
        assert blocks[18].issues == [
            "Unsupported question type (WHICH PLANET IS CLOSEST TO THE SUN?)"
        ]

        # Line 20: normal TF, valid.
        assert blocks[19].issues == []

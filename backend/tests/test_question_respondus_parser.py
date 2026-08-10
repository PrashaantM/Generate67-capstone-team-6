from pathlib import Path

from app.parsers.question_respondus import parse_question_respondus

"""
Tests for the Respondus standard text-format parser (MC and TF only).

Parsing is lenient: every question that can be located is returned (valid
or not) so a full preview can be rendered, and only invalid questions are
skipped at import time. The only case where nothing is returned at all is a
file with no question whatsoever.
"""


def _rd(*lines: str) -> bytes:
    return ("\n".join(lines) + "\n").encode("utf-8")


RESPONDUS_TEST_FIXTURES_DIR = Path(__file__).parent / "fixtures" / "respondus_test"


class TestParseQuestionRespondusMC:
    def test_parses_valid_mc_question_with_inline_star(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is not None
        assert block.payload.question_text == "What is 2+2?"
        assert [o.option_text for o in block.payload.answer_options] == ["3", "4"]
        assert block.payload.correct_option_indices == [1]
        assert block.source_meta["source_label"] == "Respondus"

    def test_parses_valid_mc_question_with_parenthesis_style(self):
        content = _rd(
            "1) What is 2+2?",
            "A) 3",
            "*B) 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [1]

    def test_no_star_and_no_answers_list_defaults_to_choice_a(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0]
        assert blocks[0].warnings == ["No correct answer indicated; defaulted to A"]

    def test_multiple_stars_without_mr_declaration_is_an_error(self):
        content = _rd(
            "1. What is 2+2?",
            "*A. 3",
            "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is None
        assert any("Multiple correct answers" in issue for issue in blocks[0].issues)

    def test_fewer_than_two_options_is_invalid(self):
        content = _rd("1. What is 2+2?", "*A. 4")
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is None
        assert "At least two answer options are required" in blocks[0].issues

    def test_two_questions_are_parsed_independently(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
            "2. What is the capital of France?",
            "*A. Paris",
            "B. London",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload.question_text == "What is 2+2?"
        assert blocks[1].payload.question_text == "What is the capital of France?"
        assert blocks[1].payload.correct_option_indices == [0]


class TestParseQuestionRespondusTF:
    def test_true_first_is_recognized_as_tf(self):
        content = _rd(
            "1. The sky is blue.",
            "*A. True",
            "B. False",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert [o.option_text for o in blocks[0].payload.answer_options] == ["True", "False"]
        assert blocks[0].payload.correct_option_indices == [0]

    def test_false_listed_first_is_treated_as_mc_not_tf(self):
        # Per Respondus behavior: False before True means this is an
        # ordinary MC question with those two choices, not a TF question.
        content = _rd(
            "1. The sky is blue.",
            "A. False",
            "*B. True",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert [o.option_text for o in blocks[0].payload.answer_options] == ["False", "True"]
        assert blocks[0].payload.correct_option_indices == [1]

    def test_t_and_f_abbreviations_are_recognized_as_tf(self):
        content = _rd(
            "1. The sky is blue.",
            "*A. T",
            "B. F",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert [o.option_text for o in blocks[0].payload.answer_options] == [
            "True",
            "False",
        ]
        assert blocks[0].payload.question_type == "tf"
        assert blocks[0].payload.correct_option_indices == [0]


class TestParseQuestionRespondusMR:
    def test_type_mr_allows_multiple_starred_choices(self):
        content = _rd(
            "Type: MR",
            "1. Select all primes.",
            "*A. 2",
            "*B. 3",
            "C. 4",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is not None
        assert block.payload.question_text == "Select all primes."
        assert block.payload.correct_option_indices == [0, 1]

    def test_type_ma_is_a_synonym_for_mr(self):
        content = _rd(
            "Type: MA",
            "1. Select all primes.",
            "*A. 2",
            "*B. 3",
            "C. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_with_a_single_starred_choice_is_invalid(self):
        content = _rd(
            "Type: MR",
            "1. Select the prime.",
            "*A. 2",
            "B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is None
        assert "Type: MR requires at least two correct answers" in blocks[0].issues

    def test_mr_with_no_stars_and_no_answers_list_is_invalid(self):
        content = _rd(
            "Type: MR",
            "1. Select all primes.",
            "A. 2",
            "B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is None
        assert "Type: MR requires at least two correct answers" in blocks[0].issues

    def test_mr_answers_list_accepts_space_separated_letters(self):
        content = _rd(
            "Type: MR",
            "1. Select all primes.",
            "A. 2",
            "B. 3",
            "C. 4",
            "Answers:",
            "1. A B",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_answers_list_accepts_comma_separated_letters_with_space(self):
        content = _rd(
            "Type: MR",
            "1. Select all primes.",
            "A. 2",
            "B. 3",
            "C. 4",
            "Answers:",
            "1. A, B",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_answers_list_accepts_comma_separated_letters_without_space(self):
        content = _rd(
            "Type: MR",
            "1. Select all primes.",
            "A. 2",
            "B. 3",
            "C. 4",
            "Answers:",
            "1. A,B",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_answers_list_entry_not_matching_any_option_is_reported(self):
        content = _rd(
            "Type: MR",
            "1. Select all primes.",
            "A. 2",
            "B. 3",
            "Answers:",
            "1. A Z",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is None
        assert "does not match any option" in blocks[0].issues[0]


class TestParseQuestionRespondusAnswersList:
    def test_correct_answer_taken_from_trailing_answers_list(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "B. 4",
            "2. What is the capital of France?",
            "A. Paris",
            "B. London",
            "Answers:",
            "1. B",
            "2. A",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload.correct_option_indices == [1]
        assert blocks[1].payload.correct_option_indices == [0]

    def test_tf_answer_list_accepts_true_t_and_a_synonyms(self):
        content = _rd(
            "1. The sky is blue.",
            "A. True",
            "B. False",
            "Answers:",
            "1. T",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0]

    def test_tf_answer_list_accepts_false_f_and_b_synonyms(self):
        content = _rd(
            "1. The sky is blue.",
            "A. True",
            "B. False",
            "Answers:",
            "1. B",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [1]

    def test_blank_line_ends_the_answers_list(self):
        content = (
            "1. What is 2+2?\n"
            "A. 3\n"
            "B. 4\n"
            "Answers:\n"
            "1. B\n"
            "\n"
            "2. A\n"
        )
        blocks, _, _ = parse_question_respondus(content.encode("utf-8"), {})

        # Only one question was ever located (the "2. A" after the blank
        # line is part of the ignored trailing text, not a new question).
        assert len(blocks) == 1
        assert blocks[0].payload.correct_option_indices == [1]

    def test_text_after_the_answers_list_is_ignored(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "B. 4",
            "Answers:",
            "1. B",
            "Some trailing commentary that is not part of the list.",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload.correct_option_indices == [1]

    def test_answer_not_matching_any_option_is_reported(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "B. 4",
            "Answers:",
            "1. Z",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is None
        assert "does not match any option" in blocks[0].issues[0]

    def test_inline_star_takes_precedence_over_answers_list(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
            "Answers:",
            "1. A",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload.correct_option_indices == [1]

    def test_answers_list_entries_may_appear_out_of_question_number_order(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "2. Q2?", "A. 3", "B. 4",
            "Answers:",
            "2. A",
            "1. B",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert file_warnings == []
        assert blocks[0].payload.correct_option_indices == [1]
        assert blocks[1].payload.correct_option_indices == [0]

    def test_a_numbered_entry_with_no_answer_text_is_silently_ignored_when_nothing_follows(self):
        # "1. " looks almost like a valid entry, but _ANSWERS_ENTRY_RE
        # requires something after the number once the line is stripped --
        # there's nothing left, so it never matches and is treated as an
        # unrecognized line like any other.
        content = _rd(
            "1. What is 2+2?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
            "2. ",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert file_warnings == []
        assert blocks[0].payload.correct_option_indices == [1]

    def test_a_numbered_entry_with_no_answer_text_interrupting_real_entries_is_warned(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "2. Q2?", "A. 3", "B. 4",
            "Answers:",
            "1. ",
            "2. A",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(file_warnings) == 1
        assert "Unrecognized line" in file_warnings[0].message

        assert blocks[0].payload.correct_option_indices == [0]
        assert blocks[0].warnings == ["No correct answer indicated; defaulted to A"]
        assert blocks[1].payload.correct_option_indices == [0]
        assert blocks[1].warnings == ["No correct answer indicated; defaulted to A"]

    def test_mr_answers_list_entry_with_only_commas_is_invalid(self):
        content = _rd(
            "Type: MR",
            "1. Which are primes?", "A. 2", "B. 4", "C. 5",
            "Answers:",
            "1. ,",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert file_warnings == []
        assert blocks[0].payload is None
        assert "Type: MR requires at least two correct answers" in blocks[0].issues

    def test_type_mr_takes_priority_over_true_false_inference(self):
        content = _rd(
            "Type: MR",
            "1. Which are true?", "*A. True", "*B. False",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert blocks[0].payload is not None
        # Declared MR, not inferred TF -- both stars are accepted rather
        # than rejected as "multiple correct answers on a non-MR question".
        assert blocks[0].issues == []
        assert blocks[0].payload.correct_option_indices == [0, 1]


class TestParseQuestionRespondusDiscardedContent:
    def test_title_line_is_discarded(self):
        content = _rd(
            "1. What is 2+2?",
            "Title: Basic Math",
            "A. 3",
            "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "What is 2+2?"

    def test_feedback_lines_without_a_space_after_the_symbol_are_not_captured(self):
        # Per the Respondus format, ~/@ need at least one space before the
        # feedback text to count -- without one, the line is still stripped
        # out of the question content but contributes no feedback text.
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "~Nope, try again.",
            "*B. 4",
            "@Good job!",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert [o.option_text for o in blocks[0].payload.answer_options] == ["3", "4"]
        assert blocks[0].payload.general_feedback_correct is None
        assert blocks[0].payload.general_feedback_incorrect is None
        assert blocks[0].payload.answer_options[0].feedback is None
        assert blocks[0].payload.answer_options[1].feedback is None

    def test_img_tag_without_alt_is_removed_and_warns(self):
        content = _rd(
            '1. Look at [img: "diagram.jpg"] and answer.',
            "A. 3",
            "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "Look at  and answer."
        assert blocks[0].warnings == ["⚠ Image skipped"]

    def test_img_tag_with_alt_is_replaced_by_alt_text_and_warns(self):
        content = _rd(
            '1. Look at [img: "diagram.jpg" "A labeled diagram"] and answer.',
            "A. 3",
            "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "Look at A labeled diagram and answer."
        assert blocks[0].warnings == ["⚠ Image skipped; replaced with alt text"]

    def test_html_block_text_is_extracted_without_shifting_line_numbers(self):
        content = (
            "1. What is 2+2?\n"
            "[HTML]\n"
            "<b>bold</b>\n"
            "[/HTML]\n"
            "A. 3\n"
            "*B. 4\n"
            "2. Second question?\n"
            "*A. Yes\n"
            "B. No\n"
        )
        blocks, file_errors, _ = parse_question_respondus(content.encode("utf-8"), {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "What is 2+2? bold"
        assert blocks[1].payload is not None
        assert blocks[1].row == 7

    def test_inline_html_tags_around_question_wording_are_stripped(self):
        content = (
            "6) [HTML] <b>Which</b> data structure uses FIFO ordering? [/HTML]\n"
            "a. Stack\n"
            "*b. Queue\n"
            "c. Hash Table\n"
        )
        blocks, file_errors, _ = parse_question_respondus(content.encode("utf-8"), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].issues == []
        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "Which data structure uses FIFO ordering?"
        assert [o.option_text for o in blocks[0].payload.answer_options] == [
            "Stack", "Queue", "Hash Table",
        ]


class TestParseQuestionRespondusFeedbackAndPoints:
    def test_general_feedback_before_options_is_captured(self):
        content = _rd(
            "3) Who determined the exact speed of light?",
            "~ Yes. Albert Michelson won the Nobel Prize for Physics.",
            "@ No. The correct answer is Albert Michelson.",
            "a. Albert Einstein",
            "*b. Albert Michelson",
            "c. Thomas Edison",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.general_feedback_correct == (
            "Yes. Albert Michelson won the Nobel Prize for Physics."
        )
        assert blocks[0].payload.general_feedback_incorrect == (
            "No. The correct answer is Albert Michelson."
        )

    def test_multiple_general_feedback_lines_of_the_same_kind_are_joined(self):
        content = _rd(
            "1. What is 2+2?",
            "~ Correct.",
            "~ Well done.",
            "A. 3",
            "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.general_feedback_correct == "Correct. Well done."

    def test_per_option_feedback_attaches_to_the_choice_it_follows(self):
        content = _rd(
            "Type: MR",
            "3) Which of the following are sorting algorithms?",
            "a. Binary Search",
            "@ No. Binary search is a search algorithm.",
            "*b. Merge Sort",
            "@ Yes.",
            "*c. Quick Sort",
            "d. Hash Table",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        feedback_by_text = {
            option.option_text: option.feedback
            for option in blocks[0].payload.answer_options
        }
        assert feedback_by_text["Binary Search"] == "No. Binary search is a search algorithm."
        assert feedback_by_text["Merge Sort"] == "Yes."
        assert feedback_by_text["Quick Sort"] is None
        assert feedback_by_text["Hash Table"] is None

    def test_per_option_feedback_only_supports_at_symbol_not_tilde(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "~ This would be an odd note here.",
            "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.answer_options[0].feedback is None

    def test_tf_question_keeps_per_option_feedback_on_canonicalized_choices(self):
        content = _rd(
            "1. The sky is blue.",
            "*A. True",
            "@ Correct, the sky appears blue.",
            "B. False",
            "@ Incorrect, try again.",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.question_type == "tf"
        assert blocks[0].payload.answer_options[0].feedback == "Correct, the sky appears blue."
        assert blocks[0].payload.answer_options[1].feedback == "Incorrect, try again."

    def test_points_applies_to_the_question_it_precedes_and_every_question_after(self):
        content = _rd(
            "Points: 2.5",
            "3. Who determined the exact speed of light?",
            "A. Albert Einstein",
            "*B. Albert Michelson",
            "4. Who determined the exact speed of sound?",
            "A. Isaac Newton",
            "*B. Robert Boyle",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points == 2.5
        assert blocks[1].payload is not None
        assert blocks[1].payload.points == 2.5

    def test_a_new_points_line_changes_the_value_for_later_questions_only(self):
        content = _rd(
            "Points: 1",
            "1. First question?",
            "A. a",
            "*B. b",
            "Points: 5",
            "2. Second question?",
            "A. a",
            "*B. b",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points == 1
        assert blocks[1].payload is not None
        assert blocks[1].payload.points == 5

    def test_question_with_no_points_line_has_no_points_value(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None

    def test_points_zero_is_a_valid_ungraded_question_not_a_validation_error(self):
        content = _rd(
            "Points: 0",
            "1. This is an ungraded practice question?",
            "A. a",
            "*B. b",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points == 0
        assert blocks[0].issues == []

    def test_malformed_points_line_is_warned_and_does_not_set_a_value(self):
        content = _rd(
            "Points: not-a-number",
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
        )
        blocks, _, file_warnings = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.points is None
        assert any(
            "no valid numeric value" in warning.message for warning in file_warnings
        )

    def test_type_f_question_ignores_feedback_but_keeps_points(self):
        content = _rd(
            "Points: 3",
            "Type: F",
            "1. The capital of France is ___.",
            "~ This would not apply here.",
            "a. Paris",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.question_type == "short_answer"
        assert blocks[0].payload.points == 3
        assert blocks[0].payload.general_feedback_correct is None


class TestParseQuestionRespondusUnsupportedTypes:
    def test_declared_type_not_yet_supported_is_skipped_and_reported(self):
        content = _rd(
            "Type: MT",
            "1. Match these.",
            "A. left",
            "B. right",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unsupported question type (MT)"]

    def test_unsupported_type_never_blocks_valid_questions(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
            "Type: ES",
            "2. Write an essay.",
            "3. What is the capital of France?",
            "*A. Paris",
            "B. London",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 3
        assert blocks[0].payload is not None
        assert blocks[1].payload is None
        assert blocks[1].issues == ["Unsupported question type (ES)"]
        assert blocks[2].payload is not None


class TestParseQuestionRespondusFileLevel:
    def test_rejects_empty_file(self):
        blocks, file_errors, _ = parse_question_respondus(b"", {})

        assert blocks == []
        assert file_errors[0].message == "Respondus file is empty"

    def test_falls_back_to_cp1252_for_a_non_utf8_file(self):
        content = "1. Café question?\nA. Oui\n*B. Non\n".encode("cp1252")

        blocks, file_errors, _file_warnings = parse_question_respondus(content, {1: "easy"})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].issues == []
        assert blocks[0].payload.question_text == "Café question?"

    def test_whitespace_only_file_is_the_true_no_rows_case(self):
        blocks, file_errors, _ = parse_question_respondus(b"   \n\n  \n", {})

        assert blocks == []
        assert file_errors[0].message == "Respondus file is empty"

    def test_prose_with_no_numbered_question_is_the_true_no_rows_case(self):
        blocks, file_errors, _ = parse_question_respondus(
            b"just some prose\nwith no numbered question\n", {}
        )

        assert blocks == []
        assert file_errors[0].message == "Respondus file has no question rows"

    def test_line_numbers_reflect_actual_file_position(self):
        content = (
            "1. What is 2+2?\n"
            "A. 3\n"
            "*B. 4\n"
            "2. Second question?\n"
            "*A. Yes\n"
            "B. No\n"
        )
        blocks, _, _ = parse_question_respondus(content.encode("utf-8"), {})

        assert [block.row for block in blocks] == [1, 4]

    def test_partial_file_keeps_valid_questions_and_reports_the_broken_one(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
            "2. Broken question",
            "*A. only one option",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload is not None
        assert blocks[1].payload is None


class TestParseQuestionRespondusDifficulty:
    def test_applies_a_different_difficulty_to_each_question_individually(self):
        content = _rd(
            "1. Q1?",
            "*A. x",
            "B. y",
            "2. Q2?",
            "*A. x",
            "B. y",
        )
        blocks, _, _ = parse_question_respondus(content, {1: "easy", 2: "hard"})

        assert [block.payload.difficulty for block in blocks] == ["easy", "hard"]

    def test_a_question_missing_from_the_difficulties_map_defaults_to_medium(self):
        content = _rd(
            "1. Q1?",
            "*A. x",
            "B. y",
            "2. Q2?",
            "*A. x",
            "B. y",
        )
        blocks, _, _ = parse_question_respondus(content, {1: "hard"})

        assert [block.payload.difficulty for block in blocks] == ["hard", "medium"]


class TestParseQuestionRespondusNoAnswerWarning:
    def test_star_marked_answer_produces_no_warning(self):
        content = _rd("1. What is 2+2?", "A. 3", "*B. 4")
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].warnings == []

    def test_answers_list_entry_produces_no_warning(self):
        content = _rd(
            "1. What is 2+2?", "A. 3", "B. 4",
            "Answers:", "1. B",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].warnings == []

    def test_tf_question_with_no_answer_indicated_is_warned_and_still_importable(self):
        content = _rd("1. The sky is blue.", "A. True", "B. False")
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0]
        assert blocks[0].warnings == ["No correct answer indicated; defaulted to A"]

    def test_warning_does_not_affect_a_different_question_in_the_same_file(self):
        content = _rd(
            "1. Warned question?", "A. 3", "B. 4",
            "2. Answered question?", "A. 3", "*B. 4",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].warnings == ["No correct answer indicated; defaulted to A"]
        assert blocks[1].warnings == []


class TestParseQuestionRespondusMissingQuestionNumber:
    def test_stray_line_followed_by_options_after_the_current_question_already_has_its_own_is_a_new_question(self):
        # "Stray line" here has no number, so it starts a new question that
        # is missing one -- its options must never merge into question 1's.
        content = _rd(
            "1. First question?",
            "A. 3",
            "*B. 4",
            "Stray line with no number",
            "A. left",
            "*B. right",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 2

        first = blocks[0]
        assert first.payload is not None
        assert [o.option_text for o in first.payload.answer_options] == ["3", "4"]

        second = blocks[1]
        assert second.payload is None
        assert second.issues == ["Missing question number"]

    def test_missing_question_number_question_never_absorbs_into_duplicate_label_errors(self):
        # Before the fix, the stray line's options were merged into question
        # 1, producing spurious "Duplicate answer option label" errors on a
        # question that was otherwise perfectly valid.
        content = _rd(
            "1. First question?",
            "A. 3",
            "*B. 4",
            "Second question stem with no number",
            "*A. left",
            "B. right",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert "Duplicate answer option label" not in blocks[0].issues

    def test_stray_line_not_followed_by_options_stays_unexpected_content_on_the_current_question(self):
        # No option lines follow -- this must NOT be treated as a new
        # question, preserving the pre-existing "unexpected content" report.
        content = _rd(
            "1. First question?",
            "A. 3",
            "*B. 4",
            "Some trailing note with no following options",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert any("Unexpected content" in issue for issue in blocks[0].issues)

    def test_stray_line_before_any_option_is_still_ordinary_question_text(self):
        # Multi-line question text (before options begin) must be unaffected
        # -- only a stray line AFTER options have already started triggers
        # the missing-question-number split.
        content = _rd(
            "1. First line of the question",
            "continues on a second line",
            "A. 3",
            "*B. 4",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "First line of the question continues on a second line"


class TestParseQuestionRespondusBlankLineInAnswersList:
    def test_blank_line_in_answers_list_is_reported_as_a_file_warning(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "2. Q2?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
            "",
            "2. A",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(file_warnings) == 1
        assert file_warnings[0].row == 9
        assert "Blank line" in file_warnings[0].message
        assert "were not read" in file_warnings[0].message

    def test_entries_after_the_blank_line_are_not_read_matching_the_reported_behavior(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "2. Q2?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
            "",
            "2. A",
        )
        blocks, _, _ = parse_question_respondus(content, {})

        # Question 1's answer was read before the blank line.
        assert blocks[0].payload.correct_option_indices == [1]
        # Question 2's entry came after the blank line, so it was never
        # read -- the question still imports, defaulted to A, with a
        # warning (not the blank-line notice, which is file-level).
        assert blocks[1].payload is not None
        assert blocks[1].payload.correct_option_indices == [0]
        assert blocks[1].warnings == ["No correct answer indicated; defaulted to A"]

    def test_no_blank_line_produces_no_file_warning(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
        )
        _, _, file_warnings = parse_question_respondus(content, {})

        assert file_warnings == []


class TestParseQuestionRespondusUnrecognizedLineInAnswersList:
    def test_a_stray_non_blank_line_that_interrupts_real_entries_is_warned(self):
        # Unlike a genuine trailing-notes line (see
        # test_text_after_the_answers_list_is_ignored), "2. A" is a real
        # entry sitting after the stray line -- silently dropping it would
        # be indistinguishable from the answer simply being missing, so
        # this must be warned same as a blank line, not silently ignored.
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "2. Q2?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
            "not a valid entry",
            "2. A",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(file_warnings) == 1
        assert file_warnings[0].row == 9
        assert "Unrecognized line" in file_warnings[0].message
        assert "were not read" in file_warnings[0].message

        # Question 1's answer was read before the stray line.
        assert blocks[0].payload.correct_option_indices == [1]
        # Question 2's entry came after the stray line, so it was never
        # read -- still imports, defaulted to A, with a warning.
        assert blocks[1].payload is not None
        assert blocks[1].payload.correct_option_indices == [0]
        assert blocks[1].warnings == ["No correct answer indicated; defaulted to A"]

    def test_trailing_notes_with_no_further_entries_are_still_silently_ignored(self):
        # Regression guard: a stray line at the true end of the list (no
        # valid entries after it) must stay silent, matching Respondus's
        # own documented "any other text after the list is ignored".
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
            "Notes: nothing else to see here",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert file_warnings == []
        assert blocks[0].payload.correct_option_indices == [1]


class TestParseQuestionRespondusDanglingTypeDeclaration:
    def test_a_second_type_line_discards_the_first_with_a_warning(self):
        content = _rd(
            "Type: MR",
            "Type: MR",
            "1. Which are primes?", "*A. 2", "B. 4", "*C. 5",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(file_warnings) == 1
        assert file_warnings[0].row == 1
        assert "Type: MR declaration" in file_warnings[0].message
        assert "was never followed by a question number line" in file_warnings[0].message

        # The second (surviving) Type: MR still applies normally.
        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0, 2]

    def test_a_type_line_with_no_question_after_it_at_end_of_file_is_warned(self):
        content = _rd(
            "1. Q1?", "A. 3", "*B. 4",
            "Type: MR",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert len(file_warnings) == 1
        assert file_warnings[0].row == 4
        assert "Type: MR declaration" in file_warnings[0].message
        assert "was never followed by a question number line" in file_warnings[0].message

    def test_a_type_line_immediately_followed_by_its_question_produces_no_warning(self):
        content = _rd(
            "Type: MR",
            "1. Which are primes?", "*A. 2", "B. 4", "*C. 5",
        )
        _, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert file_warnings == []


class TestParseQuestionRespondusAnswersListDuplicateAndOrphanEntries:
    def test_duplicate_question_number_in_answers_list_is_warned_and_last_wins(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "Answers:",
            "1. A",
            "1. B",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        # Repeated Answers: lines are collected for Type F synonyms. MC/TF/MR
        # still keep only the last entry, with a per-question warning.
        assert file_warnings == []
        assert blocks[0].payload.correct_option_indices == [1]
        assert any(
            "only the last one was used" in warning
            for warning in blocks[0].warnings
        )

    def test_answers_entry_for_a_question_number_that_does_not_exist_is_warned_and_ignored(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
            "2. A",
        )
        blocks, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert len(file_warnings) == 1
        assert file_warnings[0].row == 6
        assert "Answers: entry for question 2" in file_warnings[0].message
        assert "does not match any question" in file_warnings[0].message

        # Question 1's real entry still applies normally.
        assert blocks[0].payload.correct_option_indices == [1]

    def test_no_duplicates_or_orphans_produces_no_warnings(self):
        content = _rd(
            "1. Q1?", "A. 3", "B. 4",
            "2. Q2?", "A. 3", "B. 4",
            "Answers:",
            "1. B",
            "2. A",
        )
        _, file_errors, file_warnings = parse_question_respondus(content, {})

        assert file_errors == []
        assert file_warnings == []


class TestParseQuestionRespondusSampleBankFixtures:
    def test_sample_respondus_is_eight_valid_questions(self):
        # Title:/[img: ...]/[HTML]...[/HTML] must all be discarded without
        # corrupting the questions around them -- in particular, Q5's image
        # and Q6's HTML tag used to merge the following question into them
        # (see Q5/Q6 below). Points: 2.5 (set once, before Q1) and
        # feedback (~/@) are no longer discarded -- they're captured onto
        # every question that follows, see Q1/Q3 below.
        fixture_path = RESPONDUS_TEST_FIXTURES_DIR / "sample_respondus.txt"
        blocks, file_errors, file_warnings = parse_question_respondus(
            fixture_path.read_bytes(), {}
        )

        assert file_errors == []
        assert file_warnings == []
        assert len(blocks) == 8
        assert all(block.payload is not None for block in blocks)
        assert all(block.issues == [] for block in blocks)

        # Every question is worth the single Points: 2.5 declared before Q1.
        assert all(block.payload.points == 2.5 for block in blocks)

        # Q1 MC, correct B. Title: discarded; general feedback captured.
        assert blocks[0].payload.correct_option_indices == [1]
        assert blocks[0].payload.general_feedback_correct == (
            "Yes. Albert Michelson won the Nobel Prize for Physics."
        )
        assert blocks[0].payload.general_feedback_incorrect == (
            "No. The correct answer is Albert Michelson."
        )
        assert blocks[0].warnings == []

        # Q2 TF, correct True (True listed first).
        assert blocks[1].payload.correct_option_indices == [0]

        # Q3 MR, correct B/C (Merge Sort / Quick Sort). Each choice's own
        # "@" feedback is captured onto that choice, not treated as general.
        assert blocks[2].payload.correct_option_indices == [1, 2]
        feedback_by_text = {
            option.option_text: option.feedback
            for option in blocks[2].payload.answer_options
        }
        assert feedback_by_text["Binary Search"] == "No. Binary search is a search algorithm."
        assert feedback_by_text["Merge Sort"] == "Yes."
        assert feedback_by_text["Quick Sort"] is None
        assert feedback_by_text["Hash Table"] is None
        assert blocks[2].payload.general_feedback_correct is None

        # Q4 MA (Type: MA is a synonym for MR), correct B/C/D (GET/PUT/DELETE).
        assert blocks[3].payload.correct_option_indices == [1, 2, 3]

        # Q5 MC, correct B. The [img: ...] tag is removed and replaced by
        # its alt text, with a non-blocking image-skipped warning -- not
        # merged into Q6.
        assert blocks[4].payload.question_text == (
            "The interferometer, shown here Picture of an interferometer, "
            "was used by which scientist?"
        )
        assert blocks[4].payload.correct_option_indices == [1]
        assert blocks[4].warnings == ["⚠ Image skipped; replaced with alt text"]

        # Q6 MC, correct B. [HTML]/[/HTML] markers (and the <b> tag inside)
        # are stripped, leaving plain text -- not merged into Q7.
        assert blocks[5].payload.question_text == "Which data structure uses FIFO ordering?"
        assert blocks[5].payload.correct_option_indices == [1]

        # Q7 TF, correct False (True still listed first, so TF applies; the
        # star is on the second option).
        assert blocks[6].payload.correct_option_indices == [1]

        # Q8 MR, correct A/C (2 / 7).
        assert blocks[7].payload.correct_option_indices == [0, 2]

    def test_sample_respondus_answers_list_is_five_valid_questions(self):
        # No inline "*" stars anywhere -- every correct answer comes from
        # the trailing Answers: list, and the stray text after the list
        # must be silently ignored (no issue, no warning).
        fixture_path = RESPONDUS_TEST_FIXTURES_DIR / "sample_respondus_answers_list.txt"
        blocks, file_errors, file_warnings = parse_question_respondus(
            fixture_path.read_bytes(), {}
        )

        assert file_errors == []
        assert file_warnings == []
        assert len(blocks) == 5
        assert all(block.payload is not None for block in blocks)
        assert all(block.issues == [] for block in blocks)
        assert all(block.warnings == [] for block in blocks)

        # Q1 MC, list "1. B" -> correct B.
        assert blocks[0].payload.correct_option_indices == [1]
        # Q2 TF, list "2. True" -> correct True.
        assert blocks[1].payload.correct_option_indices == [0]
        # Q3 MR, list "3. B C" (space-separated) -> correct B/C.
        assert blocks[2].payload.correct_option_indices == [1, 2]
        # Q4 TF, list "4. F" -> correct False.
        assert blocks[3].payload.correct_option_indices == [1]
        # Q5 MR, list "5. A, C" (comma + space) -> correct A/C.
        assert blocks[4].payload.correct_option_indices == [0, 2]

    def test_sample_respondus_broken_matches_the_specified_acceptance_result(self):
        fixture_path = RESPONDUS_TEST_FIXTURES_DIR / "sample_respondus_broken.txt"
        blocks, file_errors, file_warnings = parse_question_respondus(
            fixture_path.read_bytes(), {}
        )

        assert file_errors == []
        assert len(blocks) == 11

        valid_indices = [i for i, block in enumerate(blocks) if block.payload is not None]
        assert valid_indices == [0, 3, 5, 8]

        # Q1: normal MC, correct B.
        assert blocks[0].issues == []
        assert blocks[0].payload.correct_option_indices == [1]

        # Q2: two "*" stars with no Type: MR declaration.
        assert blocks[1].payload is None
        assert blocks[1].issues == [
            "Multiple correct answers marked with * for a question not "
            "declared Type: MR"
        ]

        # Q3: zero answer options.
        assert blocks[2].payload is None
        assert blocks[2].issues == ["At least two answer options are required"]

        # Q4: no "*" star at all -- defaults to A, valid with a warning.
        assert blocks[3].payload is not None
        assert blocks[3].payload.correct_option_indices == [0]
        assert blocks[3].warnings == ["No correct answer indicated; defaulted to A"]

        # Q5: unsupported Type: MT.
        assert blocks[4].payload is None
        assert blocks[4].issues == ["Unsupported question type (MT)"]

        # Q6: Type: F → short_answer with inline accepted answers.
        assert blocks[5].payload is not None
        assert blocks[5].payload.question_type == "short_answer"
        assert [a.answer_text for a in blocks[5].payload.accepted_answers] == [
            "LIFO",
            "lifo",
        ]

        # Q7-Q8: unsupported Type: E / ZZ.
        for index, type_code in ((6, "E"), (7, "ZZ")):
            assert blocks[index].payload is None
            assert blocks[index].issues == [f"Unsupported question type ({type_code})"]

        # Q9: False listed before True -- MC, not TF -- correct B (True).
        assert blocks[8].payload is not None
        assert blocks[8].issues == []
        assert blocks[8].payload.correct_option_indices == [1]

        # Q10: "Which planet is closest to the sun?" has no leading number.
        # It must become its own block (missing its number), never merged
        # into Q9's options.
        assert blocks[9].payload is None
        assert blocks[9].issues == ["Missing question number"]

        # Q11: Type: MR declared, no "*" star, and not covered by the
        # Answers: list (which only has an entry for question 1) --
        # defaults to a single A, which is invalid for MR (needs ≥2).
        assert blocks[10].payload is None
        assert "Type: MR requires at least two correct answers" in blocks[10].issues

        # A blank line inside the Answers: list ends it early (after "1. B"),
        # so "2. A C" is never read -- reported as a file-level warning.
        assert len(file_warnings) == 1
        assert file_warnings[0].message == (
            "Blank line in Answers: list; entries after this line were not read"
        )

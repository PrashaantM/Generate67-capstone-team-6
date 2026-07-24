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


class TestParseQuestionRespondusMC:
    def test_parses_valid_mc_question_with_inline_star(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
        )
        blocks, file_errors = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [1]

    def test_no_star_and_no_answers_list_defaults_to_choice_a(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "B. 4",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0]

    def test_multiple_stars_without_mr_declaration_is_an_error(self):
        content = _rd(
            "1. What is 2+2?",
            "*A. 3",
            "*B. 4",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is None
        assert any("Multiple correct answers" in issue for issue in blocks[0].issues)

    def test_fewer_than_two_options_is_invalid(self):
        content = _rd("1. What is 2+2?", "*A. 4")
        blocks, _ = parse_question_respondus(content, {})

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
        blocks, file_errors = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert [o.option_text for o in blocks[0].payload.answer_options] == ["False", "True"]
        assert blocks[0].payload.correct_option_indices == [1]

    def test_t_and_f_abbreviations_are_recognized_as_tf(self):
        content = _rd(
            "1. The sky is blue.",
            "*A. T",
            "B. F",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0]


class TestParseQuestionRespondusMR:
    def test_type_mr_allows_multiple_starred_choices(self):
        content = _rd(
            "1. Type: MR",
            "Select all primes.",
            "*A. 2",
            "*B. 3",
            "C. 4",
        )
        blocks, file_errors = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is not None
        assert block.payload.question_text == "Select all primes."
        assert block.payload.correct_option_indices == [0, 1]

    def test_type_ma_is_a_synonym_for_mr(self):
        content = _rd(
            "1. Type: MA",
            "Select all primes.",
            "*A. 2",
            "*B. 3",
            "C. 4",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_with_a_single_starred_choice_is_valid(self):
        content = _rd(
            "1. Type: MR",
            "Select the prime.",
            "*A. 2",
            "B. 4",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0]

    def test_mr_with_no_stars_and_no_answers_list_defaults_to_choice_a(self):
        content = _rd(
            "1. Type: MR",
            "Select all primes.",
            "A. 2",
            "B. 4",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0]

    def test_mr_answers_list_accepts_space_separated_letters(self):
        content = _rd(
            "1. Type: MR",
            "Select all primes.",
            "A. 2",
            "B. 3",
            "C. 4",
            "Answers:",
            "1. A B",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_answers_list_accepts_comma_separated_letters_with_space(self):
        content = _rd(
            "1. Type: MR",
            "Select all primes.",
            "A. 2",
            "B. 3",
            "C. 4",
            "Answers:",
            "1. A, B",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_answers_list_accepts_comma_separated_letters_without_space(self):
        content = _rd(
            "1. Type: MR",
            "Select all primes.",
            "A. 2",
            "B. 3",
            "C. 4",
            "Answers:",
            "1. A,B",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload.correct_option_indices == [0, 1]

    def test_mr_answers_list_entry_not_matching_any_option_is_reported(self):
        content = _rd(
            "1. Type: MR",
            "Select all primes.",
            "A. 2",
            "B. 3",
            "Answers:",
            "1. A Z",
        )
        blocks, _ = parse_question_respondus(content, {})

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
        blocks, file_errors = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content.encode("utf-8"), {})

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
        blocks, file_errors = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload.correct_option_indices == [1]


class TestParseQuestionRespondusDiscardedContent:
    def test_title_and_points_lines_are_discarded(self):
        content = _rd(
            "1. What is 2+2?",
            "Title: Basic Math",
            "Points: 5",
            "A. 3",
            "*B. 4",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "What is 2+2?"

    def test_feedback_lines_are_discarded(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "~Nope, try again.",
            "*B. 4",
            "@Good job!",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert [o.option_text for o in blocks[0].payload.answer_options] == ["3", "4"]

    def test_img_tag_is_discarded(self):
        content = _rd(
            '1. Look at [img: "diagram.jpg"] and answer.',
            "A. 3",
            "*B. 4",
        )
        blocks, _ = parse_question_respondus(content, {})

        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "Look at  and answer."

    def test_html_block_is_discarded_without_shifting_line_numbers(self):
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
        blocks, file_errors = parse_question_respondus(content.encode("utf-8"), {})

        assert file_errors == []
        assert len(blocks) == 2
        assert blocks[0].payload is not None
        assert blocks[1].payload is not None
        assert blocks[1].row == 7


class TestParseQuestionRespondusUnsupportedTypes:
    def test_declared_type_not_yet_supported_is_skipped_and_reported(self):
        content = _rd(
            "1. Type: MT",
            "Match these.",
            "A. left",
            "B. right",
        )
        blocks, file_errors = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unsupported question type (MT)"]

    def test_unsupported_type_never_blocks_valid_questions(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
            "2. Type: ES",
            "Write an essay.",
            "3. What is the capital of France?",
            "*A. Paris",
            "B. London",
        )
        blocks, file_errors = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 3
        assert blocks[0].payload is not None
        assert blocks[1].payload is None
        assert blocks[1].issues == ["Unsupported question type (ES)"]
        assert blocks[2].payload is not None


class TestParseQuestionRespondusFileLevel:
    def test_rejects_empty_file(self):
        blocks, file_errors = parse_question_respondus(b"", {})

        assert blocks == []
        assert file_errors[0].message == "Respondus file is empty"

    def test_rejects_invalid_utf8(self):
        blocks, file_errors = parse_question_respondus(b"\xff\xfebad", {})

        assert blocks == []
        assert "UTF-8" in file_errors[0].message

    def test_whitespace_only_file_is_the_true_no_rows_case(self):
        blocks, file_errors = parse_question_respondus(b"   \n\n  \n", {})

        assert blocks == []
        assert file_errors[0].message == "Respondus file is empty"

    def test_prose_with_no_numbered_question_is_the_true_no_rows_case(self):
        blocks, file_errors = parse_question_respondus(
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
        blocks, _ = parse_question_respondus(content.encode("utf-8"), {})

        assert [block.row for block in blocks] == [1, 4]

    def test_partial_file_keeps_valid_questions_and_reports_the_broken_one(self):
        content = _rd(
            "1. What is 2+2?",
            "A. 3",
            "*B. 4",
            "2. Broken question",
            "*A. only one option",
        )
        blocks, file_errors = parse_question_respondus(content, {})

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
        blocks, _ = parse_question_respondus(content, {1: "easy", 2: "hard"})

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
        blocks, _ = parse_question_respondus(content, {1: "hard"})

        assert [block.payload.difficulty for block in blocks] == ["hard", "medium"]

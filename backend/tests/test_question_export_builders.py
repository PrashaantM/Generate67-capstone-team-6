from app.parsers.question_aiken import parse_question_aiken
from app.parsers.question_blackboard import parse_question_blackboard
from app.services.question_export_builders import (
    build_aiken,
    build_blackboard,
    classify_question,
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
        line = build_blackboard([_mc_question()])

        assert line == "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect"

    def test_builds_an_ma_line(self):
        line = build_blackboard([_ma_question()])

        assert line == "MA\tWhich are primes?\t2\tcorrect\t4\tincorrect\t5\tcorrect"

    def test_builds_a_tf_line(self):
        line = build_blackboard([_tf_question(correct_is_true=False)])

        assert line == "TF\tThe sky is blue.\tfalse"

    def test_joins_multiple_questions_with_newlines(self):
        text = build_blackboard([_mc_question(), _tf_question()])

        assert text.count("\n") == 1
        assert len(text.split("\n")) == 2

    def test_round_trips_through_the_blackboard_import_parser(self):
        questions = [_mc_question(), _ma_question(), _tf_question(correct_is_true=False)]
        text = build_blackboard(questions)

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

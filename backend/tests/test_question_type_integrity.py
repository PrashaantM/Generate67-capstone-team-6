"""Regression: imported MC/MA/TF must persist explicit question_type."""

import csv
import io

import pytest
from pydantic import ValidationError

from app.parsers.question_aiken import parse_question_aiken
from app.parsers.question_blackboard import parse_question_blackboard
from app.parsers.question_respondus import parse_question_respondus
from app.parsers.question_respondus_csv import parse_question_respondus_csv
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionUpdate,
    validate_option_based_answers,
)


def test_blackboard_persists_mc_ma_tf_question_types():
    content = (
        "MC\tCapital?\tParis\tcorrect\tLondon\tincorrect\n"
        "MA\tPick two\tA\tcorrect\tB\tcorrect\tC\tincorrect\n"
        "TF\tSky is blue\ttrue\n"
    ).encode()
    blocks, _ = parse_question_blackboard(content, {})
    assert [b.payload.question_type for b in blocks] == ["mc", "ma", "tf"]


def test_respondus_text_persists_mc_mr_tf_question_types():
    content = (
        "1. Capital of France?\n"
        "a. London\n"
        "*b. Paris\n"
        "c. Berlin\n"
        "\n"
        "Type: MR\n"
        "2. Pick two\n"
        "*a. One\n"
        "*b. Two\n"
        "c. Three\n"
        "\n"
        "3. Sky is blue?\n"
        "a. True\n"
        "*b. False\n"
    ).encode()
    blocks, _, _ = parse_question_respondus(content, {})
    valid = [b for b in blocks if b.payload is not None]
    assert [b.payload.question_type for b in valid] == ["mc", "ma", "tf"]


def test_respondus_csv_persists_mc_mr_tf_question_types():
    def row(*fields: str) -> str:
        buffer = io.StringIO()
        csv.writer(buffer).writerow(fields)
        return buffer.getvalue()

    content = (
        row("MC", "", "", "Capital?", "A", "Paris", "London")
        + row("MR", "", "", "Pick two", "A B", "One", "Two", "Three")
        + row("TF", "", "", "Sky is blue?", "1")
    ).encode()
    blocks, _ = parse_question_respondus_csv(content, {})
    valid = [b for b in blocks if b.payload is not None]
    assert [b.payload.question_type for b in valid] == ["mc", "ma", "tf"]


def test_aiken_persists_mc_question_type():
    content = (
        "Capital of France?\n"
        "A. London\n"
        "B. Paris\n"
        "ANSWER: B\n"
    ).encode()
    blocks, _ = parse_question_aiken(content, {})
    assert blocks[0].payload.question_type == "mc"


def test_option_based_schema_rejects_inconsistent_correct_counts():
    options = [
        AnswerOptionCreate(option_text="A"),
        AnswerOptionCreate(option_text="B"),
        AnswerOptionCreate(option_text="C"),
    ]
    with pytest.raises(ValueError, match="exactly one correct"):
        validate_option_based_answers("mc", options, [0, 1])
    with pytest.raises(ValueError, match="at least two correct"):
        validate_option_based_answers("ma", options, [0])
    with pytest.raises(ValueError, match="exactly True and False"):
        validate_option_based_answers(
            "tf",
            [
                AnswerOptionCreate(option_text="Yes"),
                AnswerOptionCreate(option_text="No"),
            ],
            [0],
        )


def test_question_create_rejects_mc_with_multiple_correct():
    with pytest.raises(ValidationError):
        QuestionCreate.model_validate(
            {
                "question_text": "Pick one",
                "difficulty": "easy",
                "question_type": "mc",
                "answer_options": [
                    {"option_text": "A"},
                    {"option_text": "B"},
                ],
                "correct_option_indices": [0, 1],
            }
        )


def test_question_update_rejects_explicit_null_question_type():
    with pytest.raises(ValidationError, match="question_type must not be null"):
        QuestionUpdate.model_validate({"question_type": None})

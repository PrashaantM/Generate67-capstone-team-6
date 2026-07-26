"""
Builders that turn a question bank's questions into AIKEN, Blackboard, and
Respondus (txt/rtf/docx/csv) export files.

This is the reverse direction of app/parsers/question_aiken.py,
app/parsers/question_blackboard.py, app/parsers/question_respondus.py, and
app/parsers/question_respondus_csv.py. Generation only ever emits
well-formed output, so none of those parsers' leniency/error-recovery rules
need to be reproduced here -- only the shape of a valid block/line/record.

Each question is expected as a dict shaped like QuestionResponse:
    {
        "question_text": str,
        "difficulty": str | None,
        "topic": str | None,
        "learning_outcome": str | None,
        "answer_options": [{"option_text": str, "is_correct": bool}, ...],
    }
answer_options must already be in default_label order (A, B, C, ...).
"""
from typing import Literal

QuestionType = Literal["TF", "MC", "MA"]


def classify_question(question: dict) -> QuestionType:
    """Classifies a question the way Blackboard/Respondus type codes do.

    TF: exactly two options whose text is "true"/"false" (case-insensitive)
    in that order. MA: more than one correct option. Otherwise MC.
    """
    options = question["answer_options"]

    if len(options) == 2:
        first_text = options[0]["option_text"].strip().lower()
        second_text = options[1]["option_text"].strip().lower()
        if first_text == "true" and second_text == "false":
            return "TF"

    correct_count = sum(1 for option in options if option["is_correct"])
    if correct_count > 1:
        return "MA"

    return "MC"


def _option_label(index: int) -> str:
    return chr(ord("A") + index)


def build_aiken(questions: list[dict]) -> tuple[str, int]:
    """Returns (aiken_text, skipped_count).

    AIKEN's ANSWER: line can only hold one letter, so questions with more
    than one correct option can't be represented and are skipped.
    """
    blocks: list[str] = []
    skipped_count = 0

    for question in questions:
        options = question["answer_options"]
        correct_indices = [
            index for index, option in enumerate(options) if option["is_correct"]
        ]

        if len(correct_indices) != 1:
            skipped_count += 1
            continue

        lines = [question["question_text"]]
        for index, option in enumerate(options):
            lines.append(f"{_option_label(index)}. {option['option_text']}")
        lines.append(f"ANSWER: {_option_label(correct_indices[0])}")

        blocks.append("\n".join(lines))

    return "\n\n".join(blocks), skipped_count


def build_blackboard(questions: list[dict]) -> str:
    """One tab-delimited line per question, per question_blackboard.py.

    MC/MA: type <TAB> text <TAB> option <TAB> correct/incorrect ...
    TF: type <TAB> text <TAB> true/false
    """
    lines: list[str] = []

    for question in questions:
        question_type = classify_question(question)

        if question_type == "TF":
            correct_is_true = question["answer_options"][0]["is_correct"]
            fields = [
                "TF",
                question["question_text"],
                "true" if correct_is_true else "false",
            ]
        else:
            fields = [question_type, question["question_text"]]
            for option in question["answer_options"]:
                fields.append(option["option_text"])
                fields.append("correct" if option["is_correct"] else "incorrect")

        lines.append("\t".join(fields))

    return "\n".join(lines)

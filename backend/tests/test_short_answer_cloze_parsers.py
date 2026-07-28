"""Unit tests for Blackboard FIB / Respondus Type F → FR3.5 payloads."""

from app.parsers.question_blackboard import parse_question_blackboard
from app.parsers.question_respondus import parse_question_respondus


def test_blackboard_fib_parses_to_cloze():
    content = (
        b"FIB\tThe capital of France is _____.\tParis\tparis\tPARIS\n"
    )
    blocks, errors = parse_question_blackboard(content, {1: "easy"})
    assert errors == []
    assert len(blocks) == 1
    assert blocks[0].issues == []
    payload = blocks[0].payload
    assert payload.question_type == "cloze"
    assert [a.answer_text for a in payload.accepted_answers] == [
        "Paris",
        "paris",
        "PARIS",
    ]


def test_blackboard_fib_plus_parses_blank_keys():
    content = (
        b"FIB_PLUS\t[a] is the capital of [b].\ta\tParis\tparis\t\tb\tFrance\tfrance\t\n"
    )
    blocks, _ = parse_question_blackboard(content, {1: "medium"})
    assert blocks[0].issues == []
    payload = blocks[0].payload
    assert payload.question_type == "cloze"
    by_key = {}
    for answer in payload.accepted_answers:
        by_key.setdefault(answer.blank_key, []).append(answer.answer_text)
    assert by_key["a"] == ["Paris", "paris"]
    assert by_key["b"] == ["France", "france"]


def test_blackboard_sr_parses_to_short_answer():
    content = b"SR\tName the process plants use.\tphotosynthesis\tPhotosynthesis\n"
    blocks, _ = parse_question_blackboard(content, {1: "hard"})
    assert blocks[0].payload.question_type == "short_answer"


def test_respondus_type_f_parses_to_short_answer():
    content = (
        b"Type: F\n"
        b"1. The chemical symbol for water is\n"
        b"a. H2O\n"
        b"b. water\n"
    )
    blocks, errors, _warnings = parse_question_respondus(content, {1: "easy"})
    assert errors == []
    fill = [b for b in blocks if b.payload and b.payload.question_type == "short_answer"]
    assert len(fill) >= 1
    answers = [a.answer_text for a in fill[0].payload.accepted_answers]
    assert "H2O" in answers
    assert "water" in answers


def test_respondus_type_f_uses_answers_section_when_inline_missing():
    content = (
        b"Type: F\n"
        b"1. The capital of France is\n"
        b"\n"
        b"Answers:\n"
        b"1. Paris, paris, PARIS\n"
    )
    blocks, errors, _warnings = parse_question_respondus(content, {1: "easy"})
    assert errors == []
    fill = [b for b in blocks if b.payload and b.payload.question_type == "short_answer"]
    assert len(fill) == 1
    answers = [a.answer_text for a in fill[0].payload.accepted_answers]
    assert answers == ["Paris", "paris", "PARIS"]


def test_respondus_type_f_keeps_multiple_answers_section_lines():
    content = (
        b"Type: F\n"
        b"1. Who invented television?\n"
        b"\n"
        b"Answers:\n"
        b"1. Zworykin\n"
        b"1. Vladimir Zworykin\n"
        b"1. Vladimir Kosma Zworykin\n"
    )
    blocks, errors, warnings = parse_question_respondus(content, {1: "easy"})
    assert errors == []
    fill = [b for b in blocks if b.payload and b.payload.question_type == "short_answer"]
    assert len(fill) == 1
    answers = [a.answer_text for a in fill[0].payload.accepted_answers]
    assert answers == ["Zworykin", "Vladimir Zworykin", "Vladimir Kosma Zworykin"]
    assert not any("only the last one was used" in (w.message if hasattr(w, "message") else str(w)) for w in warnings)

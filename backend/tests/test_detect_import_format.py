from app.parsers.common import detect_import_format

"""
Tests for detect_import_format, which chooses between AIKEN, Blackboard,
and Respondus based on the file's first non-blank line.
"""


def test_detects_blackboard_from_type_code_and_tab():
    content = b"MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n"
    assert detect_import_format(content) == "blackboard"


def test_detects_respondus_from_a_numbered_question_with_period():
    content = b"1. What is 2+2?\nA. 3\n*B. 4\n"
    assert detect_import_format(content) == "respondus"


def test_detects_respondus_from_a_numbered_question_with_parenthesis():
    content = b"1) What is 2+2?\nA) 3\n*B) 4\n"
    assert detect_import_format(content) == "respondus"


def test_detects_respondus_even_when_preceded_by_blank_lines():
    content = b"\n\n1. What is 2+2?\nA. 3\n*B. 4\n"
    assert detect_import_format(content) == "respondus"


def test_defaults_to_aiken_for_standard_question_text_first_content():
    content = b"What is 2+2?\nA. 3\nB. 4\nANSWER: B\n"
    assert detect_import_format(content) == "aiken"


def test_defaults_to_aiken_for_an_empty_file():
    assert detect_import_format(b"") == "aiken"


def test_defaults_to_aiken_when_a_number_has_no_period_or_paren():
    content = b"1 What is 2+2?\nA. 3\nB. 4\nANSWER: A\n"
    assert detect_import_format(content) == "aiken"


def test_defaults_to_aiken_when_a_number_has_no_space_after_the_period():
    content = b"1.What is 2+2?\nA. 3\nB. 4\nANSWER: A\n"
    assert detect_import_format(content) == "aiken"

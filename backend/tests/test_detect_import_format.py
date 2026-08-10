from pathlib import Path

from app.parsers.common import detect_import_format

"""
Tests for detect_import_format, which chooses between AIKEN, Blackboard,
Respondus, and "unknown" (ambiguous, requires the user to pick manually) by
scanning every line of the file, not just the first non-blank one.

Priority when more than one format's signal is present: Blackboard, then
AIKEN, then Respondus, then "unknown" if none matched at all.
"""

FIXTURES_DIR = Path(__file__).parent / "fixtures" / "txt_format_tricky_tests"


def _fixture(name: str) -> bytes:
    return (FIXTURES_DIR / name).read_bytes()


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


def test_returns_unknown_for_an_empty_file():
    # No signal for any format at all -- ambiguous, not a silent AIKEN guess.
    assert detect_import_format(b"") == "unknown"


def test_detects_aiken_when_a_number_has_no_period_or_paren():
    content = b"1 What is 2+2?\nA. 3\nB. 4\nANSWER: A\n"
    assert detect_import_format(content) == "aiken"


def test_detects_aiken_when_a_number_has_no_space_after_the_period():
    content = b"1.What is 2+2?\nA. 3\nB. 4\nANSWER: A\n"
    assert detect_import_format(content) == "aiken"


class TestTrickyTxtFormatDetection:
    def test_tricky_1_respondus_stray_tab_is_not_taken_by_blackboard(self):
        # A stray TAB sits at the end of an option line ("*b. Merge Sort\t"),
        # but Blackboard requires a known type code immediately followed by
        # a TAB at the START of a line -- a TAB anywhere is not enough.
        content = _fixture("tricky_1_respondus_stray_tab.txt")
        assert detect_import_format(content) == "respondus"

    def test_tricky_2_respondus_answers_list_is_not_taken_by_aiken(self):
        # The trailing "Answers:" section header must not be read as an
        # AIKEN "ANSWER:" line -- AIKEN requires an exact "ANSWER:" (no
        # trailing "s") followed by a single letter, which "Answers:" never
        # satisfies.
        content = _fixture("tricky_2_respondus_answers_list.txt")
        assert detect_import_format(content) == "respondus"

    def test_tricky_3_respondus_feedback_mentioning_answer_is_not_taken_by_aiken(self):
        # A feedback line ("@ No. The correct answer is ...") contains the
        # word "answer" in prose, but doesn't start with "ANSWER:", so it
        # must not trigger the AIKEN signal.
        content = _fixture("tricky_3_respondus_feedback_answer.txt")
        assert detect_import_format(content) == "respondus"

    def test_tricky_4_aiken_typo_in_answers_is_unknown_not_respondus(self):
        # Meant to be AIKEN, but "ANSWER:" is misspelled "Answers:" on both
        # questions. It shouldn't match the AIKEN signal (typo) nor any
        # Respondus signal (no Type:/Title:/Points:/standalone Answers:
        # header/starred option/numbered question) -- so it must fall
        # through to "unknown" instead of being silently guessed as either.
        content = _fixture("tricky_4_aiken_mistyped_answers.txt")
        assert detect_import_format(content) == "unknown"

    def test_tricky_5_aiken_with_numbered_questions_is_not_taken_by_respondus(self):
        # The author numbered their AIKEN questions ("1.", "2."), which also
        # matches the Respondus numbered-question signal. AIKEN's "ANSWER:"
        # lines must win regardless, since AIKEN is checked before
        # Respondus.
        content = _fixture("tricky_5_aiken_numbered.txt")
        assert detect_import_format(content) == "aiken"

    def test_tricky_6_blackboard_with_spaces_instead_of_tabs_is_unknown(self):
        # Meant to be Blackboard, but the delimiter is spaces, not real TAB
        # characters. With no actual TAB in the file, the Blackboard signal
        # cannot fire -- this must not be misdetected as Blackboard, and
        # falls through to "unknown".
        content = _fixture("tricky_6_blackboard_spaces_not_tabs.txt")
        assert detect_import_format(content) == "unknown"

    def test_tricky_7_bare_respondus_with_no_markers_is_still_detected(self):
        # No Type:/Title:/Answers:/starred options at all -- the only signal
        # is the numbered question line itself, which must be enough on its
        # own to detect Respondus.
        content = _fixture("tricky_7_respondus_bare.txt")
        assert detect_import_format(content) == "respondus"

    def test_tricky_8_ambiguous_content_is_unknown(self):
        # Plain question + lettered options with no ANSWER: line, no
        # numbering, no TAB, no Respondus markers at all -- not valid AIKEN
        # (missing ANSWER:) or valid Respondus (missing numbering), so this
        # must fall through to "unknown" rather than being guessed as
        # either.
        content = _fixture("tricky_8_ambiguous.txt")
        assert detect_import_format(content) == "unknown"

    def test_tricky_9_valid_blackboard_is_detected(self):
        content = _fixture("tricky_9_blackboard_valid.txt")
        assert detect_import_format(content) == "blackboard"

    def test_tricky_10_aiken_with_numeric_but_unnumbered_wording_is_detected(self):
        # Question wording starts with digits ("7 wonders...", "100
        # meters...") but with no "." or ")" immediately after, so it must
        # not be mistaken for a Respondus numbered question line. The
        # ANSWER: lines correctly resolve this to AIKEN.
        content = _fixture("tricky_10_aiken_numeric_text.txt")
        assert detect_import_format(content) == "aiken"

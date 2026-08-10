"""
Additional Respondus text-format parser edge cases: HTML block handling
and True/False inference case/whitespace tolerance. Split out from
test_question_respondus_parser.py to keep that file from growing further.
"""
from app.parsers.question_respondus import parse_question_respondus


def _rd(*lines: str) -> bytes:
    return ("\n".join(lines) + "\n").encode("utf-8")


class TestParseQuestionRespondusHtmlBlocks:
    def test_decodes_html_entities_inside_an_html_block(self):
        content = _rd(
            "1. [HTML]A &amp; B &lt;=&gt; C[/HTML]",
            "A. one",
            "*B. two",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert blocks[0].payload is not None
        assert blocks[0].payload.question_text == "A & B <=> C"

    def test_img_tag_inside_an_html_block_is_still_stripped_with_a_warning(self):
        content = _rd(
            '1. [HTML]Look at this: [img: "diagram.png"][/HTML]',
            "A. one",
            "*B. two",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert blocks[0].payload is not None
        assert "[img:" not in blocks[0].payload.question_text
        assert blocks[0].warnings == ["⚠ Image skipped"]

    def test_an_unclosed_html_block_does_not_crash_and_leaves_the_marker_literal(self):
        # No matching [/HTML], so _HTML_BLOCK_RE never matches -- the
        # literal [HTML] marker text passes through untouched rather than
        # the parser raising or silently eating the rest of the file.
        content = _rd(
            "1. [HTML]Unterminated markup",
            "A. one",
            "*B. two",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is not None
        assert "[HTML]" in blocks[0].payload.question_text


class TestParseQuestionRespondusTrueFalseCaseAndWhitespace:
    def test_recognizes_true_false_regardless_of_case(self):
        content = _rd(
            "1. The sky is blue.",
            "A. TRUE",
            "*B. FALSE",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert blocks[0].payload is not None
        # Recognized as TF (not MC); option text is canonicalized for storage.
        assert blocks[0].payload.question_type == "tf"
        assert [opt.option_text for opt in blocks[0].payload.answer_options] == [
            "True",
            "False",
        ]
        assert blocks[0].payload.correct_option_indices == [1]

    def test_recognizes_true_false_with_surrounding_whitespace(self):
        content = _rd(
            "1. The sky is blue.",
            "A.   True  ",
            "*B.   False  ",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert blocks[0].payload is not None
        assert blocks[0].payload.correct_option_indices == [1]

    def test_t_and_f_abbreviations_are_not_treated_as_true_false(self):
        # _is_tf_choice_set only recognizes the words true/false, not the
        # T/F abbreviations accepted elsewhere (e.g. the Answers: list) --
        # this stays MC, so two stars without Type: MR is an error.
        content = _rd(
            "1. The sky is blue.",
            "*A. T",
            "*B. F",
        )
        blocks, file_errors, _ = parse_question_respondus(content, {})

        assert file_errors == []
        assert blocks[0].payload is None
        assert any("not declared Type: MR" in issue for issue in blocks[0].issues)

"""
Tests for app/services/rich_text.py -- sanitizing instructor-authored HTML
for the exam front page's Instructions/Standard Rules/Academic Integrity
fields, and parsing it into the Block/Run structure the PDF/DOCX export
builders render from.
"""
from app.services.rich_text import Block, Run, parse_rich_text, sanitize_rich_text


class TestSanitizeRichText:
    def test_returns_none_for_none(self):
        assert sanitize_rich_text(None) is None

    def test_returns_none_for_blank_or_empty_markup(self):
        assert sanitize_rich_text("") is None
        assert sanitize_rich_text("   ") is None
        assert sanitize_rich_text("<p></p>") is None
        assert sanitize_rich_text("<p>   </p>") is None

    def test_keeps_allowed_tags(self):
        html = "<p>Bring a <b>calculator</b> and <i>read carefully</i>.</p>"
        assert sanitize_rich_text(html) == html

    def test_keeps_lists(self):
        html = "<ul><li>One</li><li>Two</li></ul>"
        assert sanitize_rich_text(html) == html

    def test_strips_script_tags_so_nothing_executes(self):
        # bleach drops the disallowed <script> tag itself (same as any other
        # disallowed tag) -- its text survives as inert, escaped text, which
        # is not executable, just like a question or instructions field
        # containing the literal string "<script>" would render harmlessly.
        result = sanitize_rich_text("<p>Hi</p><script>alert(1)</script>")
        assert "<script" not in result
        assert "</script>" not in result

    def test_strips_disallowed_tags_but_keeps_their_text(self):
        result = sanitize_rich_text('<div onclick="evil()">Hello <span>world</span></div>')
        assert "onclick" not in result
        assert "<div" not in result
        assert "<span" not in result
        assert "Hello" in result and "world" in result

    def test_keeps_font_face_from_the_allowed_set(self):
        html = '<p><font face="serif">Times-ish</font></p>'
        assert sanitize_rich_text(html) == html

    def test_strips_font_face_outside_the_allowed_set(self):
        result = sanitize_rich_text('<p><font face="Comic Sans MS">nope</font></p>')
        assert "face=" not in result
        assert "nope" in result

    def test_strips_style_and_class_attributes(self):
        result = sanitize_rich_text('<p style="color:red" class="foo">Text</p>')
        assert "style=" not in result
        assert "class=" not in result
        assert "Text" in result


class TestParseRichText:
    def test_empty_input_returns_no_blocks(self):
        assert parse_rich_text(None) == []
        assert parse_rich_text("") == []

    def test_single_paragraph(self):
        blocks = parse_rich_text("<p>Answer all questions.</p>")
        assert blocks == [Block(kind="paragraph", runs=[Run(text="Answer all questions.")])]

    def test_multiple_paragraphs_are_separate_blocks(self):
        blocks = parse_rich_text("<p>First.</p><p>Second.</p>")
        assert [b.kind for b in blocks] == ["paragraph", "paragraph"]
        assert blocks[0].runs[0].text == "First."
        assert blocks[1].runs[0].text == "Second."

    def test_br_splits_a_paragraph_into_two_blocks(self):
        blocks = parse_rich_text("<p>First line<br>Second line</p>")
        assert len(blocks) == 2
        assert blocks[0].runs[0].text == "First line"
        assert blocks[1].runs[0].text == "Second line"

    def test_bold_and_italic_runs(self):
        blocks = parse_rich_text("<p>Bring a <b>calculator</b> and <i>a pen</i>.</p>")
        runs = blocks[0].runs
        texts_and_flags = [(r.text, r.bold, r.italic) for r in runs]
        assert ("Bring a ", False, False) in texts_and_flags
        assert ("calculator", True, False) in texts_and_flags
        assert (" and ", False, False) in texts_and_flags
        assert ("a pen", False, True) in texts_and_flags

    def test_nested_bold_italic(self):
        blocks = parse_rich_text("<p><b>bold <i>and italic</i></b></p>")
        runs = blocks[0].runs
        bold_run = next(r for r in runs if r.text == "bold ")
        assert bold_run.bold is True and bold_run.italic is False
        nested_run = next(r for r in runs if r.text == "and italic")
        assert nested_run.bold is True and nested_run.italic is True

    def test_bullet_list_items_become_bullet_blocks(self):
        blocks = parse_rich_text("<ul><li>One</li><li>Two</li></ul>")
        assert [b.kind for b in blocks] == ["bullet", "bullet"]
        assert blocks[0].runs[0].text == "One"
        assert blocks[1].runs[0].text == "Two"

    def test_numbered_list_items_become_number_blocks(self):
        blocks = parse_rich_text("<ol><li>First</li><li>Second</li></ol>")
        assert [b.kind for b in blocks] == ["number", "number"]

    def test_paragraph_nested_inside_li_does_not_split_the_list_item(self):
        # Common rich-text-editor output shape: <li><p>text</p></li>
        blocks = parse_rich_text("<ul><li><p>One</p></li><li><p>Two</p></li></ul>")
        assert [b.kind for b in blocks] == ["bullet", "bullet"]
        assert blocks[0].runs[0].text == "One"
        assert blocks[1].runs[0].text == "Two"

    def test_font_face_applies_to_the_run(self):
        blocks = parse_rich_text('<p><font face="mono">code-ish</font> normal</p>')
        runs = blocks[0].runs
        mono_run = next(r for r in runs if r.text == "code-ish")
        assert mono_run.font == "mono"
        normal_run = next(r for r in runs if r.text == " normal")
        assert normal_run.font is None

    def test_unknown_font_face_is_ignored_by_the_parser_too(self):
        # sanitize_rich_text would already strip this, but the parser
        # itself should not crash or invent a font for unsanitized input.
        blocks = parse_rich_text('<p><font face="Comic Sans MS">text</font></p>')
        assert blocks[0].runs[0].font is None

    def test_mixed_paragraphs_and_lists(self):
        html = "<p>Read this first.</p><ul><li>Rule one</li><li>Rule two</li></ul><p>Then this.</p>"
        blocks = parse_rich_text(html)
        assert [b.kind for b in blocks] == ["paragraph", "bullet", "bullet", "paragraph"]
        assert blocks[0].runs[0].text == "Read this first."
        assert blocks[3].runs[0].text == "Then this."

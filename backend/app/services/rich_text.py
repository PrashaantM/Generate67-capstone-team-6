"""
Rich-text handling shared by the exam front page's Instructions / Standard
Rules / Academic Integrity Statement fields: sanitizing instructor-authored
HTML on the way into the database, and turning it into a small structured
block format that both the PDF (reportlab) and DOCX (python-docx) export
builders in app/routers/exports.py render from -- one parse, two renderers,
instead of each export format re-implementing its own HTML walker.

Allowed markup (anything else is stripped by sanitize_rich_text):
    <p>, <br>               paragraph / line breaks -> block boundaries
    <b>, <strong>           bold run
    <i>, <em>               italic run
    <ul>, <ol>, <li>        bullet / numbered list items -> blocks
    <font face="...">       one of FONT_CHOICES -> per-run font family
"""
from __future__ import annotations

from dataclasses import dataclass, field
from html.parser import HTMLParser

import bleach

# Semantic font choices an instructor can pick in the rich-text editor's
# toolbar -- deliberately not raw font-family strings/CSS, so there's
# nothing to sanitize beyond membership in this fixed set, and each export
# renderer maps a choice to whatever font name it actually has available
# (e.g. reportlab's "Times-Roman" vs Word's "Times New Roman").
FONT_CHOICES = ("serif", "sans", "mono")

_ALLOWED_TAGS = ["p", "br", "b", "strong", "i", "em", "ul", "ol", "li", "font"]


def _allowed_font_face(tag: str, name: str, value: str) -> bool:
    return tag == "font" and name == "face" and value in FONT_CHOICES


def sanitize_rich_text(html: str | None) -> str | None:
    """Strips everything outside the allowed formatting subset (defends
    against XSS from pasted/hand-crafted markup -- the rich-text editor
    itself only ever emits this subset). Returns None for blank/
    whitespace-only input so a cleared field stores NULL and falls back to
    the default rules/integrity text rather than an empty `<p></p>`."""
    if html is None:
        return None
    cleaned = bleach.clean(
        html,
        tags=_ALLOWED_TAGS,
        attributes={"font": _allowed_font_face},
        strip=True,
    )
    if not bleach.clean(cleaned, tags=[], strip=True).strip():
        return None
    return cleaned


@dataclass
class Run:
    text: str
    bold: bool = False
    italic: bool = False
    font: str | None = None  # one of FONT_CHOICES, or None for the default


@dataclass
class Block:
    kind: str  # "paragraph" | "bullet" | "number"
    runs: list[Run] = field(default_factory=list)


class _RichTextParser(HTMLParser):
    """Walks sanitized HTML (see sanitize_rich_text) into a flat list of
    Blocks. Only handles the subset sanitize_rich_text allows through --
    anything else was already stripped before this ever runs.

    A <p> nested inside a <li> (the shape a rich-text editor's list items
    commonly emit) is treated as transparent rather than as its own block
    boundary, so the list item keeps its bullet/number kind instead of
    being split into a separate plain paragraph.
    """

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks: list[Block] = []
        self._list_stack: list[str] = []  # "bullet" | "number", one per nested <ul>/<ol>
        self._li_depth = 0
        self._current: Block | None = None
        self._bold = 0
        self._italic = 0
        self._font_stack: list[str | None] = []

    def _ensure_block(self, kind: str = "paragraph"):
        if self._current is None:
            self._current = Block(kind=kind)

    def _close_block(self):
        if self._current is not None and self._current.runs:
            self.blocks.append(self._current)
        self._current = None

    def handle_starttag(self, tag, attrs):
        if tag == "p":
            if self._li_depth == 0:
                self._close_block()
                self._ensure_block("paragraph")
        elif tag == "br":
            if self._li_depth == 0:
                self._close_block()
        elif tag in ("b", "strong"):
            self._bold += 1
        elif tag in ("i", "em"):
            self._italic += 1
        elif tag == "font":
            face = dict(attrs).get("face")
            current = self._font_stack[-1] if self._font_stack else None
            self._font_stack.append(face if face in FONT_CHOICES else current)
        elif tag == "ul":
            self._list_stack.append("bullet")
        elif tag == "ol":
            self._list_stack.append("number")
        elif tag == "li":
            self._close_block()
            kind = self._list_stack[-1] if self._list_stack else "bullet"
            self._ensure_block(kind)
            self._li_depth += 1

    def handle_endtag(self, tag):
        if tag == "p":
            if self._li_depth == 0:
                self._close_block()
        elif tag in ("b", "strong"):
            self._bold = max(0, self._bold - 1)
        elif tag in ("i", "em"):
            self._italic = max(0, self._italic - 1)
        elif tag == "font":
            if self._font_stack:
                self._font_stack.pop()
        elif tag in ("ul", "ol"):
            if self._list_stack:
                self._list_stack.pop()
        elif tag == "li":
            self._close_block()
            self._li_depth = max(0, self._li_depth - 1)

    def handle_data(self, data):
        if not data:
            return
        self._ensure_block("paragraph")
        self._current.runs.append(
            Run(
                text=data,
                bold=self._bold > 0,
                italic=self._italic > 0,
                font=self._font_stack[-1] if self._font_stack else None,
            )
        )

    def finish(self) -> list[Block]:
        self._close_block()
        return self.blocks


def parse_rich_text(html: str | None) -> list[Block]:
    """Parses sanitized rich-text HTML into the Block/Run structure the PDF
    and DOCX export builders render from. Callers should sanitize on the
    way into storage (sanitize_rich_text), not here -- this trusts its
    input is already the allowed subset."""
    if not html:
        return []
    parser = _RichTextParser()
    parser.feed(html)
    return parser.finish()


# Fallback content for an exam whose Standard Rules / Academic Integrity
# Statement fields have never been customized (column is NULL) -- mirrors
# the frontend's hardcoded default copy in ExamFrontPage.jsx exactly, so an
# uncustomized exam's exported PDF/DOCX reads the same as its on-screen
# preview.
DEFAULT_STANDARD_RULES_HTML = (
    "<ul>"
    "<li>This exam paper must not be removed from the examination room.</li>"
    "<li>No electronic devices, notes, or aids are permitted unless explicitly stated above.</li>"
    "<li>Read each question carefully and answer in the space or format provided.</li>"
    "<li>Do not open this exam until you are instructed to begin.</li>"
    "</ul>"
)

DEFAULT_INTEGRITY_STATEMENT_HTML = (
    "<p>By signing below, I confirm that I have read and understood the above instructions "
    "and that I will complete this examination in accordance with the University's Academic "
    "Integrity Policy.</p>"
)

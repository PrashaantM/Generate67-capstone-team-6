"""
Text extraction for the binary Respondus source formats (.rtf and .docx),
plus the standard rejection message for legacy .doc.

Extracted text is fed straight into the existing Respondus text-format
parser (question_respondus.parse_question_respondus): formatting such as
bold, italics, and embedded images is not preserved, and no attempt is made
to detect or report it -- the caller is expected to show a single fixed
notice for these formats rather than a per-question warning.

Line numbers in the extracted text don't correspond to anything the user
can see in the original file, so blocks parsed from it are renumbered by
question position rather than by line -- see renumber_blocks_by_position.
"""
import io

from docx import Document
from striprtf.striprtf import rtf_to_text

from app.parsers.common import ParsedQuestionBlock

DOC_UNSUPPORTED_MESSAGE = (
    "Legacy .doc files are not supported. Please save the file as .docx or "
    ".txt and try again."
)


def extract_docx_text(content: bytes) -> str:
    document = Document(io.BytesIO(content))
    return "\n".join(paragraph.text for paragraph in document.paragraphs)


def extract_rtf_text(content: bytes) -> str:
    try:
        raw = content.decode("utf-8")
    except UnicodeDecodeError:
        raw = content.decode("cp1252", errors="replace")
    return rtf_to_text(raw)


def renumber_blocks_by_position(
    blocks: list[ParsedQuestionBlock],
) -> list[ParsedQuestionBlock]:
    """Replaces each block's line-number `row` with its 1-based position
    among all blocks, since line numbers from extracted text are never
    meaningful to the user for these formats."""
    return [block._replace(row=position) for position, block in enumerate(blocks, start=1)]

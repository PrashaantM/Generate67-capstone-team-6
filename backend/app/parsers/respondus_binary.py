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
import zipfile
from typing import Iterator

from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph
from striprtf.striprtf import rtf_to_text

from app.parsers.common import ParsedQuestionBlock

DOC_UNSUPPORTED_MESSAGE = (
    "Legacy .doc files are not supported. Please save the file as .docx or "
    ".txt and try again."
)

# .docx is a zip archive, so the upload-size cap enforced before this module
# ever runs (MAX_IMPORT_FILE_SIZE_BYTES in question_banks.py) only bounds
# the compressed bytes -- a small, maliciously crafted archive can still
# expand to a huge amount of XML once python-docx opens it. This caps the
# archive's declared uncompressed size, checked before any decompression.
MAX_DOCX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024


def _reject_oversized_docx(content: bytes) -> None:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        total_uncompressed = sum(info.file_size for info in archive.infolist())

    if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
        limit_mb = MAX_DOCX_UNCOMPRESSED_BYTES // (1024 * 1024)
        raise ValueError(f"DOCX file expands to more than {limit_mb}MB when opened")


def _iter_block_text(document: Document) -> Iterator[str]:
    """Yields paragraph text in document order, including table cells.

    document.paragraphs alone skips any paragraph that lives inside a
    table, so a question whose answer choices are laid out as a table (a
    common Word habit) would otherwise vanish from the extracted text
    without any warning.
    """
    for child in document.element.body.iterchildren():
        if child.tag == qn("w:p"):
            yield Paragraph(child, document).text
        elif child.tag == qn("w:tbl"):
            table = Table(child, document)
            for row in table.rows:
                for cell in row.cells:
                    yield cell.text


def extract_docx_text(content: bytes) -> str:
    _reject_oversized_docx(content)
    document = Document(io.BytesIO(content))
    return "\n".join(_iter_block_text(document))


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

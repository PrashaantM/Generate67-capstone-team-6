"""
Respondus standard text-format parser for question bank import.

Expected format, one question per numbered entry:

    1. What is 2+2?
    A. 3
    *B. 4

A question begins with a number followed by "." or ")", a space, then the
question wording -- that numbered line is what delimits one question from
the next. An answer choice begins with a letter (A-Z) followed by "." or
")", a space, then the choice wording. A correct choice is marked with "*"
directly before its letter, with no space.

A "Type: X" declaration, when present, appears on its own line immediately
above the question number line -- it belongs to the question that follows
it, never to the one before it, and it starts a new question block on its
own (the question number line right after it is part of that same block,
not a fresh one). MC and TF need no declaration -- TF is recognized by its
choices being True/T followed by False/F, in that order; if False is listed
first it is an MC question instead, matching Respondus behavior. MR
(multiple response) is declared with "Type: MR" or "Type: MA" -- both are
treated the same way -- and is the only type where more than one choice may
be starred; multiple stars on an undeclared question are an MC question
with more than one correct answer, and are reported as an error.

A line that is none of the above (a question number, an option, a
Type:/Title:/Points: line, or a feedback line) is unrecognized content. If
it is immediately followed by one or more answer option lines while the
current question already has options of its own, it is treated as starting
a NEW question that is missing its number -- reported as "Missing question
number" -- rather than having its options silently merged into the
preceding question. Otherwise it is reported on the current question as
unexpected content.

Correct choices may instead be given in a trailing "Answers:" list, keyed by
question number, one entry per line, with no blank lines inside the list. A
blank line there ends the list early and is reported, since it isn't
otherwise visible that later entries were never read. Any other text after
the list is ignored. A TF answer in that list may be written as True/T/A or
False/F/B. An MR answer in that list may be written as "B D", "B, D", or
"B,D". If a question has no correct answer indicated by either method,
choice A is treated as correct, matching Respondus behavior -- reported as
a warning, since Respondus itself warns about this before completing an
import, and the question remains importable.

Title: lines are recognized and discarded without being treated as question
text or reported as an issue.

"Points: <number>" sets the point value for the question it precedes and
every question after it, until the next Points: line changes it -- unlike
Type:, it is not consumed by a single question, and it may appear anywhere
in the file (even before the first question). A Points: line with no valid
decimal number is reported as a file-level warning and otherwise ignored,
leaving whatever value was previously in effect (none, if it's the first
Points: line in the file) unchanged.

Feedback lines start with "~" (shown for a correct answer) or "@" (shown
for an incorrect answer), and need at least one space after the symbol to
be captured -- a line that merely starts with one of these characters with
no following space is treated as noise and dropped, same as before. Placed
before any answer choice, a feedback line is general feedback for the whole
question (~ sets general_feedback_correct, @ sets
general_feedback_incorrect; multiple such lines are joined with a space).
Placed immediately after a specific answer choice, an "@" line is that
choice's own feedback instead -- there is no per-choice "~" form, and a "~"
line in that position is dropped. Feedback is only stored for MC/TF/MR
questions; Type: F (short answer) questions ignore any feedback lines the
same way they always could, though they still pick up Points:.

[HTML]...[/HTML] blocks are replaced by their extracted text content
(HTML tags stripped) in a preprocessing pass over the raw text, before any
question or block parsing, since the block may sit inline within a question
or option line rather than on a line of its own. [img: "file"] tags are
removed and [img: "file" "alt text"] tags are replaced with their alt text,
each reported as a warning on the question it appears in ("Image skipped" /
"Image skipped; replaced with alt text") since the image itself is lost.

Parsing is lenient: every question that can be located is returned, whether
or not it's valid, so the caller can render a full preview and skip only
the invalid ones. The only case where nothing is returned for the whole
file is when no question could be located at all.
"""
import re
from html.parser import HTMLParser
from typing import Literal, Optional

from pydantic import ValidationError
from app.parsers.common import ParsedQuestionBlock, decode_import_text
from app.schemas.questions import (
    AnswerOptionCreate,
    QuestionCreate,
    QuestionImportRowError,
)

# Types that may be validly declared with a "Type: X" line. MC and TF are
# never declared -- they are always inferred -- so they are deliberately not
# included here.
_SUPPORTED_DECLARED_TYPES: frozenset[str] = frozenset({"MR", "F"})

_QUESTION_START_RE = re.compile(r"^(\d+)[\.\)]\s+(.*)$")
_OPTION_RE = re.compile(r"^(\*)?([A-Za-z])[\.\)]\s+(.*)$")
_TYPE_DECL_RE = re.compile(r"^Type:\s*(\S+)\s*$", re.IGNORECASE)
_TITLE_RE = re.compile(r"^Title:", re.IGNORECASE)
_POINTS_RE = re.compile(r"^Points:", re.IGNORECASE)
_POINTS_VALUE_RE = re.compile(r"^Points:\s*([0-9]+(?:\.[0-9]+)?)\s*$", re.IGNORECASE)
_FEEDBACK_LINE_RE = re.compile(r"^([~@])\s+(.*)$")
_ANSWERS_HEADER_RE = re.compile(r"^Answers:\s*$", re.IGNORECASE)
_ANSWERS_ENTRY_RE = re.compile(r"^(\d+)[\.\)]\s+(.*)$")
_IMG_TAG_RE = re.compile(
    r'\[img:\s*"(?P<file>[^"]*)"(?:\s+"(?P<alt>[^"]*)")?\s*\]', re.IGNORECASE
)
_HTML_BLOCK_RE = re.compile(r"\[HTML\](.*?)\[/HTML\]", re.IGNORECASE | re.DOTALL)

_IMG_NO_ALT_WARNING = "⚠ Image skipped"
_IMG_ALT_WARNING = "⚠ Image skipped; replaced with alt text"

_TF_TRUE_VALUES = ("true", "t")
_TF_FALSE_VALUES = ("false", "f")
_ANSWER_LIST_TRUE_VALUES = ("true", "t", "a")
_ANSWER_LIST_FALSE_VALUES = ("false", "f", "b")

_MISSING_ANSWER_WARNING = "No correct answer indicated; defaulted to A"


class _RawBlock:
    __slots__ = (
        "declared_type_raw", "first_row", "question_number", "wording", "rest_lines", "warnings",
        "points",
    )

    def __init__(
        self, declared_type_raw, first_row, question_number, wording, warnings=None, points=None,
    ):
        self.declared_type_raw = declared_type_raw
        self.first_row = first_row
        self.question_number = question_number
        self.wording = wording
        self.rest_lines: list[tuple[int, str]] = []
        self.warnings: list[str] = warnings if warnings is not None else []
        self.points = points


class _HtmlTextExtractor(HTMLParser):
    """Collects only the text data of an HTML fragment, dropping all tags."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self._parts: list[str] = []

    def handle_data(self, data: str) -> None:
        self._parts.append(data)

    def get_text(self) -> str:
        return "".join(self._parts)


def _html_fragment_to_text(fragment: str) -> str:
    extractor = _HtmlTextExtractor()
    extractor.feed(fragment)
    extractor.close()
    return extractor.get_text()


def _strip_html_blocks(text: str) -> str:
    # Each [HTML]...[/HTML] block is replaced by its extracted text content
    # (tags stripped), not discarded -- the newlines it contained are part
    # of that extracted text, so line numbers of anything after it are
    # unaffected.
    return _HTML_BLOCK_RE.sub(lambda match: _html_fragment_to_text(match.group(1)), text)


def _strip_img_tags(line: str) -> tuple[str, list[str]]:
    """Strips [img: ...] tags from a single line.

    A tag with alt text is replaced by the alt text; one without is removed
    outright. Either way the image itself is lost, so each occurrence is
    reported as a warning to attach to whichever question the line belongs
    to.
    """
    warnings: list[str] = []

    def _replace(match: re.Match) -> str:
        alt = match.group("alt")
        if alt:
            warnings.append(_IMG_ALT_WARNING)
            return alt
        warnings.append(_IMG_NO_ALT_WARNING)
        return ""

    return _IMG_TAG_RE.sub(_replace, line), warnings


def _is_discardable_content_line(stripped: str) -> bool:
    # Points: is handled earlier in _build_raw_blocks's main loop (it carries
    # forward across questions rather than belonging to one block), so it
    # never reaches here. Title: and feedback (~/@) lines still land in a
    # block's rest_lines -- _finalize_block reads the feedback ones for their
    # content; this function only decides they don't split into a new
    # question the way an unrecognized stray line would.
    if not stripped:
        return True
    if _TITLE_RE.match(stripped):
        return True
    return stripped.startswith("~") or stripped.startswith("@")


def _is_tf_choice_set(options: list[list]) -> bool:
    if len(options) != 2:
        return False
    first_text = options[0][1].strip().lower()
    second_text = options[1][1].strip().lower()
    return first_text in _TF_TRUE_VALUES and second_text in _TF_FALSE_VALUES


def _resolve_correct_indices(
    q_type: str,
    labels: list[str],
    star_indices: list[int],
    answer_entry: Optional[str],
    question_number: Optional[int],
) -> tuple[Optional[list[int]], Optional[str], Optional[str]]:
    """Returns (indices, blocking_issue, warning)."""
    if star_indices:
        return star_indices, None, None

    if answer_entry is not None:
        if q_type == "TF":
            value = answer_entry.strip().lower()
            if value in _ANSWER_LIST_TRUE_VALUES:
                return [0], None, None
            if value in _ANSWER_LIST_FALSE_VALUES:
                return [1], None, None
            return None, (
                f"Answer for question {question_number} must be True/T/A or "
                "False/F/B"
            ), None

        if q_type == "MR":
            parts = [part for part in re.split(r"[,\s]+", answer_entry.strip()) if part]
            indices: list[int] = []
            for part in parts:
                letter = part.upper()
                if letter not in labels:
                    return None, (
                        f"Answer {letter} for question {question_number} does "
                        "not match any option"
                    ), None
                indices.append(labels.index(letter))
            if indices:
                return sorted(set(indices)), None, None
            return [0], None, _MISSING_ANSWER_WARNING

        letter = answer_entry.strip().upper()
        if letter not in labels:
            return None, (
                f"Answer {letter} for question {question_number} does not "
                "match any option"
            ), None
        return [labels.index(letter)], None, None

    # Neither method indicated a correct answer -- Respondus defaults to
    # treating choice A as correct, but warns about it rather than silently
    # accepting the question.
    return [0], None, _MISSING_ANSWER_WARNING


def _finalize_block(
    block: _RawBlock,
    difficulty: Literal["easy", "medium", "hard"],
    answer_entries: Optional[list[str]],
) -> ParsedQuestionBlock:
    issues: list[str] = []

    if block.question_number is None:
        issues.append("Missing question number")

    declared_type: Optional[str] = None
    if block.declared_type_raw is not None:
        raw_code = block.declared_type_raw
        normalized = "MR" if raw_code in ("MR", "MA") else raw_code
        if normalized not in _SUPPORTED_DECLARED_TYPES:
            return ParsedQuestionBlock(
                row=block.first_row,
                payload=None,
                source_meta=None,
                issues=[f"Unsupported question type ({raw_code})"],
            )
        declared_type = normalized

    question_text_parts: list[str] = [block.wording.strip()]

    # Each option is [label, text, starred, feedback]; feedback starts as
    # None and is filled in by an "@" line encountered right after it. A
    # list (not a tuple) so an already-appended entry can be mutated when
    # its feedback line follows.
    options: list[list] = []
    seen_option = False
    general_feedback_correct_parts: list[str] = []
    general_feedback_incorrect_parts: list[str] = []

    for row, raw_line in block.rest_lines:
        line = raw_line.strip()
        if not line:
            continue
        if _TITLE_RE.match(line):
            continue

        if line.startswith("~") or line.startswith("@"):
            # Needs a space after the symbol to count as real feedback (per
            # the Respondus format); without one it's noise, same as before.
            feedback_match = _FEEDBACK_LINE_RE.match(line)
            if feedback_match:
                symbol = feedback_match.group(1)
                text = feedback_match.group(2).strip()
                if text:
                    if seen_option:
                        # Per-choice feedback attaches to the choice it
                        # directly follows. Only "@" has a defined meaning
                        # here -- Respondus has no per-choice "~" form, so a
                        # "~" this late is dropped.
                        if symbol == "@" and options:
                            existing = options[-1][3]
                            options[-1][3] = f"{existing} {text}" if existing else text
                    elif symbol == "~":
                        general_feedback_correct_parts.append(text)
                    else:
                        general_feedback_incorrect_parts.append(text)
            continue

        option_match = _OPTION_RE.match(line)
        if option_match:
            seen_option = True
            starred = option_match.group(1) == "*"
            label = option_match.group(2).upper()
            text = option_match.group(3).strip()
            options.append([label, text, starred, None])
            continue

        if not seen_option:
            question_text_parts.append(line)
            continue

        issues.append(f"Unexpected content in question block (line {row})")

    question_text = " ".join(part for part in question_text_parts if part).strip()
    if not question_text:
        issues.append("Missing question text")

    general_feedback_correct = (
        " ".join(general_feedback_correct_parts) if general_feedback_correct_parts else None
    )
    general_feedback_incorrect = (
        " ".join(general_feedback_incorrect_parts) if general_feedback_incorrect_parts else None
    )

    # FR3.5: Type F = fill-in-the-blank / short answer. Letter lines are
    # accepted answer strings, not displayed MC options. When inline answers
    # are missing, fall back to the Answers: section — which may list multiple
    # synonym lines for the same question number, and/or comma-separated
    # synonyms on a single line.
    if declared_type == "F":
        # Feedback lines don't apply to Type: F (short answer); Points: still
        # does, so block.points still flows into payload_data below.
        accepted_texts = [text for _, text, _, _ in options if text.strip()]
        if not accepted_texts and answer_entries:
            accepted_texts = []
            for entry in answer_entries:
                accepted_texts.extend(
                    part.strip()
                    for part in re.split(r"[,;]+", entry)
                    if part.strip()
                )
        if len(accepted_texts) < 1:
            issues.append("Type: F requires at least one accepted answer")
        for _, text, _, _ in options:
            if not text:
                issues.append("Empty accepted answer text")
        if issues:
            return ParsedQuestionBlock(
                row=block.first_row, payload=None, source_meta=None, issues=issues
            )
        from app.schemas.questions import AcceptedAnswerCreate

        payload_data = {
            "question_text": question_text,
            "difficulty": difficulty,
            "topic": None,
            "learning_outcome": None,
            "status": "active",
            "question_type": "short_answer",
            "answer_options": [],
            "correct_option_indices": [],
            "accepted_answers": [
                AcceptedAnswerCreate(answer_text=text).model_dump()
                for text in accepted_texts
            ],
            "points": block.points,
        }
        try:
            payload = QuestionCreate.model_validate(payload_data)
        except ValidationError as exc:
            return ParsedQuestionBlock(
                row=block.first_row,
                payload=None,
                source_meta=None,
                issues=[exc.errors()[0]["msg"]],
            )
        source_meta = {
            "source_label": "Respondus",
            "source_exam_name": None,
            "source_year": None,
            "notes": (
                f"Imported from Respondus file (Type: F). "
                f"Question starts on line {block.first_row}."
            ),
        }
        return ParsedQuestionBlock(
            row=block.first_row,
            payload=payload,
            source_meta=source_meta,
            issues=[],
            warnings=list(block.warnings),
        )

    if len(options) < 2:
        issues.append("At least two answer options are required")

    labels = [label for label, _, _, _ in options]
    if len(set(labels)) != len(labels):
        issues.append("Duplicate answer option label")

    for label, text, _, _ in options:
        if not text:
            issues.append(f"Empty option text for option {label}")

    star_indices = [index for index, (_, _, starred, _) in enumerate(options) if starred]
    if len(star_indices) > 1 and declared_type != "MR":
        issues.append(
            "Multiple correct answers marked with * for a question not "
            "declared Type: MR"
        )

    if declared_type == "MR":
        q_type = "MR"
    elif _is_tf_choice_set(options):
        q_type = "TF"
    else:
        q_type = "MC"

    if issues:
        return ParsedQuestionBlock(row=block.first_row, payload=None, source_meta=None, issues=issues)

    # MC / TF / MR only ever consume one Answers: entry. If the list repeated
    # the same question number (valid for Type F synonyms), keep the last one
    # and surface a warning so the drop is visible.
    answer_entry = answer_entries[-1] if answer_entries else None
    extra_answer_warnings: list[str] = []
    if answer_entries and len(answer_entries) > 1:
        extra_answer_warnings.append(
            f"Multiple Answers: entries for question {block.question_number}; "
            "only the last one was used"
        )

    correct_indices, resolve_issue, resolve_warning = _resolve_correct_indices(
        q_type, labels, star_indices, answer_entry, block.question_number
    )
    if resolve_issue:
        return ParsedQuestionBlock(
            row=block.first_row, payload=None, source_meta=None, issues=[resolve_issue]
        )

    if q_type == "MR" and len(correct_indices) < 2:
        return ParsedQuestionBlock(
            row=block.first_row,
            payload=None,
            source_meta=None,
            issues=["Type: MR requires at least two correct answers"],
        )

    stored_type = {"MC": "mc", "TF": "tf", "MR": "ma"}[q_type]
    if q_type == "TF":
        # Canonicalize T/F / True/False spellings for schema + bank storage,
        # but keep whatever feedback the source attached to each choice.
        answer_options = [
            AnswerOptionCreate(option_text="True", feedback=options[0][3]),
            AnswerOptionCreate(option_text="False", feedback=options[1][3]),
        ]
    else:
        answer_options = [
            AnswerOptionCreate(option_text=text, feedback=feedback)
            for _, text, _, feedback in options
        ]
    payload_data = {
        "question_text": question_text,
        "difficulty": difficulty,
        "topic": None,
        "learning_outcome": None,
        "status": "active",
        "question_type": stored_type,
        "answer_options": answer_options,
        "correct_option_indices": correct_indices,
        "general_feedback_correct": general_feedback_correct,
        "general_feedback_incorrect": general_feedback_incorrect,
        "points": block.points,
    }

    try:
        payload = QuestionCreate.model_validate(payload_data)
    except ValidationError as exc:
        return ParsedQuestionBlock(
            row=block.first_row, payload=None, source_meta=None, issues=[exc.errors()[0]["msg"]]
        )

    source_meta = {
        "source_label": "Respondus",
        "source_exam_name": None,
        "source_year": None,
        "notes": f"Imported from Respondus file. Question starts on line {block.first_row}.",
    }

    warnings = list(block.warnings)
    warnings.extend(extra_answer_warnings)
    if resolve_warning:
        warnings.append(resolve_warning)

    return ParsedQuestionBlock(
        row=block.first_row,
        payload=payload,
        source_meta=source_meta,
        issues=[],
        warnings=warnings,
    )


def _parse_answers_section(
    numbered_answer_lines: list[tuple[int, str]],
) -> tuple[dict[int, list[str]], dict[int, int], list[QuestionImportRowError]]:
    """Returns (answers_map, entry_rows, warnings).

    answers_map maps each question number to a *list* of answer strings so
    Type F can keep multiple synonym lines for the same number. MC/TF/MR
    consumers take the last entry only.

    entry_rows mirrors answers_map's keys, holding the row of the *last*
    entry for that number -- used to point orphan-entry warnings at a line.

    A non-blank line that isn't a numbered entry ends the list. If nothing
    after it would have been a valid entry anyway (e.g. a trailing notes
    paragraph after the last real answer), that's expected and stays
    silent. But if a real entry follows -- the line interrupted the list
    rather than closing it -- silently dropping it would be indistinguishable
    from the answer simply being missing, so that case is warned same as a
    blank line.
    """
    answers_map: dict[int, list[str]] = {}
    entry_rows: dict[int, int] = {}
    warnings: list[QuestionImportRowError] = []
    for index, (row, raw_line) in enumerate(numbered_answer_lines):
        if not raw_line.strip():
            warnings.append(
                QuestionImportRowError(
                    row=row,
                    message=(
                        "Blank line in Answers: list; entries after this line "
                        "were not read"
                    ),
                )
            )
            return answers_map, entry_rows, warnings
        match = _ANSWERS_ENTRY_RE.match(raw_line.strip())
        if not match:
            remaining_has_entries = any(
                _ANSWERS_ENTRY_RE.match(later_line.strip())
                for _later_row, later_line in numbered_answer_lines[index + 1 :]
            )
            if remaining_has_entries:
                warnings.append(
                    QuestionImportRowError(
                        row=row,
                        message=(
                            "Unrecognized line in Answers: list; entries after "
                            "this line were not read"
                        ),
                    )
                )
                return answers_map, entry_rows, warnings
            break
        question_number = int(match.group(1))
        answers_map.setdefault(question_number, []).append(match.group(2).strip())
        entry_rows[question_number] = row
    return answers_map, entry_rows, warnings


def _build_raw_blocks(
    raw_body_lines: list[str],
) -> tuple[list[_RawBlock], list[QuestionImportRowError]]:
    # [img: ...] tags are stripped per line (rather than in one global pass
    # over the whole file) so each occurrence's warning can be attached to
    # whichever question the line ends up belonging to.
    body_lines: list[str] = []
    line_warnings: dict[int, list[str]] = {}
    for line_index, raw_line in enumerate(raw_body_lines):
        stripped_line, warnings = _strip_img_tags(raw_line)
        body_lines.append(stripped_line)
        if warnings:
            line_warnings[line_index + 1] = warnings

    raw_blocks: list[_RawBlock] = []
    file_warnings: list[QuestionImportRowError] = []
    current: Optional[_RawBlock] = None
    current_seen_option = False
    pending_type_raw: Optional[str] = None
    pending_type_row: Optional[int] = None
    # Unlike Type:, a Points: value is never "pending" for just the next
    # question -- it applies from here on until another Points: line
    # changes it, so it's tracked as running state rather than reset per
    # block.
    current_points: Optional[float] = None

    def _discard_pending_type() -> None:
        # A "Type:" declaration only ever applies to the question number
        # line immediately after it. If something else happens first --
        # another Type: line, or the file simply ends -- it's discarded
        # with no question to attach it to, which would otherwise look
        # like the type was never declared at all.
        if pending_type_raw is not None:
            file_warnings.append(
                QuestionImportRowError(
                    row=pending_type_row,
                    message=(
                        f"Type: {pending_type_raw} declaration on line "
                        f"{pending_type_row} was never followed by a question "
                        "number line and was discarded"
                    ),
                )
            )

    total = len(body_lines)
    index = 0
    while index < total:
        offset = index + 1
        raw_line = body_lines[index]
        stripped = raw_line.strip()

        type_match = _TYPE_DECL_RE.match(stripped) if stripped else None
        if type_match:
            # A "Type:" line always starts a new question block -- it is
            # never trailing content of whatever came before it.
            if current is not None:
                raw_blocks.append(current)
                current = None
            _discard_pending_type()
            pending_type_raw = type_match.group(1).upper()
            pending_type_row = offset
            index += 1
            continue

        points_match = _POINTS_RE.match(stripped) if stripped else None
        if points_match:
            # A Points: line is always fully consumed as a directive -- it
            # never becomes part of any block's rest_lines, and it neither
            # opens nor closes a question block itself.
            value_match = _POINTS_VALUE_RE.match(stripped)
            if value_match:
                current_points = float(value_match.group(1))
            else:
                file_warnings.append(
                    QuestionImportRowError(
                        row=offset,
                        message=(
                            f"Points: line on line {offset} has no valid "
                            "numeric value and was ignored"
                        ),
                    )
                )
            index += 1
            continue

        num_match = _QUESTION_START_RE.match(stripped) if stripped else None
        if num_match:
            if current is not None:
                raw_blocks.append(current)
            current = _RawBlock(
                declared_type_raw=pending_type_raw,
                first_row=pending_type_row if pending_type_raw is not None else offset,
                question_number=int(num_match.group(1)),
                wording=num_match.group(2),
                warnings=line_warnings.get(offset, []),
                points=current_points,
            )
            current_seen_option = False
            pending_type_raw = None
            pending_type_row = None
            index += 1
            continue

        if _is_discardable_content_line(stripped):
            if current is not None:
                current.rest_lines.append((offset, raw_line))
                current.warnings.extend(line_warnings.get(offset, []))
            index += 1
            continue

        if _OPTION_RE.match(stripped):
            if current is not None:
                current.rest_lines.append((offset, raw_line))
                current.warnings.extend(line_warnings.get(offset, []))
                current_seen_option = True
            # else: an option line with no block open at all is ignored,
            # same as any other stray content before the first question.
            index += 1
            continue

        # A genuine stray content line: not blank/title/points/feedback, not
        # an option, not a type/number delimiter.
        next_is_option = (
            index + 1 < total and bool(_OPTION_RE.match(body_lines[index + 1].strip()))
        )

        if current is not None and current_seen_option and next_is_option:
            # Immediately followed by option lines, after the current
            # question already had options of its own -- this starts a NEW
            # question missing its number, rather than becoming unattributed
            # trailing content that merges its options into the current one.
            raw_blocks.append(current)
            current = _RawBlock(
                declared_type_raw=None,
                first_row=offset,
                question_number=None,
                wording=stripped,
                warnings=line_warnings.get(offset, []),
                points=current_points,
            )
            current_seen_option = False
            index += 1
            continue

        if current is not None:
            current.rest_lines.append((offset, raw_line))
            current.warnings.extend(line_warnings.get(offset, []))
        index += 1

    if current is not None:
        raw_blocks.append(current)

    _discard_pending_type()

    return raw_blocks, file_warnings


def parse_question_respondus(
    content: bytes,
    difficulties: dict[int, Literal["easy", "medium", "hard"]],
) -> tuple[list[ParsedQuestionBlock], list[QuestionImportRowError], list[QuestionImportRowError]]:
    """Returns (blocks, file_errors, file_warnings).

    Like AIKEN and Blackboard, Respondus has no per-question difficulty
    field, so the caller resolves one per question ahead of time and passes
    it here as `difficulties`, keyed by each question's 1-based position
    among ALL located questions (valid or not). A question with no entry in
    the map falls back to "medium" defensively.

    file_errors is only non-empty for whole-file problems (empty, or no
    question could be located at all) -- in every other case every located
    question, valid or not, is returned in blocks.

    file_warnings holds file-level (not per-question) notices that never
    block the import, such as a blank line ending the "Answers:" list early.
    """
    text = decode_import_text(content)

    text = _strip_html_blocks(text)

    if not text.strip():
        return [], [QuestionImportRowError(row=1, message="Respondus file is empty")], []

    lines = text.splitlines()

    answers_header_index = None
    for index, raw_line in enumerate(lines):
        if _ANSWERS_HEADER_RE.match(raw_line.strip()):
            answers_header_index = index
            break

    file_warnings: list[QuestionImportRowError] = []
    if answers_header_index is not None:
        body_lines = lines[:answers_header_index]
        numbered_answer_lines = [
            (index + 1, raw_line)
            for index, raw_line in enumerate(lines)
            if index > answers_header_index
        ]
        answers_map, entry_rows, answers_warnings = _parse_answers_section(numbered_answer_lines)
        file_warnings.extend(answers_warnings)
    else:
        body_lines = lines
        answers_map = {}
        entry_rows = {}

    raw_blocks, block_warnings = _build_raw_blocks(body_lines)
    file_warnings.extend(block_warnings)

    if not raw_blocks:
        return [], [QuestionImportRowError(row=1, message="Respondus file has no question rows")], []

    known_question_numbers = {
        block.question_number for block in raw_blocks if block.question_number is not None
    }
    for question_number in sorted(set(answers_map) - known_question_numbers):
        file_warnings.append(
            QuestionImportRowError(
                row=entry_rows[question_number],
                message=(
                    f"Answers: entry for question {question_number} does not "
                    "match any question in the file and was ignored"
                ),
            )
        )

    blocks = [
        _finalize_block(
            block,
            difficulties.get(position, "medium"),
            answers_map.get(block.question_number),
        )
        for position, block in enumerate(raw_blocks, start=1)
    ]
    return blocks, [], file_warnings

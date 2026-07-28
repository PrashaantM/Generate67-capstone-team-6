"""Fresh-init ordering: question_type must exist before views use it."""

from pathlib import Path
import re


INIT_DIR = Path(__file__).resolve().parents[2] / "infrastructure" / "database" / "init"


def _init_files() -> list[Path]:
    return sorted(INIT_DIR.glob("*.sql"))


def test_available_questions_by_pool_does_not_use_question_type_before_column_exists():
    """
    Docker runs init/*.sql in filename order. Script 12 used to create
    available_questions_by_pool with q.question_type before script 22 added
    the column — that breaks fresh database initialization.
    """
    column_added_in: str | None = None
    view_uses_type_in: list[str] = []

    add_column_re = re.compile(
        r"ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+question_type\b",
        re.IGNORECASE,
    )
    # A view/select that references q.question_type (or question.question_type).
    uses_type_re = re.compile(
        r"(?:q|question)\.question_type\b",
        re.IGNORECASE,
    )

    for path in _init_files():
        text = path.read_text()
        code_only = "\n".join(
            line.split("--", 1)[0] for line in text.splitlines()
        )
        if column_added_in is None and add_column_re.search(code_only):
            column_added_in = path.name
        if uses_type_re.search(code_only):
            view_uses_type_in.append(path.name)

    assert column_added_in is not None, (
        "No init script adds question.question_type"
    )
    for name in view_uses_type_in:
        assert name >= column_added_in, (
            f"{name} references question_type before it is added in "
            f"{column_added_in} (fresh Docker init would fail)"
        )


def test_init_22_recreates_available_questions_by_pool_with_type_filter():
    text = (INIT_DIR / "22_question_short_answer_cloze.sql").read_text()
    assert "CREATE OR REPLACE VIEW available_questions_by_pool" in text
    assert "IN ('mc', 'ma', 'tf')" in text


def test_parametric_init_12_no_longer_references_question_type_column():
    text = (INIT_DIR / "12_parametric_exam_enhancements.sql").read_text()
    # Strip SQL line comments so prose cannot trip the regression.
    code_only = "\n".join(
        line.split("--", 1)[0] for line in text.splitlines()
    )
    assert "question_type" not in code_only

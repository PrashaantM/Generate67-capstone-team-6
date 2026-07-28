import os
from contextlib import asynccontextmanager, contextmanager
from unittest.mock import AsyncMock
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
from app.database import get_db
from app.parsers.question_csv import parse_question_csv
from app.routers.questions import router as questions_router

"""
Tests for Feature 9: Question Import (CSV).

Endpoints under test:
    POST /api/v1/banks/{bank_id}/questions/import
"""

if not os.environ.get("DATABASE_URL"):
    os.environ["DATABASE_URL"] = "postgresql://test:test@localhost:5432/test"

if not os.environ.get("JWT_SECRET_KEY"):
    os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-unit-tests"

SECRET_KEY = os.environ["JWT_SECRET_KEY"]

app_under_test = FastAPI()
app_under_test.include_router(questions_router, prefix="/api/v1")


def make_instructor_token(user_id: int = 1) -> str:
    return jwt.encode(
        {"sub": str(user_id), "role": "instructor"},
        SECRET_KEY,
        algorithm="HS256",
    )


INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(1)}"}
OTHER_INSTRUCTOR_HEADERS = {"Authorization": f"Bearer {make_instructor_token(99)}"}


def _csv_bytes(content: str) -> bytes:
    return content.encode("utf-8")


VALID_CSV = _csv_bytes(
    "prompt,option_a,option_b,option_c,option_d,correct,labels,difficulty\n"
    '"What is 2+2?",4,3,5,6,A,Arithmetic,easy\n'
    '"Capital of France?",London,Paris,Berlin,Madrid,B,Geography;Europe,medium\n'
)


@contextmanager
def db_override(mock_db):
    async def _override():
        yield mock_db

    prev = app_under_test.dependency_overrides.get(get_db)
    app_under_test.dependency_overrides[get_db] = _override
    try:
        yield mock_db
    finally:
        if prev is not None:
            app_under_test.dependency_overrides[get_db] = prev
        else:
            app_under_test.dependency_overrides.pop(get_db, None)


@pytest.fixture
def client():
    with TestClient(app_under_test, raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def _default_db():
    with db_override(AsyncMock()):
        yield


@asynccontextmanager
async def _fake_transaction():
    yield


def _install_transaction_mock(mock_db):
    mock_db.transaction = lambda: _fake_transaction()


def _active_bank_side_effect(owner_id: int = 1):
    async def side(query, *args):
        # questions._get_active_owned_bank now validates bank/course
        # existence here; the instructor -> course access check itself has
        # moved to a separate fetchval lookup (see _access_fetchval_side_effect),
        # mirroring app.services.bank_access.can_edit_bank.
        if "FROM question_bank qb" in query and "JOIN course c" in query:
            return {
                "bank_id": args[0],
                "bank_status": "active",
                "course_status": "active",
                "course_id": 1,
            }

        if "INSERT INTO question (" in query:
            question_id = getattr(side, "next_id", 10)
            side.next_id = question_id + 1
            return {
                "question_id": question_id,
                "question_text": args[0],
                "difficulty": args[1],
                "topic": args[2],
                "learning_outcome": args[3],
                "status": args[4],
            }
        if "INSERT INTO answer_option" in query:
            return {
                "answer_option_id": 1,
                "option_text": args[1],
                "default_label": args[2],
                "is_correct": args[3],
            }
        return None

    side.next_id = 10
    return side


def _access_fetchval_side_effect(owner_id: int = 1):
    """Simulates app.services.bank_access.get_bank_permission/user_can_access_course
    for a bank whose creator is owner_id and which has no active shares."""

    async def side(query, *args):
        if "user_can_access_course" in query:
            instructor_id = args[-1]
            return instructor_id == owner_id
        if "created_by_user_id" in query:
            return owner_id
        return None

    return side


def _configure_owned_bank(mock_db, owner_id: int = 1):
    mock_db.fetchrow.side_effect = _active_bank_side_effect(owner_id)
    mock_db.fetchval.side_effect = _access_fetchval_side_effect(owner_id)


class TestParseQuestionCsv:
    def test_parses_valid_csv(self):
        rows, errors = parse_question_csv(VALID_CSV)

        assert errors == []
        assert len(rows) == 2
        assert rows[0][1].question_text == "What is 2+2?"
        assert rows[0][1].correct_option_indices == [0]
        assert rows[1][1].correct_option_indices == [1]

    def test_parses_multi_answer_correct(self):
        csv_content = _csv_bytes(
            'prompt,option_a,option_b,option_c,correct,difficulty\n'
            '"Pick primes",2,4,6,"A,C",easy\n'
        )

        rows, errors = parse_question_csv(csv_content)

        assert errors == []
        assert rows[0][1].question_type == "ma"
        assert rows[0][1].correct_option_indices == [0, 2]

    def test_parses_source_metadata_columns(self):
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty,"
            "source_label,source_exam_name,source_year,notes\n"
            '"What year?",2020,2021,A,easy,Final 2024,COSC 499,2024,Imported from legacy exam\n'
        )

        rows, errors = parse_question_csv(csv_content)

        assert errors == []
        assert len(rows) == 1
        _, _, source_meta, _ = rows[0]
        assert source_meta == {
            "source_label": "Final 2024",
            "source_exam_name": "COSC 499",
            "source_year": 2024,
            "notes": "Imported from legacy exam",
        }

    def test_rejects_missing_required_column(self):
        csv_content = _csv_bytes("prompt,option_a,option_b\none,two,three\n")

        rows, errors = parse_question_csv(csv_content)

        assert rows == []
        assert errors[0].row == 1
        assert "correct" in errors[0].message

    def test_rejects_empty_file(self):
        rows, errors = parse_question_csv(b"")

        assert rows == []
        assert errors[0].message == "CSV file is empty"

    def test_falls_back_to_cp1252_for_a_non_utf8_file(self):
        content = (
            "prompt,option_a,option_b,correct,difficulty\n"
            "Café question?,Oui,Non,A,easy\n"
        ).encode("cp1252")

        rows, errors = parse_question_csv(content)

        assert errors == []
        assert len(rows) == 1
        _row_number, payload, _source_meta, _label_names = rows[0]
        assert payload.question_text == "Café question?"

    def test_rejects_blank_prompt(self):
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty\n"
            ",yes,no,A,easy\n"
        )

        rows, errors = parse_question_csv(csv_content)

        assert rows == []
        assert errors[0].row == 2
        assert "prompt" in errors[0].message

    def test_rejects_invalid_correct_letter(self):
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty\n"
            "Question?,yes,no,Z,easy\n"
        )

        rows, errors = parse_question_csv(csv_content)

        assert rows == []
        assert errors[0].row == 2
        assert "Correct answer Z" in errors[0].message

    def test_rejects_invalid_difficulty(self):
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty\n"
            "Question?,yes,no,A,impossible\n"
        )

        rows, errors = parse_question_csv(csv_content)

        assert rows == []
        assert "difficulty" in errors[0].message

    def test_rejects_duplicate_answer_option_text(self):
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,option_c,correct,difficulty\n"
            "Capital of France?,Paris,London,paris,A,easy\n"
        )

        rows, errors = parse_question_csv(csv_content)

        assert rows == []
        assert errors[0].row == 2
        assert "duplicate text" in errors[0].message

    def test_skips_blank_rows(self):
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty\n"
            ",,,,\n"
            "Question?,yes,no,A,easy\n"
        )

        rows, errors = parse_question_csv(csv_content)

        assert errors == []
        assert len(rows) == 1

    def test_parses_labels_column_into_trimmed_name_list(self):
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty,labels\n"
            'Question?,yes,no,A,easy," Algebra ; algebra ;Geometry"\n'
        )

        rows, errors = parse_question_csv(csv_content)

        assert errors == []
        assert len(rows) == 1
        _, _, _, label_names = rows[0]
        # Case-insensitive dedup keeps the first-seen casing.
        assert label_names == ["Algebra", "Geometry"]

    def test_missing_labels_column_yields_empty_list(self):
        rows, errors = parse_question_csv(VALID_CSV_NO_LABELS)

        assert errors == []
        _, _, _, label_names = rows[0]
        assert label_names == []

    def test_rejects_label_name_over_100_characters_as_row_error(self):
        """A label name longer than question_label.name's VARCHAR(100) must
        be caught as a row-level import error, not reach Postgres and raise
        a truncation error at insert time."""
        too_long_name = "A" * 101
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty,labels\n"
            f"Question?,yes,no,A,easy,{too_long_name}\n"
        )

        rows, errors = parse_question_csv(csv_content)

        assert rows == []
        assert len(errors) == 1
        assert "100 characters" in errors[0].message

    def test_accepts_label_name_at_exactly_100_characters(self):
        exactly_100 = "A" * 100
        csv_content = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty,labels\n"
            f"Question?,yes,no,A,easy,{exactly_100}\n"
        )

        rows, errors = parse_question_csv(csv_content)

        assert errors == []
        _, _, _, label_names = rows[0]
        assert label_names == [exactly_100]


class FakeImportWithLabelsDB:
    """Stateful fake covering question creation + label reuse-or-create.

    Combines the question/answer_option insert simulation from
    _active_bank_side_effect with real relational semantics for
    question_label/question_label_assignment (see FakeLabelDB in
    test_question_labels_service.py for the same pattern).
    """

    def __init__(self, *, existing_labels: list[dict] | None = None):
        self.owner_id = 1
        self.course_id = 42
        self.next_question_id = 100
        self.labels: dict[int, dict] = {label["label_id"]: label for label in (existing_labels or [])}
        self.assignments: set[tuple[int, int]] = set()
        self._next_label_id = max([l["label_id"] for l in self.labels.values()], default=0) + 1

    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "FROM question_bank qb" in query and "JOIN course c" in query:
            return {
                "bank_id": args[0],
                "bank_status": "active",
                "course_status": "active",
                "course_id": self.course_id,
            }

        if "INSERT INTO question (" in query:
            question_id = self.next_question_id
            self.next_question_id += 1
            return {
                "question_id": question_id,
                "question_text": args[0],
                "difficulty": args[1],
                "topic": args[2],
                "learning_outcome": args[3],
                "status": args[4],
            }

        if "INSERT INTO answer_option" in query:
            return {
                "answer_option_id": 1,
                "option_text": args[1],
                "default_label": args[2],
                "is_correct": args[3],
            }

        if query.strip().startswith("SELECT") and "scope_type = 'course'" in query:
            course_id, name = args
            for label in self.labels.values():
                if (
                    label["scope_type"] == "course"
                    and label["course_id"] == course_id
                    and label["name"].lower() == name.lower()
                ):
                    return label
            return None

        if "WHERE label_id = $1" in query and query.strip().startswith("SELECT"):
            return self.labels.get(args[0])

        if "INSERT INTO question_label (" in query:
            name, description, color, scope_type, course_id, created_by_user_id = args
            for label in self.labels.values():
                if (
                    label["scope_type"] == scope_type
                    and label.get("course_id") == course_id
                    and label["name"].lower() == name.lower()
                ):
                    return None
            label_id = self._next_label_id
            self._next_label_id += 1
            label = {
                "label_id": label_id,
                "name": name,
                "description": description,
                "color": color,
                "scope_type": scope_type,
                "course_id": course_id,
                "usage_count": 0,
                "created_at": "2026-01-01T00:00:00",
            }
            self.labels[label_id] = label
            return label

        if "INSERT INTO question_label_assignment" in query:
            question_id, label_id = args
            key = (question_id, label_id)
            if key in self.assignments:
                return None
            self.assignments.add(key)
            return {"question_label_assignment_id": len(self.assignments)}

        return None

    async def fetch(self, query, *args):
        return []

    async def fetchval(self, query, *args):
        if "created_by_user_id" in query:
            return self.owner_id
        if "permission FROM question_bank_share" in query:
            return None
        if "user_can_access_course" in query:
            instructor_id = args[-1]
            return instructor_id == self.owner_id
        return None

    async def execute(self, query, *args):
        if query.strip().startswith("UPDATE question_label") and "usage_count" in query:
            (label_id,) = args
            if label_id in self.labels:
                self.labels[label_id]["usage_count"] = sum(
                    1 for (_, lid) in self.assignments if lid == label_id
                )
        return "OK"


VALID_CSV_NO_LABELS = _csv_bytes(
    "prompt,option_a,option_b,correct,difficulty\n"
    "Question?,yes,no,A,easy\n"
)


class TestImportQuestionsCsv:
    def test_import_valid_csv_returns_201_with_count(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)
        _configure_owned_bank(mock_db, 1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 2
        assert body["errors"] == []

    def test_import_requires_auth(self, client):
        response = client.post(
            "/api/v1/banks/5/questions/import",
            files={"file": ("questions.csv", VALID_CSV, "text/csv")},
        )

        assert response.status_code == 403

    def test_import_rejects_unknown_bank(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/999/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 404

    def test_import_rejects_other_instructors_bank(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, owner_id=1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=OTHER_INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 404

    def test_import_rejects_missing_column_header(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)
        bad_csv = _csv_bytes("prompt,option_a,option_b\none,two,three\n")

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert body["errors"]

    def test_import_rejects_invalid_correct_row(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)
        bad_csv = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty\n"
            "Question?,yes,no,Z,easy\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["errors"]
        assert errors[0]["row"] == 2

    def test_import_rejects_duplicate_answer_option_text(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)
        bad_csv = _csv_bytes(
            "prompt,option_a,option_b,option_c,correct,difficulty\n"
            "Capital of France?,Paris,London,paris,A,easy\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        errors = response.json()["errors"]
        assert errors[0]["row"] == 2
        assert "duplicate text" in errors[0]["message"]

    def test_import_preserves_source_metadata_in_bank_link(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)
        _configure_owned_bank(mock_db, 1)
        csv_with_meta = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty,"
            "source_label,source_exam_name,source_year,notes\n"
            '"What year?",2020,2021,A,easy,Final 2024,COSC 499,2024,Imported from legacy exam\n'
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", csv_with_meta, "text/csv")},
            )

        assert response.status_code == 201

        bank_link_calls = [
            call
            for call in mock_db.execute.call_args_list
            if call.args and "INSERT INTO question_bank_question" in call.args[0]
        ]
        assert len(bank_link_calls) == 1
        args = bank_link_calls[0].args
        assert args[1] == 5
        assert args[3] == "Final 2024"
        assert args[4] == "COSC 499"
        assert args[5] == 2024
        assert args[6] == "Imported from legacy exam"

    def test_import_rejects_empty_file(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", b"", "text/csv")},
            )

        assert response.status_code == 400
        body = response.json()
        assert set(body) == {"added", "errors"}
        assert body["added"] == 0
        assert isinstance(body["errors"], list)
        assert body["errors"]
        assert set(body["errors"][0]) == {"row", "message"}
        assert body["errors"][0]["row"] == 1
        assert isinstance(body["errors"][0]["message"], str)

    def test_import_does_not_insert_when_validation_fails(self, client):
        mock_db = AsyncMock()
        transaction_called = False

        @asynccontextmanager
        async def _tracking_transaction():
            nonlocal transaction_called
            transaction_called = True
            yield

        mock_db.transaction = _tracking_transaction
        _configure_owned_bank(mock_db, 1)
        bad_csv = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty\n"
            "Question?,yes,no,Z,easy\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", bad_csv, "text/csv")},
            )

        assert response.status_code == 400
        assert transaction_called is False

    def test_import_rejects_unsupported_file_extension(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.docx", b"bad", "application/octet-stream")},
            )

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert "Unsupported import format" in body["errors"][0]["message"]

    def test_import_creates_missing_labels(self, client):
        """No labels exist yet in the course -- both label names get created."""
        mock_db = FakeImportWithLabelsDB()

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 201
        assert response.json()["added"] == 2

        label_names = {label["name"] for label in mock_db.labels.values()}
        assert label_names == {"Arithmetic", "Geography", "Europe"}
        assert all(label["course_id"] == mock_db.course_id for label in mock_db.labels.values())

    def test_import_reuses_existing_labels(self, client):
        """A label matching an existing course label (case-insensitively) is reused, not duplicated."""
        mock_db = FakeImportWithLabelsDB(
            existing_labels=[
                {
                    "label_id": 1,
                    "name": "arithmetic",
                    "description": None,
                    "color": None,
                    "scope_type": "course",
                    "course_id": 42,
                    "usage_count": 0,
                    "created_at": "2026-01-01T00:00:00",
                }
            ]
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_CSV, "text/csv")},
            )

        assert response.status_code == 201

        # "Arithmetic" (row 1) reused the existing "arithmetic" label rather
        # than creating a second, near-duplicate one.
        arithmetic_labels = [l for l in mock_db.labels.values() if l["name"].lower() == "arithmetic"]
        assert len(arithmetic_labels) == 1
        assert arithmetic_labels[0]["label_id"] == 1
        assert arithmetic_labels[0]["usage_count"] == 1

        # "Geography" and "Europe" (row 2) were newly created.
        assert {l["name"] for l in mock_db.labels.values()} == {"arithmetic", "Geography", "Europe"}


def test_parser_rejects_duplicate_normalized_headers():
    csv_content = _csv_bytes(
        "prompt,option_a,option_b,correct, CORRECT \n"
        "Question?,yes,no,A,B\n"
    )

    rows, errors = parse_question_csv(csv_content)

    assert rows == []
    assert errors[0].row == 1
    assert "Duplicate column header" in errors[0].message


def test_parser_rejects_non_contiguous_option_columns():
    csv_content = _csv_bytes(
        "prompt,option_a,option_b,option_c,option_d,correct,difficulty\n"
        "Question?,yes,no,,maybe,D,easy\n"
    )

    rows, errors = parse_question_csv(csv_content)

    assert rows == []
    assert errors[0].row == 2
    assert "contiguous" in errors[0].message


def test_parser_rejects_row_with_extra_values():
    csv_content = _csv_bytes(
        "prompt,option_a,option_b,correct,difficulty\n"
        "Question?,yes,no,A,unexpected,easy\n"
    )

    rows, errors = parse_question_csv(csv_content)

    assert rows == []
    assert errors[0].row == 2
    assert "more values" in errors[0].message

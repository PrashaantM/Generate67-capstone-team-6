import json
import os
from contextlib import asynccontextmanager, contextmanager
from unittest.mock import AsyncMock
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt
from app.database import get_db
from app.parsers.common import UNKNOWN_FORMAT_MESSAGE
from app.parsers.question_import_dispatch import (
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_QUESTION_BLOCKS,
)
from app.parsers.respondus_binary import DOC_UNSUPPORTED_MESSAGE
from app.routers.questions import router as questions_router

"""
Tests for Feature 9: Question Import.

Endpoints under test:
    POST /api/v1/banks/{bank_id}/questions/import

Format selection mirrors the new-bank endpoint (see
test_question_bank_import.py): .csv is Respondus CSV, everything else is
AIKEN/Blackboard/Respondus text. The parsers themselves are covered by
test_question_respondus_csv.py and friends -- these tests cover the endpoint
around them.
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


# Respondus CSV: Type, Title/ID, Points, Question Wording, Correct Answer,
# then Choice 1..N (see app/parsers/question_respondus_csv.py).
VALID_RESPONDUS_CSV = _csv_bytes(
    'MC,,,"What is 2+2?",B,3,4\n'
    'MC,,,"Capital of France?",B,London,Paris\n'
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



class TestImportQuestionsRespondusCsv:
    """A .csv upload is Respondus CSV here, exactly as on the new-bank
    endpoint -- the same file means the same thing at either entry point."""

    def test_import_valid_csv_returns_201_with_count(self, client):
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)
        _configure_owned_bank(mock_db, 1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_RESPONDUS_CSV, "text/csv")},
            )

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 2
        assert body["errors"] == []

    def test_import_requires_auth(self, client):
        response = client.post(
            "/api/v1/banks/5/questions/import",
            files={"file": ("questions.csv", VALID_RESPONDUS_CSV, "text/csv")},
        )

        assert response.status_code == 403

    def test_import_rejects_unknown_bank(self, client):
        mock_db = AsyncMock()
        mock_db.fetchrow.return_value = None

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/999/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_RESPONDUS_CSV, "text/csv")},
            )

        assert response.status_code == 404

    def test_import_rejects_other_instructors_bank(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, owner_id=1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=OTHER_INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", VALID_RESPONDUS_CSV, "text/csv")},
            )

        assert response.status_code == 404

    def test_generic_prompt_option_layout_is_no_longer_a_csv_format(self, client):
        """The removed in-house prompt/option_a layout now parses as Respondus
        CSV, which finds no usable record in it, rather than being imported."""
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)
        _configure_owned_bank(mock_db, 1)
        generic_csv = _csv_bytes(
            "prompt,option_a,option_b,correct,difficulty\n"
            "Question?,yes,no,A,easy\n"
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", generic_csv, "text/csv")},
            )

        assert response.status_code == 400
        assert response.json()["added"] == 0

    def test_invalid_records_are_skipped_and_valid_ones_still_imported(self, client):
        """CSV is lenient here now, matching every other format -- a bad record
        no longer blocks the whole file the way the in-house CSV did."""
        mock_db = AsyncMock()
        _install_transaction_mock(mock_db)
        _configure_owned_bank(mock_db, 1)
        mixed_csv = _csv_bytes(
            'MC,,,"What is 2+2?",B,3,4\n'
            'ES,,,"Write an essay about recursion.",\n'
        )

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", mixed_csv, "text/csv")},
            )

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 1
        assert len(body["skipped"]) == 1
        assert body["skipped"][0]["question_number"] == 2

    def test_import_rejects_csv_with_too_many_rows(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)
        row = 'MC,,,Question?,A,x,y\n'
        big_csv = _csv_bytes(row * (MAX_IMPORT_QUESTION_BLOCKS + 1))

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", big_csv, "text/csv")},
            )

        assert response.status_code == 400
        assert str(MAX_IMPORT_QUESTION_BLOCKS) in response.json()["detail"]
        assert not any(
            "INSERT INTO question" in str(call.args[0])
            for call in mock_db.fetchrow.call_args_list
        )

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
        assert set(body) == {"added", "errors", "skipped", "warnings", "file_warnings"}
        assert body["added"] == 0
        assert isinstance(body["errors"], list)
        assert body["errors"]
        assert set(body["errors"][0]) == {"row", "message"}
        assert isinstance(body["errors"][0]["message"], str)

    def test_import_does_not_insert_when_nothing_parses(self, client):
        mock_db = AsyncMock()
        transaction_called = False

        @asynccontextmanager
        async def _tracking_transaction():
            nonlocal transaction_called
            transaction_called = True
            yield

        mock_db.transaction = _tracking_transaction
        _configure_owned_bank(mock_db, 1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.csv", b"", "text/csv")},
            )

        assert response.status_code == 400
        assert transaction_called is False

    def test_import_rejects_undetectable_content(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={
                    "file": (
                        "questions.xyz",
                        b"just some prose\nwith no options\n",
                        "application/octet-stream",
                    )
                },
            )

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert body["errors"][0]["message"] == UNKNOWN_FORMAT_MESSAGE

    def test_import_rejects_malformed_docx(self, client):
        # A .docx upload is a supported extension (Respondus text extracted
        # from the document) -- a file that isn't a real .docx (zip) archive
        # fails at extraction, not with a blanket "unsupported format".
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
        assert "Could not read DOCX file" in body["errors"][0]["message"]

    def test_import_rejects_doc_extension(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, 1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                files={"file": ("questions.doc", b"not a real doc file", "application/msword")},
            )

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert body["errors"][0]["message"] == DOC_UNSUPPORTED_MESSAGE


VALID_AIKEN = (
    "What is 2+2?\n"
    "A. 3\n"
    "B. 4\n"
    "ANSWER: B\n"
    "\n"
    "What is the capital of France?\n"
    "A. London\n"
    "B. Paris\n"
    "C. Berlin\n"
    "ANSWER: B\n"
)


class NonCsvImportFakeDB:
    """Stateful fake for the AIKEN/Blackboard/Respondus append-import tests.

    Answers the same bank/course lookup (_get_active_owned_bank) and
    access-check (can_edit_bank) queries as _active_bank_side_effect /
    _access_fetchval_side_effect above, and records each question insert so
    per-block difficulty can be asserted -- mirroring ImportFakePool in
    test_question_bank_import.py, adapted for appending into an existing
    bank_id rather than creating one.
    """

    def __init__(self, *, owner_id: int = 1, course_id: int = 1):
        self.owner_id = owner_id
        self.course_id = course_id
        self.question_inserts: list[dict] = []
        self.execute_calls: list[tuple] = []
        self._next_question_id = 100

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
            question_id = self._next_question_id
            self._next_question_id += 1
            self.question_inserts.append({"question_text": args[0], "difficulty": args[1]})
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

    async def fetchval(self, query, *args):
        if "user_can_access_course" in query:
            instructor_id = args[-1]
            return instructor_id == self.owner_id
        if "created_by_user_id" in query:
            return self.owner_id
        return None

    async def execute(self, query, *args):
        self.execute_calls.append((query, args))
        return "INSERT 1"


def _upload_non_csv(
    client,
    bank_id=5,
    *,
    content=VALID_AIKEN,
    filename="bank.txt",
    difficulties=None,
    skip_positions=None,
    **fields,
):
    files = {"file": (filename, content.encode("utf-8"), "text/plain")}
    data = {**fields}
    if difficulties is not None:
        data["difficulties"] = json.dumps(difficulties)
    if skip_positions is not None:
        data["skip_positions"] = json.dumps(skip_positions)
    return client.post(
        f"/api/v1/banks/{bank_id}/questions/import",
        headers=INSTRUCTOR_HEADERS,
        data=data,
        files=files,
    )


class TestImportQuestionsNonCsv:
    """The AIKEN/Blackboard/Respondus append path added alongside the
    original CSV-only import. Parsing is lenient here (invalid blocks are
    skipped and reported, valid ones still import), matching the /banks/import
    (new-bank) endpoint -- unlike the CSV path above, which is strict
    all-or-nothing."""

    def test_aiken_content_is_detected_and_imported(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN, filename="bank.txt")

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 2
        assert body["skipped"] == []

    def test_blackboard_content_is_detected_and_imported(self, client):
        mock_db = NonCsvImportFakeDB()
        content = "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n"

        with db_override(mock_db):
            response = _upload_non_csv(client, content=content, filename="bank.txt")

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 1
        assert body["skipped"] == []

    def test_respondus_content_is_detected_and_imported_with_warning(self, client):
        mock_db = NonCsvImportFakeDB()
        # No starred/Answers-list correct choice indicated -- Respondus
        # defaults to A and reports it as a warning, not an error.
        content = "1. What is 2+2?\nA. 3\nB. 4\n"

        with db_override(mock_db):
            response = _upload_non_csv(client, content=content, filename="bank.txt")

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 1
        assert body["skipped"] == []
        assert len(body["warnings"]) == 1
        assert body["warnings"][0]["question_number"] == 1
        assert "defaulted to A" in body["warnings"][0]["message"]

    def test_rtf_extension_is_extracted_and_parsed_as_respondus_text(self, client):
        mock_db = NonCsvImportFakeDB()
        rtf = (
            r"{\rtf1\ansi\deff0"
            r"\f0\fs24 1. What is 2+2?\par "
            r"A. 3\par "
            r"*B. 4\par"
            r"}"
        )

        with db_override(mock_db):
            response = _upload_non_csv(client, content=rtf, filename="bank.rtf")

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 1
        assert body["skipped"] == []

    def test_docx_extension_is_extracted_and_parsed_as_respondus_text(self, client):
        import io

        from docx import Document

        document = Document()
        document.add_paragraph("1. What is 2+2?")
        document.add_paragraph("A. 3")
        document.add_paragraph("*B. 4")
        buffer = io.BytesIO()
        document.save(buffer)

        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                data={},
                files={
                    "file": (
                        "bank.docx",
                        buffer.getvalue(),
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    )
                },
            )

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 1
        assert body["skipped"] == []

    def test_doc_extension_is_rejected_with_a_clear_message(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content="ignored", filename="bank.doc")

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert body["errors"][0]["message"] == DOC_UNSUPPORTED_MESSAGE
        assert mock_db.execute_calls == []

    def test_manual_format_override_dispatches_correctly(self, client):
        mock_db = NonCsvImportFakeDB()
        blackboard_content = "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n"

        with db_override(mock_db):
            response = _upload_non_csv(
                client, content=blackboard_content, filename="bank.pdf", format="blackboard"
            )

        assert response.status_code == 201
        assert response.json()["added"] == 1

    def test_invalid_manual_format_value_is_rejected(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(
                client, content=VALID_AIKEN, filename="bank.pdf", format="not-a-format"
            )

        assert response.status_code == 400

    def test_partial_file_imports_only_the_valid_blocks(self, client):
        # Contrast with the CSV path's strict all-or-nothing behaviour: here
        # the valid blocks are still imported and the broken one is reported
        # in `skipped`, not `errors`.
        content = VALID_AIKEN + "\nBroken question with no answer line\nA. only one option\n"
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=content, filename="bank.txt")

        assert response.status_code == 201
        body = response.json()
        assert body["added"] == 2
        assert len(body["skipped"]) == 1
        assert body["skipped"][0]["question_number"] == 3
        assert "Missing ANSWER line" in body["skipped"][0]["message"]
        assert mock_db._next_question_id == 102

    def test_file_where_every_block_is_invalid_imports_nothing(self, client):
        content = "Question?\nA. only one option\nANSWER: A\n"
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=content, filename="bank.txt")

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert "At least two answer options" in body["errors"][0]["message"]
        assert mock_db.execute_calls == []

    def test_applies_a_different_difficulty_to_each_question(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(
                client, content=VALID_AIKEN, filename="bank.txt", difficulties={1: "easy", 2: "hard"}
            )

        assert response.status_code == 201
        assert [q["difficulty"] for q in mock_db.question_inserts] == ["easy", "hard"]

    def test_question_missing_from_the_difficulties_map_defaults_to_medium(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(
                client, content=VALID_AIKEN, filename="bank.txt", difficulties={1: "hard"}
            )

        assert response.status_code == 201
        assert [q["difficulty"] for q in mock_db.question_inserts] == ["hard", "medium"]

    def test_omitted_difficulties_field_defaults_every_question_to_medium(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN, filename="bank.txt")

        assert response.status_code == 201
        assert [q["difficulty"] for q in mock_db.question_inserts] == ["medium", "medium"]

    def test_rejects_malformed_difficulties_payload(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=INSTRUCTOR_HEADERS,
                data={"difficulties": "not json"},
                files={"file": ("bank.txt", VALID_AIKEN.encode("utf-8"), "text/plain")},
            )

        assert response.status_code == 400
        assert mock_db.execute_calls == []

    def test_file_over_the_max_size_is_rejected_without_writing(self, client):
        mock_db = NonCsvImportFakeDB()
        oversized_content = "A" * (MAX_IMPORT_FILE_SIZE_BYTES + 1)

        with db_override(mock_db):
            response = _upload_non_csv(client, content=oversized_content, filename="bank.txt")

        assert response.status_code == 413
        assert mock_db.execute_calls == []

    def test_file_with_too_many_question_blocks_is_rejected_without_writing(self, client):
        mock_db = NonCsvImportFakeDB()
        block = "Question?\nA. x\nB. y\nANSWER: A\n"
        content = "\n".join([block] * (MAX_IMPORT_QUESTION_BLOCKS + 1))

        with db_override(mock_db):
            response = _upload_non_csv(client, content=content, filename="bank.txt")

        assert response.status_code == 400
        assert str(MAX_IMPORT_QUESTION_BLOCKS) in response.json()["detail"]
        assert mock_db.execute_calls == []

    def test_non_owning_instructor_is_rejected(self, client):
        mock_db = AsyncMock()
        _configure_owned_bank(mock_db, owner_id=1)

        with db_override(mock_db):
            response = client.post(
                "/api/v1/banks/5/questions/import",
                headers=OTHER_INSTRUCTOR_HEADERS,
                files={"file": ("bank.txt", VALID_AIKEN.encode("utf-8"), "text/plain")},
            )

        assert response.status_code == 404


class TestSkipPositions:
    """`skip_positions` is how the client's preview choices -- notably "this
    question already exists in the bank" -- reach the import, which otherwise
    re-parses the uploaded file and knows nothing about what was previewed."""

    def test_named_position_is_not_imported(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN, skip_positions=[1])

        assert response.status_code == 201
        assert response.json()["added"] == 1
        assert [row["question_text"] for row in mock_db.question_inserts] == [
            "What is the capital of France?"
        ]

    def test_skipping_does_not_renumber_the_questions_that_remain(self, client):
        """Difficulties are keyed by file position, so dropping question 1
        must not shift question 2 into its place."""
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(
                client,
                content=VALID_AIKEN,
                difficulties={1: "easy", 2: "hard"},
                skip_positions=[1],
            )

        assert response.status_code == 201
        assert [row["difficulty"] for row in mock_db.question_inserts] == ["hard"]

    def test_omitting_the_field_imports_everything(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN)

        assert response.status_code == 201
        assert response.json()["added"] == 2

    def test_position_that_is_not_in_the_file_is_ignored(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN, skip_positions=[99])

        assert response.status_code == 201
        assert response.json()["added"] == 2

    def test_skipping_every_question_is_rejected_without_writing(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN, skip_positions=[1, 2])

        assert response.status_code == 400
        assert "nothing to import" in response.json()["detail"]
        assert mock_db.question_inserts == []

    def test_non_array_value_is_rejected(self, client):
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN, skip_positions={"1": True})

        assert response.status_code == 400
        assert mock_db.question_inserts == []

    def test_boolean_entry_is_rejected_rather_than_read_as_position_1(self, client):
        """True is an int subclass, so an unguarded check would silently drop
        question 1 for a caller that never named it."""
        mock_db = NonCsvImportFakeDB()

        with db_override(mock_db):
            response = _upload_non_csv(client, content=VALID_AIKEN, skip_positions=[True])

        assert response.status_code == 400
        assert mock_db.question_inserts == []

import os
from contextlib import asynccontextmanager

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_instructor
from app.database import get_db
from app.parsers.question_aiken import parse_question_aiken
from app.routers.question_banks import router

"""
Tests for Question Bank Import (AIKEN).

Endpoint under test:
    POST /api/v1/banks/import
"""

if not os.environ.get("DATABASE_URL"):
    os.environ["DATABASE_URL"] = "postgresql://test:test@localhost:5432/test"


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


def _aiken_bytes(content: str) -> bytes:
    return content.encode("utf-8")


class TestParseQuestionAiken:
    def test_parses_valid_file(self):
        rows, errors = parse_question_aiken(_aiken_bytes(VALID_AIKEN))

        assert errors == []
        assert len(rows) == 2
        assert rows[0][1].question_text == "What is 2+2?"
        assert rows[0][1].correct_option_indices == [1]
        assert rows[1][1].question_text == "What is the capital of France?"
        assert rows[1][1].correct_option_indices == [1]

    def test_records_source_metadata(self):
        rows, _ = parse_question_aiken(_aiken_bytes(VALID_AIKEN))
        _, _, source_meta = rows[0]

        assert source_meta["source_label"] == "AIKEN"
        assert "line 1" in source_meta["notes"]

    def test_rejects_empty_file(self):
        rows, errors = parse_question_aiken(b"")

        assert rows == []
        assert errors[0].message == "AIKEN file is empty"

    def test_rejects_invalid_utf8(self):
        rows, errors = parse_question_aiken(b"\xff\xfebad")

        assert rows == []
        assert "UTF-8" in errors[0].message

    def test_rejects_answer_not_matching_any_option(self):
        content = "Question?\nA. Yes\nB. No\nANSWER: C\n"
        rows, errors = parse_question_aiken(_aiken_bytes(content))

        assert rows == []
        assert "does not match" in errors[0].message

    def test_rejects_non_sequential_labels(self):
        content = "Question?\nA. Yes\nC. No\nANSWER: A\n"
        rows, errors = parse_question_aiken(_aiken_bytes(content))

        assert rows == []
        assert "sequential" in errors[0].message

    def test_partial_file_reports_error_without_dropping_valid_questions_silently(self):
        # Second block is broken; the parser must report it rather than
        # silently importing only the first question.
        content = VALID_AIKEN + "\nBroken question with no answer line\nA. only one option\n"
        rows, errors = parse_question_aiken(_aiken_bytes(content))

        assert len(errors) == 1
        assert "Missing ANSWER line" in errors[0].message


@asynccontextmanager
async def _fake_transaction():
    yield


class ImportFakePool:
    def __init__(self, *, existing_bank_name=False):
        self.existing_bank_name = existing_bank_name
        self.execute_calls = []
        self._next_question_id = 100

    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        if "FROM course_offering" in query:
            return {"offering_id": args[0], "status": "active"}
        if "FROM course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1], "status": "active"}
        if "LOWER(TRIM(bank_name))" in query:
            return {"bank_id": 1} if self.existing_bank_name else None
        if "INSERT INTO question_bank" in query:
            course_id, user_id, bank_name = args
            return {"bank_id": 1, "course_id": course_id, "bank_name": bank_name}
        if "INSERT INTO question" in query and "question_bank_question" not in query:
            question_id = self._next_question_id
            self._next_question_id += 1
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

    async def execute(self, query, *args):
        self.execute_calls.append((query, args))
        return "INSERT 1"


def _build_app(pool):
    app = FastAPI()
    app.dependency_overrides[get_db] = lambda: pool
    app.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}
    app.include_router(router, prefix="/api/v1")
    return TestClient(app)


def _upload(client, *, content=VALID_AIKEN, filename="my bank.txt", **fields):
    files = {"file": (filename, content.encode("utf-8"), "text/plain")}
    return client.post("/api/v1/banks/import", data=fields, files=files)


class TestImportQuestionBankEndpoint:
    def test_creates_a_new_bank_from_a_valid_file(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="Midterm Bank")

        assert response.status_code == 201
        body = response.json()
        assert body["bank_id"] == 1
        assert body["question_count"] == 2
        assert body["offering_id"] is None

    def test_assigns_to_offering_when_offering_id_given(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="Midterm Bank", offering_id=7)

        assert response.status_code == 201
        assert response.json()["offering_id"] == 7
        assert any(
            "INSERT INTO offering_question_bank" in query for query, _ in pool.execute_calls
        )

    def test_unsupported_extension_is_rejected_without_writing(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, filename="bank.pdf", course_id=1, bank_name="Bank")

        assert response.status_code == 400
        assert response.json()["added"] == 0
        assert pool.execute_calls == []

    def test_invalid_aiken_content_imports_nothing(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content="Not a real question\nno options here\n",
            course_id=1, bank_name="Bank",
        )

        assert response.status_code == 400
        assert response.json()["added"] == 0
        assert pool.execute_calls == []

    def test_duplicate_bank_name_is_rejected(self):
        pool = ImportFakePool(existing_bank_name=True)
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="Existing Bank")

        assert response.status_code == 409

    def test_blank_bank_name_is_rejected(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="   ")

        assert response.status_code == 400

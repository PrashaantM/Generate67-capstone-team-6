import json
import os
from contextlib import asynccontextmanager
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth_utils import require_instructor
from app.database import get_db
from app.parsers.question_aiken import parse_question_aiken
from app.routers.question_banks import (
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_QUESTION_BLOCKS,
    _extension_of,
    router,
)

"""
Tests for Question Bank Import (AIKEN).

Endpoint under test:
    POST /api/v1/banks/import

Parsing is lenient: every question block that can be located is returned
(valid or not) so a full preview can be rendered, and only invalid blocks are
skipped at import time. The only case where nothing is returned at all is a
file with no question block whatsoever.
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
    def test_parses_valid_file_with_no_invalid_blocks(self):
        blocks, file_errors = parse_question_aiken(_aiken_bytes(VALID_AIKEN), {})

        assert file_errors == []
        assert len(blocks) == 2
        assert all(block.payload is not None for block in blocks)
        assert blocks[0].payload.question_text == "What is 2+2?"
        assert blocks[0].payload.correct_option_indices == [1]
        assert blocks[1].payload.question_text == "What is the capital of France?"
        assert blocks[1].payload.correct_option_indices == [1]

    def test_records_source_metadata(self):
        blocks, _ = parse_question_aiken(_aiken_bytes(VALID_AIKEN), {})

        assert blocks[0].source_meta["source_label"] == "AIKEN"
        assert "line 1" in blocks[0].source_meta["notes"]

    def test_rejects_empty_file(self):
        blocks, file_errors = parse_question_aiken(b"", {})

        assert blocks == []
        assert file_errors[0].message == "AIKEN file is empty"

    def test_falls_back_to_cp1252_for_a_non_utf8_file(self):
        # A Windows-1252 file (e.g. saved from Notepad) isn't valid UTF-8 --
        # "é" is a single 0xE9 byte in cp1252 but two bytes in UTF-8 -- so
        # this must decode via the cp1252 fallback rather than being
        # rejected outright.
        content = "Café question?\nA. Oui\nB. Non\nANSWER: A\n".encode("cp1252")

        blocks, file_errors = parse_question_aiken(content, {1: "easy"})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].issues == []
        assert blocks[0].payload.question_text == "Café question?"

    def test_prose_with_no_structure_still_becomes_an_invalid_block_not_a_file_error(self):
        # Leniency means even content with no options/ANSWER line at all still
        # gets a row (so the user can see something was wrong with it),
        # rather than refusing to render any preview.
        blocks, file_errors = parse_question_aiken(_aiken_bytes("just some prose\nwith no options\n"), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None

    def test_whitespace_only_file_is_the_true_no_blocks_case(self):
        blocks, file_errors = parse_question_aiken(_aiken_bytes("   \n\n  \n"), {})

        assert blocks == []
        assert file_errors[0].message == "AIKEN file is empty"

    def test_answer_not_matching_any_option_is_an_invalid_block_not_a_file_error(self):
        content = "Question?\nA. Yes\nB. No\nANSWER: C\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "does not match" in blocks[0].issues[0]

    def test_zero_options_is_an_invalid_block(self):
        content = "Question?\nANSWER: A\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "At least two answer options are required" in blocks[0].issues

    def test_non_sequential_labels_is_an_invalid_block(self):
        content = "Question?\nA. Yes\nC. No\nANSWER: A\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "sequential" in blocks[0].issues[0]

    def test_partial_file_keeps_valid_questions_and_reports_the_broken_one(self):
        # Second block is broken; the parser must still surface it as its
        # own row instead of silently dropping it or failing the whole file.
        content = VALID_AIKEN + "\nBroken question with no answer line\nA. only one option\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 3
        assert blocks[0].payload is not None
        assert blocks[1].payload is not None
        assert blocks[2].payload is None
        assert any("Missing ANSWER line" in issue for issue in blocks[2].issues)

    def test_blocks_are_delimited_by_blank_lines_only_not_by_answer_lines(self):
        # A block spans until the next BLANK line. Text that appears after
        # the ANSWER line (with no blank line in between) still belongs to
        # the same block — it must not start a second question.
        content = (
            "First question?\n"
            "A. Yes\n"
            "B. No\n"
            "ANSWER: A\n"
            "stray line here\n"
        )
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Unexpected text after ANSWER line (line 5)"]

    def test_a_block_with_two_answer_lines_is_one_question_not_two(self):
        content = "Question?\nA. Yes\nB. No\nANSWER: A\nANSWER: B\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Multiple ANSWER lines"]

    def test_missing_answer_line_reports_only_that_issue(self):
        # No ANSWER line at all, and nothing else wrong — must not also
        # invent an "unexpected text" complaint.
        content = "Question?\nA. Yes\nB. No\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Missing ANSWER line"]

    def test_answer_with_no_colon_or_letter_is_malformed_not_unexpected_text(self):
        content = "Question?\nA. Yes\nB. No\nANSWER\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert blocks[0].issues == ["Malformed ANSWER line"]

    def test_unrecognized_option_prefix_is_reported_and_not_merged_into_question_text(self):
        content = "Question?\n1. Yes\n2. No\nANSWER: A\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        block = blocks[0]
        assert block.payload is None
        assert "Unrecognized option format (line 2)" in block.issues
        assert "Unrecognized option format (line 3)" in block.issues

    def test_stray_content_mid_block_makes_the_question_invalid_even_if_options_and_answer_look_fine(self):
        # Nothing may be dropped silently: a question that ignores any line
        # in its block must be invalid, not valid.
        content = "Question?\nsome unexpected note\nA. Yes\nB. No\nANSWER: A\n"
        blocks, file_errors = parse_question_aiken(_aiken_bytes(content), {})

        assert file_errors == []
        assert len(blocks) == 1
        assert blocks[0].payload is None
        assert "Unexpected content in question block (line 2)" in blocks[0].issues

    def test_sample_bank_aiken_broken_matches_the_specified_acceptance_result(self):
        fixture_path = Path(__file__).parent / "fixtures" / "sample_bank_aiken_broken.txt"
        blocks, file_errors = parse_question_aiken(fixture_path.read_bytes(), {})

        assert file_errors == []
        assert len(blocks) == 10

        valid_indices = [i for i, block in enumerate(blocks) if block.payload is not None]
        assert valid_indices == [0, 9]

        invalid_count = sum(1 for block in blocks if block.payload is None)
        assert invalid_count == 8


AIKEN_TEST_FIXTURES_DIR = Path(__file__).parent / "fixtures" / "AIKEN_test"


class TestParseQuestionAikenSampleBankFixtures:
    def test_sample_bank_aiken_is_ten_valid_questions(self):
        # Every block is a well-formed question + A.-D. options + ANSWER: X
        # -- all ten must import cleanly.
        fixture_path = AIKEN_TEST_FIXTURES_DIR / "sample_bank_aiken.txt"
        blocks, file_errors = parse_question_aiken(fixture_path.read_bytes(), {})

        assert file_errors == []
        assert len(blocks) == 10
        assert all(block.payload is not None for block in blocks)
        assert all(block.issues == [] for block in blocks)

        # correct_option_indices is 0-based; B/B/C/A/D/C/B/B/D/A per question.
        expected_correct_indices = [1, 1, 2, 0, 3, 2, 1, 1, 3, 0]
        assert [block.payload.correct_option_indices for block in blocks] == [
            [index] for index in expected_correct_indices
        ]

    def test_sample_bank_aiken_broken_is_ten_questions_two_valid(self):
        fixture_path = AIKEN_TEST_FIXTURES_DIR / "sample_bank_aiken_broken.txt"
        blocks, file_errors = parse_question_aiken(fixture_path.read_bytes(), {})

        assert file_errors == []
        assert len(blocks) == 10

        valid_indices = [i for i, block in enumerate(blocks) if block.payload is not None]
        assert valid_indices == [0, 9]

        # Question 1: normal, valid, correct answer B.
        assert blocks[0].issues == []
        assert blocks[0].payload.correct_option_indices == [1]

        # Question 2: ANSWER: E, but only options A-C exist.
        assert blocks[1].payload is None
        assert blocks[1].issues == ["Correct answer E does not match any option"]

        # Question 3: "ANSWER" alone, no colon or letter.
        assert blocks[2].payload is None
        assert blocks[2].issues == ["Malformed ANSWER line"]

        # Question 4: no options at all, just "ANSWER: D".
        assert blocks[3].payload is None
        assert blocks[3].issues == [
            "At least two answer options are required",
            "Correct answer D does not match any option",
        ]

        # Question 5: options present, but no ANSWER: line.
        assert blocks[4].payload is None
        assert blocks[4].issues == ["Missing ANSWER line"]

        # Question 6: option prefixes are "1." "2." "3." -- not letters.
        assert blocks[5].payload is None
        assert blocks[5].issues == [
            "Unrecognized option format (line 27)",
            "Unrecognized option format (line 28)",
            "Unrecognized option format (line 29)",
            "At least two answer options are required",
            "Correct answer B does not match any option",
        ]

        # Question 7: two ANSWER lines (B and C).
        assert blocks[6].payload is None
        assert blocks[6].issues == ["Multiple ANSWER lines"]

        # Question 8: a well-formed block followed by a stray line
        # ("This line should not be here") before the blank line.
        assert blocks[7].payload is None
        assert blocks[7].issues == ["Unexpected text after ANSWER line (line 45)"]

        # Question 9: options present, but no ANSWER: line (same shape as
        # question 5).
        assert blocks[8].payload is None
        assert blocks[8].issues == ["Missing ANSWER line"]

        # Question 10: normal, valid, correct answer A.
        assert blocks[9].issues == []
        assert blocks[9].payload.correct_option_indices == [0]


@asynccontextmanager
async def _fake_transaction():
    yield


class ImportFakePool:
    def __init__(self, *, existing_bank_name=False, bank_name_taken_after_lock=False):
        self.existing_bank_name = existing_bank_name
        # Simulates a concurrent import committing the same bank name in the
        # window between the pre-parse uniqueness check and the write
        # transaction's row lock: the first uniqueness lookup reports the
        # name as free, the one re-run under the lock reports it taken.
        self.bank_name_taken_after_lock = bank_name_taken_after_lock
        self._uniqueness_check_calls = 0
        self.execute_calls = []
        self.fetchrow_calls = []
        self.question_inserts = []
        self._next_question_id = 100

    def transaction(self):
        return _fake_transaction()

    async def fetchrow(self, query, *args):
        self.fetchrow_calls.append((query, args))
        if "FROM course_offering" in query:
            return {"offering_id": args[0], "status": "active"}
        if "FROM course" in query:
            return {"course_id": args[0], "created_by_user_id": args[1], "status": "active"}
        if "LOWER(TRIM(bank_name))" in query:
            self._uniqueness_check_calls += 1
            if self.bank_name_taken_after_lock:
                return {"bank_id": 1} if self._uniqueness_check_calls > 1 else None
            return {"bank_id": 1} if self.existing_bank_name else None
        if "INSERT INTO question_bank" in query:
            course_id, user_id, bank_name = args
            return {"bank_id": 1, "course_id": course_id, "bank_name": bank_name}
        if "INSERT INTO question" in query and "question_bank_question" not in query:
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

    async def execute(self, query, *args):
        self.execute_calls.append((query, args))
        return "INSERT 1"


def _build_app(pool):
    app = FastAPI()
    app.dependency_overrides[get_db] = lambda: pool
    app.dependency_overrides[require_instructor] = lambda: {"sub": 1, "role": "instructor"}
    app.include_router(router, prefix="/api/v1")
    return TestClient(app)


def _upload(client, *, content=VALID_AIKEN, filename="my bank.txt", difficulties=None, **fields):
    files = {"file": (filename, content.encode("utf-8"), "text/plain")}
    difficulties_json = json.dumps(difficulties if difficulties is not None else {})
    return client.post(
        "/api/v1/banks/import",
        data={"difficulties": difficulties_json, **fields},
        files=files,
    )


class TestImportQuestionBankEndpoint:
    def test_creates_a_new_bank_from_a_fully_valid_file(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="Midterm Bank")

        assert response.status_code == 201
        body = response.json()
        assert body["bank_id"] == 1
        assert body["question_count"] == 2
        assert body["skipped"] == []
        assert body["offering_id"] is None

    def test_partial_file_creates_bank_with_only_the_valid_questions(self):
        content = VALID_AIKEN + "\nBroken question with no answer line\nA. only one option\n"
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, content=content, course_id=1, bank_name="Partial Bank")

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 2
        assert len(body["skipped"]) == 1
        assert body["skipped"][0]["row"] > 0
        # The broken block is the 3rd question block in the file (after the
        # 2 valid ones), not "question 1 of the skipped list" or anything
        # tied to the created bank's own numbering.
        assert body["skipped"][0]["question_number"] == 3
        assert "Missing ANSWER line" in body["skipped"][0]["message"]

        # Only the two valid questions were actually persisted.
        assert pool._next_question_id == 102

    def test_skipped_question_number_reflects_position_in_file_not_in_the_bank(self):
        # valid, invalid, valid, invalid — the skipped question_numbers must
        # be 2 and 4 (their file position), never 1 and 2 (which would read
        # as "the bank's 1st and 2nd question" and be actively misleading
        # since skipped questions never end up in the bank at all).
        content = (
            "Valid one?\nA. x\nB. y\nANSWER: A\n"
            "\n"
            "Broken one\nA. only one option\nANSWER: A\n"
            "\n"
            "Valid two?\nA. x\nB. y\nANSWER: B\n"
            "\n"
            "Broken two\nA. only one option\nANSWER: A\n"
        )
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, content=content, course_id=1, bank_name="Bank")

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 2
        assert [s["question_number"] for s in body["skipped"]] == [2, 4]

    def test_assigns_to_offering_when_offering_id_given(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="Midterm Bank", offering_id=7)

        assert response.status_code == 201
        assert response.json()["offering_id"] == 7
        assert any(
            "INSERT INTO offering_question_bank" in query for query, _ in pool.execute_calls
        )

    def test_format_is_detected_from_content_not_filename(self):
        # The filename/extension no longer decides the format — a file named
        # like a PDF but containing valid AIKEN content still imports fine.
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, filename="bank.pdf", course_id=1, bank_name="Bank")

        assert response.status_code == 201
        assert response.json()["question_count"] == 2

    def test_blackboard_file_is_auto_detected_and_imported(self):
        content = "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n"
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=content, filename="bank.txt",
            course_id=1, bank_name="Blackboard Bank",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert body["skipped"] == []

    def test_respondus_file_is_auto_detected_and_imported(self):
        content = "1. What is 2+2?\nA. 3\n*B. 4\n"
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=content, filename="bank.txt",
            course_id=1, bank_name="Respondus Bank",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert body["skipped"] == []

    def test_respondus_question_with_no_indicated_answer_is_imported_with_a_warning(self):
        content = "1. What is 2+2?\nA. 3\nB. 4\n"
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=content, filename="bank.txt",
            course_id=1, bank_name="Respondus Bank",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert body["skipped"] == []
        assert len(body["warnings"]) == 1
        assert body["warnings"][0]["question_number"] == 1
        assert "defaulted to A" in body["warnings"][0]["message"]

    def test_blank_line_in_answers_list_surfaces_as_a_file_warning(self):
        content = (
            "1. Q1?\nA. 3\nB. 4\n"
            "2. Q2?\nA. 3\nB. 4\n"
            "Answers:\n1. B\n\n2. A\n"
        )
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=content, filename="bank.txt",
            course_id=1, bank_name="Respondus Bank",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 2
        assert len(body["file_warnings"]) == 1
        assert "Blank line" in body["file_warnings"][0]["message"]

    def test_csv_extension_is_dispatched_to_the_respondus_csv_parser(self):
        content = "MC,,,\"What is 2+2?\",B,3,4\n"
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=content, filename="bank.csv",
            course_id=1, bank_name="CSV Bank",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert body["skipped"] == []

    def test_docx_extension_is_extracted_and_parsed_as_respondus_text(self):
        import io

        from docx import Document

        document = Document()
        document.add_paragraph("1. What is 2+2?")
        document.add_paragraph("A. 3")
        document.add_paragraph("*B. 4")
        buffer = io.BytesIO()
        document.save(buffer)

        pool = ImportFakePool()
        client = _build_app(pool)
        files = {
            "file": (
                "bank.docx",
                buffer.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        }
        response = client.post(
            "/api/v1/banks/import",
            data={
                "difficulties": json.dumps({}),
                "course_id": 1,
                "bank_name": "DOCX Bank",
            },
            files=files,
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert body["skipped"] == []

    def test_rtf_extension_is_extracted_and_parsed_as_respondus_text(self):
        rtf = (
            r"{\rtf1\ansi\deff0"
            r"\f0\fs24 1. What is 2+2?\par "
            r"A. 3\par "
            r"*B. 4\par"
            r"}"
        )
        pool = ImportFakePool()
        client = _build_app(pool)
        files = {"file": ("bank.rtf", rtf.encode("utf-8"), "application/rtf")}
        response = client.post(
            "/api/v1/banks/import",
            data={
                "difficulties": json.dumps({}),
                "course_id": 1,
                "bank_name": "RTF Bank",
            },
            files=files,
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert body["skipped"] == []

    def test_doc_extension_is_rejected_with_a_clear_message(self):
        pool = ImportFakePool()
        client = _build_app(pool)
        files = {"file": ("bank.doc", b"not a real doc file", "application/msword")}
        response = client.post(
            "/api/v1/banks/import",
            data={
                "difficulties": json.dumps({}),
                "course_id": 1,
                "bank_name": "Doc Bank",
            },
            files=files,
        )

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert ".docx" in body["errors"][0]["message"]
        assert pool.execute_calls == []

    def test_respondus_file_with_unsupported_declared_type_is_skipped_and_reported(self):
        content = (
            "1. What is 2+2?\nA. 3\n*B. 4\n"
            "Type: MT\n2. Match these.\nA. left\nB. right\n"
        )
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=content, filename="bank.txt",
            course_id=1, bank_name="Respondus Bank",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert len(body["skipped"]) == 1
        assert "Unsupported question type (MT)" in body["skipped"][0]["message"]

    def test_blackboard_file_with_unsupported_question_type_is_skipped_and_reported(self):
        content = (
            "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n"
            "ESS\tWrite an essay.\n"
        )
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=content, filename="bank.txt",
            course_id=1, bank_name="Blackboard Bank",
        )

        assert response.status_code == 201
        body = response.json()
        assert body["question_count"] == 1
        assert len(body["skipped"]) == 1
        assert "Unsupported question type (ESS)" in body["skipped"][0]["message"]

    def test_file_with_no_question_blocks_imports_nothing(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content="just some prose\nwith no options\n",
            course_id=1, bank_name="Bank",
        )

        assert response.status_code == 400
        assert response.json()["added"] == 0
        assert pool.execute_calls == []

    def test_file_where_every_block_is_invalid_imports_nothing(self):
        content = "Question?\nA. only one option\nANSWER: A\n"
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, content=content, course_id=1, bank_name="Bank")

        assert response.status_code == 400
        body = response.json()
        assert body["added"] == 0
        assert "At least two answer options" in body["errors"][0]["message"]
        assert pool.execute_calls == []

    def test_duplicate_bank_name_is_rejected(self):
        pool = ImportFakePool(existing_bank_name=True)
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="Existing Bank")

        assert response.status_code == 409

    def test_duplicate_bank_name_committed_between_pre_check_and_lock_is_still_rejected(self):
        # Regression: uniqueness was only checked before the file was parsed.
        # Two concurrent imports of the same name could both pass that check
        # and both commit. The name must be re-validated under the course
        # row lock, inside the write transaction, right before the insert.
        pool = ImportFakePool(bank_name_taken_after_lock=True)
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="Racing Bank")

        assert response.status_code == 409
        assert pool._uniqueness_check_calls == 2
        assert not any(
            "INSERT INTO question_bank" in query for query, _ in pool.fetchrow_calls
        )
        assert pool.execute_calls == []

    def test_blank_bank_name_is_rejected(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(client, course_id=1, bank_name="   ")

        assert response.status_code == 400

    def test_applies_a_different_difficulty_to_each_question_individually(self):
        # VALID_AIKEN has two question blocks (positions 1 and 2). Each gets
        # its own difficulty from the map, not one value applied to both.
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client,
            course_id=1,
            bank_name="Mixed Difficulty Bank",
            difficulties={1: "easy", 2: "hard"},
        )

        assert response.status_code == 201
        assert [q["difficulty"] for q in pool.question_inserts] == ["easy", "hard"]

    def test_a_question_missing_from_the_difficulties_map_defaults_to_medium(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client,
            course_id=1,
            bank_name="Partial Difficulty Bank",
            difficulties={1: "hard"},
        )

        assert response.status_code == 201
        assert [q["difficulty"] for q in pool.question_inserts] == ["hard", "medium"]

    def test_rejects_malformed_difficulties_payload(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = client.post(
            "/api/v1/banks/import",
            data={
                "course_id": 1,
                "bank_name": "Bank",
                "difficulties": "not json",
            },
            files={"file": ("bank.txt", VALID_AIKEN.encode("utf-8"), "text/plain")},
        )

        assert response.status_code == 400
        assert pool.execute_calls == []

    def test_rejects_an_invalid_difficulty_value_in_the_map(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client,
            course_id=1,
            bank_name="Bank",
            difficulties={1: "impossible"},
        )

        assert response.status_code == 400
        assert pool.execute_calls == []

    def test_file_over_the_max_size_is_rejected_without_writing(self):
        pool = ImportFakePool()
        client = _build_app(pool)
        oversized_content = "A" * (MAX_IMPORT_FILE_SIZE_BYTES + 1)

        response = _upload(client, content=oversized_content, course_id=1, bank_name="Huge Bank")

        assert response.status_code == 413
        assert pool.execute_calls == []

    def test_file_at_exactly_the_max_size_is_not_rejected_for_size(self):
        # Boundary check: exactly at the limit must not trip the size guard
        # (it may still fail parsing, but never with a 413).
        pool = ImportFakePool()
        client = _build_app(pool)
        # Pad a valid file out to exactly the byte limit with a trailing
        # comment-free filler line that keeps the two real blocks intact.
        padding = "A" * (MAX_IMPORT_FILE_SIZE_BYTES - len(VALID_AIKEN.encode("utf-8")))
        content = VALID_AIKEN + padding

        response = _upload(client, content=content, course_id=1, bank_name="Exact Size Bank")

        assert response.status_code != 413

    def test_file_with_too_many_question_blocks_is_rejected_without_writing(self):
        pool = ImportFakePool()
        client = _build_app(pool)
        block = "Question?\nA. x\nB. y\nANSWER: A\n"
        content = "\n".join([block] * (MAX_IMPORT_QUESTION_BLOCKS + 1))

        response = _upload(client, content=content, course_id=1, bank_name="Too Many Bank")

        assert response.status_code == 400
        assert str(MAX_IMPORT_QUESTION_BLOCKS) in response.json()["detail"]
        assert pool.execute_calls == []

    def test_file_at_exactly_the_max_question_blocks_is_not_rejected_for_count(self):
        pool = ImportFakePool()
        client = _build_app(pool)
        block = "Question?\nA. x\nB. y\nANSWER: A\n"
        content = "\n".join([block] * MAX_IMPORT_QUESTION_BLOCKS)

        response = _upload(client, content=content, course_id=1, bank_name="Exact Count Bank")

        assert response.status_code == 201
        assert response.json()["question_count"] == MAX_IMPORT_QUESTION_BLOCKS

    def test_respondus_csv_with_too_many_question_blocks_is_rejected_without_writing(self):
        pool = ImportFakePool()
        client = _build_app(pool)
        row = "MC,,,Question?,A,x,y\n"
        content = row * (MAX_IMPORT_QUESTION_BLOCKS + 1)

        response = _upload(
            client, content=content, filename="bank.csv",
            course_id=1, bank_name="Too Many CSV Bank",
        )

        assert response.status_code == 400
        assert str(MAX_IMPORT_QUESTION_BLOCKS) in response.json()["detail"]
        assert pool.execute_calls == []

    def test_manual_format_is_ignored_for_a_csv_extension(self):
        # Documented in the router: .csv always means Respondus CSV,
        # regardless of what `format` says -- renaming a Blackboard export
        # to .csv doesn't make the manual picker apply.
        pool = ImportFakePool()
        client = _build_app(pool)
        blackboard_content = "MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n"

        response = _upload(
            client, content=blackboard_content, filename="bank.csv", format="blackboard",
            course_id=1, bank_name="Mislabeled Bank",
        )

        # Parsed as Respondus CSV instead: the tab-delimited Blackboard line
        # doesn't split into CSV columns the way Blackboard content would,
        # so nothing recognizable comes out of it.
        assert response.status_code == 400

    def test_manual_format_is_ignored_for_a_docx_extension(self):
        pool = ImportFakePool()
        client = _build_app(pool)

        response = _upload(
            client, content=VALID_AIKEN, filename="bank.docx", format="aiken",
            course_id=1, bank_name="Mislabeled Docx Bank",
        )

        # Not a real .docx (zip) file, so it fails at extraction rather than
        # being parsed as AIKEN text despite format=aiken.
        assert response.status_code == 400
        assert "Could not read DOCX file" in response.json()["errors"][0]["message"]


class TestExtensionOf:
    def test_lowercases_the_extension(self):
        assert _extension_of("bank.CSV") == "csv"

    def test_uses_the_last_segment_of_a_compound_extension(self):
        assert _extension_of("bank.tar.csv") == "csv"

    def test_returns_empty_string_for_a_filename_with_no_extension(self):
        assert _extension_of("bank") == ""

    def test_returns_empty_string_for_none(self):
        assert _extension_of(None) == ""

    def test_returns_empty_string_for_an_empty_filename(self):
        assert _extension_of("") == ""

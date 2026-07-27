"""
Integration tests for GET /api/v1/banks/{course_id} question counts.
"""

import uuid
from pathlib import Path

import pytest

import app.routers.question_banks as question_banks_router
from app.parsers.common import UNKNOWN_FORMAT_MESSAGE
from tests.integration.conftest import auth_headers

VALID_AIKEN = (
    "What is 2+2?\n"
    "A. 3\n"
    "B. 4\n"
    "ANSWER: B\n"
)

TRICKY_FIXTURES_DIR = Path(__file__).parent.parent / "fixtures" / "txt_format_tricky_tests"


@pytest.fixture
def bank_with_mixed_questions(db_connection):
    """
    Creates an instructor, a course, and a bank with 3 active and 1 archived
    question attached, returning (user_id, course_id, bank_id).
    """
    suffix = uuid.uuid4().hex[:8]
    question_ids = []
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Bank", "Instructor", f"bank-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (user_id, "Bank Count Course", f"BCC{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, user_id, "Mixed Bank"),
        )
        bank_id = cursor.fetchone()[0]

        for i in range(3):
            cursor.execute(
                "INSERT INTO question (question_text, difficulty, status) "
                "VALUES (%s, 'easy', 'active') RETURNING question_id",
                (f"Active question {i + 1}",),
            )
            qid = cursor.fetchone()[0]
            question_ids.append(qid)
            cursor.execute(
                "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
                (bank_id, qid),
            )

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'archived') RETURNING question_id",
            ("Archived question",),
        )
        archived_qid = cursor.fetchone()[0]
        question_ids.append(archived_qid)
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, archived_qid),
        )

    db_connection.commit()

    yield user_id, course_id, bank_id

    try:
        with db_connection.cursor() as cursor:
            # question_bank_question, question_tag(_history) cascade from question.
            cursor.execute("DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_list_question_banks_question_count_excludes_archived(
    api_client, bank_with_mixed_questions
):
    user_id, course_id, bank_id = bank_with_mixed_questions

    response = api_client.get(
        f"/api/v1/banks/{course_id}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    banks = response.json()
    bank = next(b for b in banks if b["bank_id"] == bank_id)
    assert bank["question_count"] == 3


def test_list_question_banks_share_count_defaults_to_zero(
    api_client, bank_with_mixed_questions
):
    user_id, course_id, bank_id = bank_with_mixed_questions

    response = api_client.get(
        f"/api/v1/banks/{course_id}",
        headers=auth_headers(user_id),
    )

    banks = response.json()
    bank = next(b for b in banks if b["bank_id"] == bank_id)
    assert bank["share_count"] == 0


def test_list_question_banks_share_count_reflects_active_shares(
    db_connection, api_client, bank_with_mixed_questions, other_instructor
):
    user_id, course_id, bank_id = bank_with_mixed_questions

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) VALUES (%s, %s, %s)",
            (bank_id, other_instructor, "view"),
        )
    db_connection.commit()

    response = api_client.get(
        f"/api/v1/banks/{course_id}",
        headers=auth_headers(user_id),
    )

    banks = response.json()
    bank = next(b for b in banks if b["bank_id"] == bank_id)
    assert bank["share_count"] == 1


def test_list_question_banks_offering_id_annotates_is_assigned(
    db_connection, api_client, instructor_user, offering_id
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, instructor_user, "Assigned Bank"),
        )
        assigned_bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, instructor_user, "Unassigned Bank"),
        )
        unassigned_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    headers = auth_headers(instructor_user)
    assign_response = api_client.post(
        f"/api/v1/offerings/{offering_id}/banks",
        headers=headers,
        json={"bank_id": assigned_bank_id},
    )
    assert assign_response.status_code == 201

    response = api_client.get(
        f"/api/v1/banks/{course_id}",
        headers=headers,
        params={"offering_id": offering_id},
    )
    assert response.status_code == 200
    banks_by_id = {b["bank_id"]: b for b in response.json()}
    assert banks_by_id[assigned_bank_id]["is_assigned"] is True
    assert banks_by_id[unassigned_bank_id]["is_assigned"] is False

    response_without_offering = api_client.get(f"/api/v1/banks/{course_id}", headers=headers)
    assert response_without_offering.status_code == 200
    for bank in response_without_offering.json():
        assert bank["is_assigned"] is None


def test_import_rolls_back_entirely_when_bank_stat_recalculation_fails(
    db_connection, api_client, instructor_user, offering_id, monkeypatch
):
    """Regression: recalculation used to run after the import's transaction had
    already committed, so a failure there left a committed bank/questions in
    place while the client was told the import failed — and a retry with the
    same bank name would then hit a duplicate-name conflict. Recalculation
    must be part of the same atomic transaction as the rest of the import.
    """
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    async def _boom(db, bank_id):
        raise RuntimeError("simulated stats recalculation failure")

    monkeypatch.setattr(question_banks_router, "_recalculate_bank_stats", _boom)

    headers = auth_headers(instructor_user)
    with pytest.raises(RuntimeError, match="simulated stats recalculation failure"):
        api_client.post(
            "/api/v1/banks/import",
            headers=headers,
            data={"course_id": course_id, "bank_name": "Recalc Failure Bank", "difficulties": "{}"},
            files={"file": ("bank.txt", VALID_AIKEN, "text/plain")},
        )

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT bank_id FROM question_bank WHERE course_id = %s AND bank_name = %s",
            (course_id, "Recalc Failure Bank"),
        )
        assert cursor.fetchone() is None, (
            "A committed bank must not survive a failed import response"
        )

    monkeypatch.undo()

    retry_response = api_client.post(
        "/api/v1/banks/import",
        headers=headers,
        data={"course_id": course_id, "bank_name": "Recalc Failure Bank", "difficulties": "{}"},
        files={"file": ("bank.txt", VALID_AIKEN, "text/plain")},
    )
    assert retry_response.status_code == 201, retry_response.text


@pytest.mark.parametrize(
    "fixture_name",
    [
        # Meant to be AIKEN, but "ANSWER:" is misspelled "Answers:" -- no
        # valid signal for any format.
        "tricky_4_aiken_mistyped_answers.txt",
        # Meant to be Blackboard, but the delimiter is spaces, not real TAB
        # characters -- no valid signal for any format.
        "tricky_6_blackboard_spaces_not_tabs.txt",
        # Plain question + lettered options: not valid AIKEN (no ANSWER:
        # line) and not valid Respondus (no numbering or markers).
        "tricky_8_ambiguous.txt",
    ],
)
def test_import_txt_with_undetectable_format_is_rejected_without_creating_a_bank(
    db_connection, api_client, instructor_user, offering_id, fixture_name
):
    """detect_import_format returns "unknown" for a .txt file that matches
    none of AIKEN/Blackboard/Respondus's signals. Previously this silently
    fell through to the AIKEN parser regardless, producing a garbled
    preview with no indication anything was wrong. It must instead be
    rejected outright with a clear message, and no bank should be created.
    """
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    headers = auth_headers(instructor_user)
    content = (TRICKY_FIXTURES_DIR / fixture_name).read_bytes()
    bank_name = f"Undetectable Format Bank {fixture_name}"

    response = api_client.post(
        "/api/v1/banks/import",
        headers=headers,
        data={"course_id": course_id, "bank_name": bank_name, "difficulties": "{}"},
        files={"file": ("bank.txt", content, "text/plain")},
    )

    assert response.status_code == 400, response.text
    body = response.json()
    assert body["errors"] == [{"row": 1, "message": UNKNOWN_FORMAT_MESSAGE}]

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT bank_id FROM question_bank WHERE course_id = %s AND bank_name = %s",
            (course_id, bank_name),
        )
        assert cursor.fetchone() is None, (
            "An undetectable-format import must not create a bank"
        )

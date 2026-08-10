"""
Integration tests for GET /api/v1/banks/{bank_id}/export and
GET /api/v1/banks/exports/bulk.
"""
import io
import uuid
import zipfile

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def bank_with_export_questions(db_connection, instructor_user):
    """
    Creates a course + bank with one MC (active) and one MC (archived)
    question, returning (course_id, bank_id, active_question_id, archived_question_id).
    """
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Export Course", f"EXP{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, instructor_user, "Export Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("What is 2+2?",),
        )
        active_question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, '3', 'A', false), (%s, '4', 'B', true)",
            (active_question_id, active_question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, active_question_id),
        )

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'archived') RETURNING question_id",
            ("Archived question",),
        )
        archived_question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'Yes', 'A', true), (%s, 'No', 'B', false)",
            (archived_question_id, archived_question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, archived_question_id),
        )
    db_connection.commit()

    yield course_id, bank_id, active_question_id, archived_question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM answer_option WHERE question_id IN (%s, %s)",
                (active_question_id, archived_question_id),
            )
            cursor.execute(
                "DELETE FROM question WHERE question_id IN (%s, %s)",
                (active_question_id, archived_question_id),
            )
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_exports_active_questions_as_aiken_by_default(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "aiken"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert "attachment" in response.headers["content-disposition"]
    assert 'filename="Export Bank_1_question_AIKEN.txt"' in response.headers["content-disposition"]
    text = response.text
    assert "What is 2+2?" in text
    assert "Archived question" not in text


def test_status_all_includes_archived_questions(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "aiken", "status": "all"},
    )

    assert response.status_code == 200
    assert "Archived question" in response.text


def test_respondus_csv_extension_returns_csv_content_type(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "respondus", "extension": "csv"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert response.text.startswith("MC,")


def test_rejects_non_txt_extension_for_aiken(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "aiken", "extension": "docx"},
    )

    assert response.status_code == 400


def test_printable_pdf_returns_pdf_content(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "printable", "extension": "pdf"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/pdf")
    disposition = response.headers["content-disposition"]
    assert 'filename="Export Bank_1_question_PRINTABLE.pdf"' in disposition
    assert response.content[:4] == b"%PDF"


def test_printable_docx_returns_docx_content_type(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "printable", "extension": "docx"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )


def test_rejects_default_txt_extension_for_printable(
    api_client, instructor_user, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "printable"},
    )

    assert response.status_code == 400


def test_rejects_pdf_extension_for_respondus(
    api_client, instructor_user, bank_with_export_questions
):
    # pdf is only valid for printable -- without a per-format allow-list it
    # falls through to the Respondus CSV builder and gets served as a .pdf.
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(instructor_user),
        params={"format": "respondus", "extension": "pdf"},
    )

    assert response.status_code == 400


def test_returns_404_for_a_bank_owned_by_another_instructor(
    api_client, other_instructor, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(other_instructor),
        params={"format": "aiken"},
    )

    assert response.status_code == 404


def test_returns_200_for_a_bank_only_shared_via_question_bank_share(
    db_connection, api_client, other_instructor, bank_with_export_questions
):
    """UR2.27: export must honor question_bank_share, not just course access
    (a "view"-level share is enough since exporting is read-only)."""
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) VALUES (%s, %s, %s)",
            (bank_id, other_instructor, "view"),
        )
    db_connection.commit()

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/export",
        headers=auth_headers(other_instructor),
        params={"format": "aiken"},
    )

    assert response.status_code == 200


@pytest.fixture
def second_bank_in_same_course(db_connection, bank_with_export_questions):
    """A second bank in the same course as bank_with_export_questions, with
    one active question, for bulk/zip export tests."""
    course_id, _bank_id, _active_id, _archived_id = bank_with_export_questions

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, (SELECT created_by_user_id FROM course WHERE course_id = %s), %s) "
            "RETURNING bank_id",
            (course_id, course_id, "Second Export Bank"),
        )
        second_bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Second bank question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'Yes', 'A', true), (%s, 'No', 'B', false)",
            (question_id, question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (second_bank_id, question_id),
        )
    db_connection.commit()

    yield second_bank_id, question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM answer_option WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (second_bank_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


@pytest.fixture
def empty_bank_in_same_course(db_connection, bank_with_export_questions):
    """A third bank in the same course as bank_with_export_questions, with no
    questions at all, for the bulk-export empty-bank exclusion test."""
    course_id, _bank_id, _active_id, _archived_id = bank_with_export_questions

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, (SELECT created_by_user_id FROM course WHERE course_id = %s), %s) "
            "RETURNING bank_id",
            (course_id, course_id, "Empty Export Bank"),
        )
        empty_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    yield empty_bank_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (empty_bank_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_bulk_export_excludes_banks_with_no_exportable_questions(
    api_client, instructor_user, bank_with_export_questions, empty_bank_in_same_course
):
    course_id, bank_id, _active_id, _archived_id = bank_with_export_questions
    empty_bank_id = empty_bank_in_same_course

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(instructor_user),
        params={
            "course_id": course_id,
            "bank_ids": f"{bank_id},{empty_bank_id}",
            "format": "aiken",
        },
    )

    assert response.status_code == 200
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        names = archive.namelist()
        assert "Export Bank_1_question_AIKEN.txt" in names
        assert not any(name.startswith("Empty Export Bank") for name in names)


def test_bulk_export_rejects_when_every_selected_bank_is_empty(
    api_client, instructor_user, empty_bank_in_same_course
):
    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(instructor_user),
        params={"bank_ids": str(empty_bank_in_same_course), "format": "aiken"},
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "No exportable questions found in the selected banks"


@pytest.fixture
def bank_in_other_course(db_connection, instructor_user):
    """A bank in a different course than bank_with_export_questions, owned by
    the same instructor, with one active question -- for the cross-course
    bulk-export rejection test and the folder-nesting test."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Other Export Course", f"OEC{suffix[:5].upper()}"),
        )
        other_course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (other_course_id, instructor_user, "Other Course Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Other course question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'Yes', 'A', true), (%s, 'No', 'B', false)",
            (question_id, question_id),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )
    db_connection.commit()

    yield bank_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM answer_option WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (other_course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_bulk_export_zips_one_file_per_bank_named_after_the_course(
    api_client, instructor_user, bank_with_export_questions, second_bank_in_same_course
):
    course_id, bank_id, _active_id, _archived_id = bank_with_export_questions
    second_bank_id, _second_question_id = second_bank_in_same_course

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(instructor_user),
        params={
            "course_id": course_id,
            "bank_ids": f"{bank_id},{second_bank_id}",
            "format": "aiken",
        },
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert 'filename="Export Course_2_questions_AIKEN.zip"' in response.headers["content-disposition"]

    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        names = archive.namelist()
        assert "Export Bank_1_question_AIKEN.txt" in names
        assert "Second Export Bank_1_question_AIKEN.txt" in names
        assert archive.read("Export Bank_1_question_AIKEN.txt").decode() .find("What is 2+2?") != -1
        assert archive.read("Second Export Bank_1_question_AIKEN.txt").decode().find("Second bank question") != -1


def test_bulk_export_zips_printable_pdf_files(
    api_client, instructor_user, bank_with_export_questions, second_bank_in_same_course
):
    course_id, bank_id, _active_id, _archived_id = bank_with_export_questions
    second_bank_id, _second_question_id = second_bank_in_same_course

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(instructor_user),
        params={
            "course_id": course_id,
            "bank_ids": f"{bank_id},{second_bank_id}",
            "format": "printable",
            "extension": "pdf",
        },
    )

    assert response.status_code == 200
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        names = archive.namelist()
        assert "Export Bank_1_question_PRINTABLE.pdf" in names
        assert "Second Export Bank_1_question_PRINTABLE.pdf" in names
        assert archive.read("Export Bank_1_question_PRINTABLE.pdf")[:4] == b"%PDF"


def test_bulk_export_returns_404_when_any_bank_is_not_owned(
    api_client, other_instructor, bank_with_export_questions, second_bank_in_same_course
):
    course_id, bank_id, _active_id, _archived_id = bank_with_export_questions
    second_bank_id, _second_question_id = second_bank_in_same_course

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(other_instructor),
        params={
            "course_id": course_id,
            "bank_ids": f"{bank_id},{second_bank_id}",
            "format": "aiken",
        },
    )

    assert response.status_code == 404


def test_bulk_export_succeeds_when_all_banks_are_shared_via_question_bank_share(
    db_connection, api_client, other_instructor, bank_with_export_questions, second_bank_in_same_course
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions
    second_bank_id, _second_question_id = second_bank_in_same_course

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) VALUES (%s, %s, %s), (%s, %s, %s)",
            (bank_id, other_instructor, "view", second_bank_id, other_instructor, "view"),
        )
    db_connection.commit()

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(other_instructor),
        params={"bank_ids": f"{bank_id},{second_bank_id}", "format": "aiken"},
    )

    assert response.status_code == 200


def test_bulk_export_rejects_malformed_bank_ids(
    api_client, instructor_user, bank_with_export_questions
):
    course_id, _bank_id, _active_id, _archived_id = bank_with_export_questions


    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(instructor_user),
        params={"course_id": course_id, "bank_ids": "not-a-number", "format": "aiken"},
    )

    assert response.status_code == 400


def test_bulk_export_rejects_bank_from_a_different_course(
    api_client, instructor_user, bank_with_export_questions, bank_in_other_course
):
    course_id, bank_id, _active_id, _archived_id = bank_with_export_questions
    other_course_bank_id = bank_in_other_course

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(instructor_user),
        params={
            "course_id": course_id,
            "bank_ids": f"{bank_id},{other_course_bank_id}",
            "format": "aiken",
        },
    )

    assert response.status_code == 404


def test_bulk_export_without_course_id_nests_banks_by_course_folder(
    api_client, instructor_user, bank_with_export_questions, bank_in_other_course
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions
    other_course_bank_id = bank_in_other_course

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(instructor_user),
        params={"bank_ids": f"{bank_id},{other_course_bank_id}", "format": "aiken"},
    )

    assert response.status_code == 200
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        names = archive.namelist()
        assert "Export Course/Export Bank_1_question_AIKEN.txt" in names
        assert "Other Export Course/Other Course Bank_1_question_AIKEN.txt" in names


def test_bulk_export_without_course_id_returns_404_for_a_bank_not_owned(
    api_client, other_instructor, bank_with_export_questions
):
    _course_id, bank_id, _active_id, _archived_id = bank_with_export_questions

    response = api_client.get(
        "/api/v1/banks/exports/bulk",
        headers=auth_headers(other_instructor),
        params={"bank_ids": str(bank_id), "format": "aiken"},
    )

    assert response.status_code == 404

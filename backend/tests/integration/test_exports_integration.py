"""
Integration tests for the export endpoints (UR2.11).

Each test runs against the real Postgres test database.

Endpoints under test:
    GET /api/v1/exports/{exam_id}/variants/{variant_id}/pdf
    GET /api/v1/exports/{exam_id}/variants/{variant_id}/docx
"""

import pytest

from tests.integration.conftest import (
    auth_headers,
    create_exam_via_api,
    drain_variant_generation_jobs,
)


# ---------------------------------------------------------------------------
# DB helpers (mirrors test_variant_generation.py helpers)
# ---------------------------------------------------------------------------

def _create_question_with_options(db_connection, question_text: str, labels: list[str]):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO question (question_text, difficulty, status)
            VALUES (%s, %s, %s)
            RETURNING question_id
            """,
            (question_text, "easy", "active"),
        )
        question_id = cursor.fetchone()[0]
        for label in labels:
            cursor.execute(
                """
                INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
                VALUES (%s, %s, %s, %s)
                """,
                (question_id, f"Option {label}", label, label == "A"),
            )
    db_connection.commit()
    return question_id


def _attach_questions_to_exam(db_connection, exam_id: int, question_ids: list[int]):
    with db_connection.cursor() as cursor:
        for number, question_id in enumerate(question_ids, start=1):
            cursor.execute(
                """
                INSERT INTO exam_question (exam_id, question_id, question_number, marks)
                VALUES (%s, %s, %s, %s)
                """,
                (exam_id, question_id, number, 1),
            )
        cursor.execute(
            "UPDATE exam SET total_marks = %s WHERE exam_id = %s",
            (len(question_ids), exam_id),
        )
    db_connection.commit()


def _finalize_exam(api_client, headers, exam_id: int):
    response = api_client.patch(
        f"/api/v1/exams/{exam_id}",
        headers=headers,
        json={"status": "finalized"},
    )
    assert response.status_code == 200, response.text


def _generate_variants(api_client, headers, exam_id: int, count: int = 2):
    response = api_client.post(
        f"/api/v1/exams/{exam_id}/generate-variants",
        headers=headers,
        json={"count": count, "strategy": "both"},
    )
    assert response.status_code == 202, response.text
    job_id = response.json()["job_id"]

    drain_variant_generation_jobs()

    job_response = api_client.get(
        f"/api/v1/exams/{exam_id}/generate-variants/jobs/{job_id}",
        headers=headers,
    )
    assert job_response.status_code == 200, job_response.text
    job = job_response.json()
    assert job["status"] == "completed", job
    return job["result"]["variants"]


def _expected_display_label(api_client, headers, exam_id: int, variant_id: int) -> str:
    """The export filename must match the UI's sequential V1/V2 labeling
    (see GET /exams/{exam_id}/variants), not the variant's raw variant_label."""
    response = api_client.get(f"/api/v1/exams/{exam_id}/variants", headers=headers)
    assert response.status_code == 200, response.text
    for variant in response.json():
        if variant["variant_id"] == variant_id:
            return f"V{variant['version_number']}"
    raise AssertionError(f"variant {variant_id} not found in exam {exam_id}'s variants")


def _seed_export_ready_exam(api_client, db_connection, instructor_user, offering_id, *, question_count: int = 3):
    """Create, populate, finalize, and generate variants for an exam. Returns (headers, exam_id, variants)."""
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, "Export Integration Exam")
    exam_id = exam["exam_id"]

    question_ids = [
        _create_question_with_options(db_connection, f"Export Q{i}", ["A", "B", "C", "D"])
        for i in range(1, question_count + 1)
    ]
    _attach_questions_to_exam(db_connection, exam_id, question_ids)
    _finalize_exam(api_client, headers, exam_id)
    variants = _generate_variants(api_client, headers, exam_id)
    return headers, exam_id, variants


# ---------------------------------------------------------------------------
# PDF export — happy path
# ---------------------------------------------------------------------------

def test_export_pdf_returns_200(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/pdf",
        headers=headers,
    )
    assert response.status_code == 200


def test_export_pdf_content_type(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/pdf",
        headers=headers,
    )
    assert response.headers["content-type"].startswith("application/pdf")


def test_export_pdf_content_disposition(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant = variants[0]
    expected_label = _expected_display_label(api_client, headers, exam_id, variant["variant_id"])

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant['variant_id']}/pdf",
        headers=headers,
    )
    disposition = response.headers["content-disposition"]
    assert "attachment" in disposition
    assert f"exam_{exam_id}_variant_{expected_label}_instructor_key.pdf" in disposition


def test_export_pdf_body_is_valid_pdf(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/pdf",
        headers=headers,
    )
    assert response.content[:4] == b"%PDF"


# ---------------------------------------------------------------------------
# DOCX export — happy path
# ---------------------------------------------------------------------------

def test_export_docx_returns_200(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/docx",
        headers=headers,
    )
    assert response.status_code == 200


def test_export_docx_content_type(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/docx",
        headers=headers,
    )
    assert "wordprocessingml" in response.headers["content-type"]


def test_export_docx_content_disposition(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant = variants[0]
    expected_label = _expected_display_label(api_client, headers, exam_id, variant["variant_id"])

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant['variant_id']}/docx",
        headers=headers,
    )
    disposition = response.headers["content-disposition"]
    assert "attachment" in disposition
    assert f"exam_{exam_id}_variant_{expected_label}_instructor_key.docx" in disposition


def test_export_docx_body_is_valid_zip(api_client, db_connection, instructor_user, offering_id):
    """DOCX is a ZIP; magic bytes are PK."""
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/docx",
        headers=headers,
    )
    assert response.content[:2] == b"PK"


# ---------------------------------------------------------------------------
# Both variants can be exported independently
# ---------------------------------------------------------------------------

def test_export_all_variants_independently(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    for variant in variants:
        r = api_client.get(
            f"/api/v1/exports/{exam_id}/variants/{variant['variant_id']}/pdf",
            headers=headers,
        )
        assert r.status_code == 200, f"variant {variant['variant_label']} failed"
        assert r.content[:4] == b"%PDF"


# ---------------------------------------------------------------------------
# Access control
# ---------------------------------------------------------------------------

def test_export_pdf_unauthenticated_returns_403(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(f"/api/v1/exports/{exam_id}/variants/{variant_id}/pdf")
    assert response.status_code == 403


def test_export_docx_unauthenticated_returns_403(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]

    response = api_client.get(f"/api/v1/exports/{exam_id}/variants/{variant_id}/docx")
    assert response.status_code == 403


def test_export_pdf_wrong_instructor_returns_404(
    api_client, db_connection, instructor_user, other_instructor, offering_id
):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]
    other_headers = auth_headers(other_instructor)

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/pdf",
        headers=other_headers,
    )
    assert response.status_code == 404


def test_export_docx_wrong_instructor_returns_404(
    api_client, db_connection, instructor_user, other_instructor, offering_id
):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]
    other_headers = auth_headers(other_instructor)

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/{variant_id}/docx",
        headers=other_headers,
    )
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# 404 for non-existent IDs
# ---------------------------------------------------------------------------

def test_export_pdf_nonexistent_variant_returns_404(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, _ = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    response = api_client.get(
        f"/api/v1/exports/{exam_id}/variants/999999/pdf",
        headers=headers,
    )
    assert response.status_code == 404


def test_export_pdf_wrong_exam_id_returns_404(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    variant_id = variants[0]["variant_id"]
    response = api_client.get(
        f"/api/v1/exports/999999/variants/{variant_id}/pdf",
        headers=headers,
    )
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# Original (unshuffled) exam export
# ---------------------------------------------------------------------------

def test_export_original_pdf_returns_200(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, _variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )

    response = api_client.get(f"/api/v1/exports/{exam_id}/original/pdf", headers=headers)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/pdf")
    assert response.content[:4] == b"%PDF"


def test_export_original_pdf_content_disposition(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, _variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )

    response = api_client.get(f"/api/v1/exports/{exam_id}/original/pdf", headers=headers)
    disposition = response.headers["content-disposition"]
    assert "attachment" in disposition
    assert f"exam_{exam_id}_original_instructor_key.pdf" in disposition


def test_export_original_docx_returns_200(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, _variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )

    response = api_client.get(f"/api/v1/exports/{exam_id}/original/docx", headers=headers)
    assert response.status_code == 200
    assert "wordprocessingml" in response.headers["content-type"]
    assert response.content[:2] == b"PK"


def test_export_original_does_not_require_generated_variants(
    api_client, db_connection, instructor_user, offering_id
):
    """The original exam is exportable straight from its attached questions,
    with no dependency on any variant ever having been generated."""
    headers = auth_headers(instructor_user)
    exam = create_exam_via_api(api_client, headers, offering_id, "No Variants Yet Exam")
    exam_id = exam["exam_id"]
    question_ids = [_create_question_with_options(db_connection, "Only Q1", ["A", "B"])]
    _attach_questions_to_exam(db_connection, exam_id, question_ids)
    _finalize_exam(api_client, headers, exam_id)

    response = api_client.get(f"/api/v1/exports/{exam_id}/original/pdf", headers=headers)
    assert response.status_code == 200


def test_export_original_wrong_instructor_returns_404(
    api_client, db_connection, instructor_user, other_instructor, offering_id
):
    headers, exam_id, _variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )
    other_headers = auth_headers(other_instructor)

    response = api_client.get(
        f"/api/v1/exports/{exam_id}/original/pdf",
        headers=other_headers,
    )
    assert response.status_code == 404


def test_export_original_unauthenticated_returns_403(api_client, db_connection, instructor_user, offering_id):
    headers, exam_id, _variants = _seed_export_ready_exam(
        api_client, db_connection, instructor_user, offering_id
    )

    response = api_client.get(f"/api/v1/exports/{exam_id}/original/pdf")
    assert response.status_code == 403

from tests.integration.conftest import auth_headers, create_exam_via_api


def test_list_exams_returns_created_exam(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "List Test Exam")

    response = api_client.get("/api/v1/exams", headers=headers)

    assert response.status_code == 200
    exam_ids = [exam["exam_id"] for exam in response.json()]
    assert created["exam_id"] in exam_ids


def test_get_exam_returns_exam_details(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "Get Test Exam")

    response = api_client.get(f"/api/v1/exams/{created['exam_id']}", headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["exam_id"] == created["exam_id"]
    assert body["exam_title"] == "Get Test Exam"
    assert body["status"] == "draft"
    assert body["created_by_user_id"] == instructor_user


def test_update_exam_persists_changes(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "Before Update")

    patch_response = api_client.patch(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
        json={
            "exam_title": "After Update",
            "total_marks": 75,
            "instructions": "Updated instructions.",
        },
    )
    assert patch_response.status_code == 200

    get_response = api_client.get(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
    )
    assert get_response.status_code == 200
    body = get_response.json()
    assert body["exam_title"] == "After Update"
    assert body["total_marks"] == 75
    assert body["instructions"] == "Updated instructions."


def test_archive_exam_sets_archived_status(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    created = create_exam_via_api(api_client, headers, offering_id, "Archive Me")

    archive_response = api_client.patch(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
        json={"status": "archived"},
    )
    assert archive_response.status_code == 200
    assert archive_response.json()["status"] == "archived"

    get_response = api_client.get(
        f"/api/v1/exams/{created['exam_id']}",
        headers=headers,
    )
    assert get_response.status_code == 200
    assert get_response.json()["status"] == "archived"


def test_list_exams_filters_by_archived_status(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)
    active = create_exam_via_api(api_client, headers, offering_id, "Active Exam")
    archived = create_exam_via_api(api_client, headers, offering_id, "Archived Exam")

    api_client.patch(
        f"/api/v1/exams/{archived['exam_id']}",
        headers=headers,
        json={"status": "archived"},
    )

    response = api_client.get("/api/v1/exams?status=archived", headers=headers)

    assert response.status_code == 200
    archived_ids = {exam["exam_id"] for exam in response.json()}
    assert archived["exam_id"] in archived_ids
    assert active["exam_id"] not in archived_ids


def test_other_instructor_cannot_view_exam(
    api_client, instructor_user, other_instructor, offering_id
):
    owner_headers = auth_headers(instructor_user)
    other_headers = auth_headers(other_instructor)
    created = create_exam_via_api(api_client, owner_headers, offering_id, "Private Exam")

    response = api_client.get(
        f"/api/v1/exams/{created['exam_id']}",
        headers=other_headers,
    )

    assert response.status_code == 404

def test_duplicate_exam_creates_new_draft(api_client, instructor_user, offering_id):
    headers = auth_headers(instructor_user)

    # Create the original exam
    original = create_exam_via_api(api_client, headers, offering_id, "Midterm Exam 2026")

    # If the original was finalized, the duplicate should still be a draft
    api_client.patch(
        f"/api/v1/exams/{original['exam_id']}",
        headers=headers,
        json={"status": "finalized"}
    )

    # Trigger Duplication
    duplicate_response = api_client.post(
        f"/api/v1/exams/{original['exam_id']}/duplicate",
        headers=headers
    )

    assert duplicate_response.status_code == 201
    duplicate = duplicate_response.json()

    # Assertions
    assert duplicate["exam_id"] != original["exam_id"] # Must be a new ID
    assert duplicate["exam_title"] == "Midterm Exam 2026 (Copy)"
    assert duplicate["status"] == "draft" # Must reset to draft
    assert duplicate["total_marks"] == original["total_marks"]
    assert duplicate["instructions"] == original["instructions"]

def test_cannot_duplicate_other_instructors_exam(api_client, instructor_user, other_instructor, offering_id):
    owner_headers = auth_headers(instructor_user)
    other_headers = auth_headers(other_instructor)

    original = create_exam_via_api(api_client, owner_headers, offering_id, "Private Exam")

    # The other instructor attempts to duplicate it
    response = api_client.post(
        f"/api/v1/exams/{original['exam_id']}/duplicate",
        headers=other_headers
    )

    assert response.status_code == 404

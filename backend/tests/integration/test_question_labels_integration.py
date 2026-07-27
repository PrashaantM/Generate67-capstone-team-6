"""
Integration tests for the reusable QuestionLabel system.

Endpoints under test:
    GET    /api/v1/courses/{course_id}/labels
    POST   /api/v1/courses/{course_id}/labels
    PATCH  /api/v1/labels/{label_id}
    DELETE /api/v1/labels/{label_id}
    GET    /api/v1/banks/{bank_id}/questions/{question_id}/labels
    POST   /api/v1/banks/{bank_id}/questions/{question_id}/labels
    DELETE /api/v1/banks/{bank_id}/questions/{question_id}/labels/{label_id}
    GET    /api/v1/banks/{bank_id}/questions/{question_id}/labels/history
    GET    /api/v1/banks/{bank_id}/questions?label_ids=...&match=...
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers, create_exam_via_api


@pytest.fixture
def question_in_bank(db_connection):
    """Creates an instructor, course, bank, and one active question."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Label", "Instructor", f"label-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        user_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (user_id, "Label Course", f"LBL{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, user_id, "Label Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Labeled question",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_id, question_id),
        )

    db_connection.commit()

    yield user_id, course_id, bank_id, question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM question_label WHERE course_id = %s", (course_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def _create_label(api_client, user_id, course_id, name, **extra):
    response = api_client.post(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
        json={"name": name, **extra},
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_create_label_returns_usage_count_zero(api_client, question_in_bank):
    user_id, course_id, bank_id, _question_id = question_in_bank

    label = _create_label(api_client, user_id, course_id, "Algebra")

    assert label["name"] == "Algebra"
    assert label["usage_count"] == 0


def test_create_label_prevents_duplicate_names_in_course(api_client, question_in_bank):
    user_id, course_id, bank_id, _question_id = question_in_bank

    _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.post(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
        json={"name": "algebra"},
    )

    assert response.status_code == 409


def test_list_course_labels_returns_created_labels(api_client, question_in_bank):
    user_id, course_id, bank_id, _question_id = question_in_bank

    _create_label(api_client, user_id, course_id, "Algebra")
    _create_label(api_client, user_id, course_id, "Geometry")

    response = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    names = {label["name"] for label in response.json()}
    assert names == {"Algebra", "Geometry"}


def test_update_label_renames_and_recolors(api_client, question_in_bank):
    user_id, course_id, bank_id, _question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.patch(
        f"/api/v1/labels/{label['label_id']}",
        headers=auth_headers(user_id),
        json={"name": "Advanced Algebra", "color": "#FF8800"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Advanced Algebra"
    assert body["color"] == "#FF8800"


def test_update_label_rejects_rename_to_existing_name(api_client, question_in_bank):
    user_id, course_id, bank_id, _question_id = question_in_bank
    _create_label(api_client, user_id, course_id, "Algebra")
    geometry = _create_label(api_client, user_id, course_id, "Geometry")

    response = api_client.patch(
        f"/api/v1/labels/{geometry['label_id']}",
        headers=auth_headers(user_id),
        json={"name": "algebra"},
    )

    assert response.status_code == 409


def test_update_label_clears_color_with_explicit_null(api_client, question_in_bank):
    """A previously-set color must be clearable via {"color": null}, not
    silently ignored -- exercises the update_description/update_color
    presence flags rather than relying on the value being non-None."""
    user_id, course_id, bank_id, _question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra", color="#FF8800")
    assert label["color"] == "#FF8800"

    response = api_client.patch(
        f"/api/v1/labels/{label['label_id']}",
        headers=auth_headers(user_id),
        json={"color": None},
    )

    assert response.status_code == 200
    assert response.json()["color"] is None


def test_delete_label_removes_it_from_management_list(api_client, question_in_bank):
    user_id, course_id, bank_id, _question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    delete_response = api_client.delete(
        f"/api/v1/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )
    assert delete_response.status_code == 204

    list_response = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
    )
    assert list_response.json() == []


def test_assign_label_returns_updated_label_list(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    assert response.status_code == 201
    assert [entry["name"] for entry in response.json()] == ["Algebra"]


def test_assigning_same_label_twice_is_idempotent(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    assert response.status_code == 201
    assert [entry["name"] for entry in response.json()] == ["Algebra"]


def test_assign_label_increments_usage_count(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    response = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
    )
    assert response.json()[0]["usage_count"] == 1


def test_remove_label_returns_updated_label_list(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_remove_label_decrements_usage_count(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    response = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
    )
    assert response.json()[0]["usage_count"] == 0


def test_remove_unassigned_label_returns_404(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 404


def test_list_question_labels_reflects_assignments(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    assert [entry["name"] for entry in response.json()] == ["Algebra"]


def test_list_questions_filters_by_single_label(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    algebra = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": algebra["label_id"]},
    )

    matching = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={"label_ids": [algebra["label_id"]]},
    )
    assert matching.status_code == 200
    assert len(matching.json()) == 1
    assert matching.json()[0]["question_id"] == question_id

    geometry = _create_label(api_client, user_id, course_id, "Geometry")
    non_matching = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={"label_ids": [geometry["label_id"]]},
    )
    assert non_matching.status_code == 200
    assert non_matching.json() == []


def test_list_questions_filters_by_multiple_labels_match_any(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    algebra = _create_label(api_client, user_id, course_id, "Algebra")
    geometry = _create_label(api_client, user_id, course_id, "Geometry")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": algebra["label_id"]},
    )

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={"label_ids": [algebra["label_id"], geometry["label_id"]], "match": "any"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["question_id"] == question_id


def test_list_questions_filters_by_multiple_labels_match_all(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    algebra = _create_label(api_client, user_id, course_id, "Algebra")
    geometry = _create_label(api_client, user_id, course_id, "Geometry")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": algebra["label_id"]},
    )

    # Only carries "Algebra" -- match=all against both labels excludes it.
    only_algebra = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={"label_ids": [algebra["label_id"], geometry["label_id"]], "match": "all"},
    )
    assert only_algebra.status_code == 200
    assert only_algebra.json() == []

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": geometry["label_id"]},
    )

    both_labels = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={"label_ids": [algebra["label_id"], geometry["label_id"]], "match": "all"},
    )
    assert both_labels.status_code == 200
    assert len(both_labels.json()) == 1
    assert both_labels.json()[0]["question_id"] == question_id


def test_list_questions_match_all_tolerates_duplicate_label_ids(api_client, question_in_bank):
    """A repeated label_id in the query string (e.g. a checkbox UI resubmit)
    must not make match=all unsatisfiable -- the filter should dedup before
    comparing counts."""
    user_id, course_id, bank_id, question_id = question_in_bank
    algebra = _create_label(api_client, user_id, course_id, "Algebra")
    geometry = _create_label(api_client, user_id, course_id, "Geometry")

    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": algebra["label_id"]},
    )
    api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": geometry["label_id"]},
    )

    response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        params={
            "label_ids": [algebra["label_id"], algebra["label_id"], geometry["label_id"]],
            "match": "all",
        },
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["question_id"] == question_id


@pytest.fixture
def collaborator_in_bank(db_connection, question_in_bank):
    """Adds a second instructor as a course_member (co_instructor) on the
    same course as `question_in_bank`, to exercise the shared-course access
    model (user_can_access_course) rather than sole-creator ownership."""
    _owner_id, course_id, bank_id, _question_id = question_in_bank
    suffix = uuid.uuid4().hex[:8]

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            (
                "Collaborator",
                "Instructor",
                f"label-collab-{suffix}@example.com",
                "hashed_pass",
                "instructor",
            ),
        )
        collaborator_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course_member (course_id, user_id, role) VALUES (%s, %s, 'co_instructor')",
            (course_id, collaborator_id),
        )
    db_connection.commit()

    yield collaborator_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM course_member WHERE course_id = %s AND user_id = %s",
                (course_id, collaborator_id),
            )
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (collaborator_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_collaborator_can_manage_course_labels(
    api_client, question_in_bank, collaborator_in_bank
):
    """A course_member (not the creator) can list/create labels for the
    course -- the shared-course access model, not sole-creator ownership."""
    _owner_id, course_id, bank_id, _question_id = question_in_bank
    collaborator_id = collaborator_in_bank

    label = _create_label(api_client, collaborator_id, course_id, "Algebra")
    assert label["name"] == "Algebra"

    listed = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(collaborator_id),
    )
    assert listed.status_code == 200
    assert [row["label_id"] for row in listed.json()] == [label["label_id"]]


def test_collaborator_can_assign_and_remove_question_labels(
    api_client, question_in_bank, collaborator_in_bank
):
    """A course_member can also assign/remove/list labels on a question it
    doesn't own, since question label routes resolve access through the
    same user_can_access_course check as course-level label management."""
    owner_id, course_id, bank_id, question_id = question_in_bank
    collaborator_id = collaborator_in_bank

    label = _create_label(api_client, owner_id, course_id, "Geometry")

    assign_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(collaborator_id),
        json={"label_id": label["label_id"]},
    )
    assert assign_response.status_code == 201, assign_response.text
    assert [row["label_id"] for row in assign_response.json()] == [label["label_id"]]

    listed = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(collaborator_id),
    )
    assert listed.status_code == 200
    assert [row["label_id"] for row in listed.json()] == [label["label_id"]]

    remove_response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(collaborator_id),
    )
    assert remove_response.status_code == 200
    assert remove_response.json() == []


@pytest.fixture
def foreign_course_label(api_client, db_connection, question_in_bank):
    """A label scoped to a second course owned by the same instructor --
    proves label_ids is scoped per-course, not just per-user, since the
    instructor legitimately owns both courses but the label still shouldn't
    cross between them."""
    owner_id, _course_id, bank_id, _question_id = question_in_bank
    suffix = uuid.uuid4().hex[:8]

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (owner_id, "Other Course", f"OTH{suffix[:5].upper()}"),
        )
        other_course_id = cursor.fetchone()[0]
    db_connection.commit()

    label = _create_label(api_client, owner_id, other_course_id, "Foreign Label")

    yield other_course_id, label

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_label WHERE course_id = %s", (other_course_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (other_course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_create_question_rejects_a_label_id_from_another_course(
    api_client, question_in_bank, foreign_course_label
):
    """label_ids on question creation must be scoped to the question's own
    course, same as the dedicated assign endpoint. A foreign-course id
    rejects the whole request (404) rather than silently dropping it --
    consistent with the dedicated assign endpoint's contract."""
    user_id, course_id, bank_id, _question_id = question_in_bank
    _other_course_id, foreign_label = foreign_course_label
    own_label = _create_label(api_client, user_id, course_id, "Own Course Label")

    before = api_client.get(
        f"/api/v1/banks/{bank_id}/questions", headers=auth_headers(user_id), params={"status": "all"}
    ).json()

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        json={
            "question_text": "Cross-course label attempt",
            "difficulty": "easy",
            "status": "active",
            "answer_options": [{"option_text": "Yes"}, {"option_text": "No"}],
            "correct_option_indices": [0],
            "label_ids": [own_label["label_id"], foreign_label["label_id"]],
        },
    )

    assert response.status_code == 404, response.text

    after = api_client.get(
        f"/api/v1/banks/{bank_id}/questions", headers=auth_headers(user_id), params={"status": "all"}
    ).json()
    assert len(after) == len(before)


def test_create_question_rejects_a_nonexistent_label_id(api_client, question_in_bank):
    user_id, _course_id, bank_id, _question_id = question_in_bank

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=auth_headers(user_id),
        json={
            "question_text": "Nonexistent label attempt",
            "difficulty": "easy",
            "status": "active",
            "answer_options": [{"option_text": "Yes"}, {"option_text": "No"}],
            "correct_option_indices": [0],
            "label_ids": [999999999],
        },
    )

    assert response.status_code == 404, response.text


def test_update_question_rejects_a_label_id_from_another_course(
    api_client, question_in_bank, foreign_course_label
):
    """Same scoping guarantee on the update path: replacing a question's
    labels must not be able to pull in a label from another course, and a
    foreign id rejects the whole replacement rather than dropping it."""
    user_id, course_id, bank_id, question_id = question_in_bank
    _other_course_id, foreign_label = foreign_course_label
    own_label = _create_label(api_client, user_id, course_id, "Own Course Label")

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [own_label["label_id"], foreign_label["label_id"]]},
    )

    assert response.status_code == 404, response.text


def test_update_question_rejects_replacement_with_only_a_foreign_course_label(
    api_client, question_in_bank, foreign_course_label
):
    """Destructive-partial-success regression: a question already carries a
    valid label. A replacement request containing *only* a foreign-course
    label must be rejected (404) and the original assignment must survive --
    not be removed before the invalid id is discovered."""
    user_id, course_id, bank_id, question_id = question_in_bank
    _other_course_id, foreign_label = foreign_course_label
    own_label = _create_label(api_client, user_id, course_id, "Own Course Label")

    assign_response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [own_label["label_id"]]},
    )
    assert assign_response.status_code == 200, assign_response.text

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [foreign_label["label_id"]]},
    )
    assert response.status_code == 404, response.text

    current = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
    )
    assert [row["label_id"] for row in current.json()] == [own_label["label_id"]]


def test_update_question_rejects_replacement_with_only_a_nonexistent_label(
    api_client, question_in_bank
):
    user_id, course_id, bank_id, question_id = question_in_bank
    own_label = _create_label(api_client, user_id, course_id, "Own Course Label")

    assign_response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [own_label["label_id"]]},
    )
    assert assign_response.status_code == 200, assign_response.text

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [999999999]},
    )
    assert response.status_code == 404, response.text

    current = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
    )
    assert [row["label_id"] for row in current.json()] == [own_label["label_id"]]


def test_update_question_rejects_replacement_with_mixed_valid_and_invalid_labels(
    api_client, question_in_bank, foreign_course_label
):
    """A mix of one valid and one invalid id must reject the whole request --
    the valid id must not get partially applied."""
    user_id, course_id, bank_id, question_id = question_in_bank
    _other_course_id, foreign_label = foreign_course_label
    own_label = _create_label(api_client, user_id, course_id, "Own Course Label")
    new_valid_label = _create_label(api_client, user_id, course_id, "New Valid Label")

    assign_response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [own_label["label_id"]]},
    )
    assert assign_response.status_code == 200, assign_response.text

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [new_valid_label["label_id"], foreign_label["label_id"]]},
    )
    assert response.status_code == 404, response.text

    current = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
    )
    assert [row["label_id"] for row in current.json()] == [own_label["label_id"]]


def test_update_question_combining_label_ids_with_another_field_succeeds(
    api_client, question_in_bank
):
    """Regression test: PATCHing label_ids together with a scalar field (e.g.
    topic) must not 500. The label-scope check inside the same request needs
    question_row["course_id"], which an earlier bug lost when the scalar-field
    UPDATE...RETURNING replaced question_row instead of merging into it."""
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"topic": "Updated Topic", "label_ids": [label["label_id"]]},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["topic"] == "Updated Topic"
    assert [row["label_id"] for row in body["labels"]] == [label["label_id"]]


def test_assign_label_on_archived_question_returns_409(api_client, question_in_bank, db_connection):
    """Regression test: assigning/removing a label on an individually
    archived question must be rejected, matching the archived-question
    invariant enforced on the question-update/tag endpoints."""
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE question SET status = 'archived' WHERE question_id = %s",
            (question_id,),
        )
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    assert response.status_code == 409


# ---------------------------------------------------------------------------
# Shared-question cross-course label isolation.
#
# A question can be linked to banks in more than one course (schema allows
# it: question_bank_question is only unique on (bank_id, question_id)), but
# question_label_assignment carries no course/bank context of its own. These
# tests prove that a course's view of a shared question never leaks another
# course's label names/colours/ids, across every surface that reads or
# mutates labels for a question.
# ---------------------------------------------------------------------------


@pytest.fixture
def other_course_with_offering(db_connection):
    """A second course + offering owned by a *different* instructor than
    question_in_bank's owner, with its own active bank linked to the
    offering -- used to prove isolation between two genuinely separate
    instructors, not just two courses owned by the same person."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user" (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            ("Other", "Instructor", f"label-other-{suffix}@example.com", "hashed_pass", "instructor"),
        )
        other_user_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (other_user_id, "Other Instructor Course", f"OIC{suffix[:5].upper()}"),
        )
        other_course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (other_course_id, other_user_id, "Other Instructor Bank"),
        )
        other_bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course_offering (course_id, section, term, year) "
            "VALUES (%s, %s, %s, %s) RETURNING offering_id",
            (other_course_id, "001", "Winter", 2026),
        )
        other_offering_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO offering_question_bank (offering_id, bank_id) "
            "VALUES (%s, %s) ON CONFLICT DO NOTHING",
            (other_offering_id, other_bank_id),
        )
    db_connection.commit()

    yield other_user_id, other_course_id, other_bank_id, other_offering_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM course_offering WHERE offering_id = %s", (other_offering_id,))
            cursor.execute("DELETE FROM question_label WHERE course_id = %s", (other_course_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (other_bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (other_course_id,))
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (other_user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


@pytest.fixture
def shared_question_across_courses(db_connection, question_in_bank, other_course_with_offering):
    """Links question_in_bank's question into a second, different-course
    bank -- simulating a question genuinely shared across courses."""
    _owner_id, _course_id, bank_id, question_id = question_in_bank
    _other_user_id, _other_course_id, other_bank_id, _other_offering_id = other_course_with_offering

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (other_bank_id, question_id),
        )
    db_connection.commit()

    yield question_id

    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM question_bank_question WHERE bank_id = %s AND question_id = %s",
                (other_bank_id, question_id),
            )
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_shared_question_label_isolation_across_courses(
    api_client,
    question_in_bank,
    other_course_with_offering,
    shared_question_across_courses,
):
    """Course B (a different instructor's course) must never see, filter by,
    remove, or otherwise touch Course A's label on a question shared between
    their two banks -- covers bank listing, label filtering, direct removal,
    PATCH replacement, and exam-question/available-question responses."""
    owner_a, course_a, bank_a, question_id = question_in_bank
    owner_b, course_b, bank_b, offering_b = other_course_with_offering
    assert shared_question_across_courses == question_id

    label_a = _create_label(api_client, owner_a, course_a, "Course A Label")
    assign_a = api_client.post(
        f"/api/v1/banks/{bank_a}/questions/{question_id}/labels",
        headers=auth_headers(owner_a),
        json={"label_id": label_a["label_id"]},
    )
    assert assign_a.status_code == 201, assign_a.text

    label_b = _create_label(api_client, owner_b, course_b, "Course B Label")

    # See: Course B's bank listing of the shared question must not include
    # Course A's label name/colour/id.
    listing = api_client.get(
        f"/api/v1/banks/{bank_b}/questions",
        headers=auth_headers(owner_b),
        params={"status": "all"},
    )
    assert listing.status_code == 200
    shared_row = next(row for row in listing.json() if row["question_id"] == question_id)
    assert shared_row["labels"] == []

    # Filter: Course B can't use Course A's label_id to filter its own
    # bank's question list.
    filtered = api_client.get(
        f"/api/v1/banks/{bank_b}/questions",
        headers=auth_headers(owner_b),
        params={"label_ids": [label_a["label_id"]], "status": "all"},
    )
    assert filtered.status_code == 200
    assert filtered.json() == []

    # Remove: Course B cannot remove Course A's assignment via its own
    # bank_b-scoped question-labels endpoint.
    remove_response = api_client.delete(
        f"/api/v1/banks/{bank_b}/questions/{question_id}/labels/{label_a['label_id']}",
        headers=auth_headers(owner_b),
    )
    assert remove_response.status_code == 404

    # Replace: Course B replacing the shared question's labels through its
    # own bank_id must not be able to touch Course A's assignment.
    replace_response = api_client.patch(
        f"/api/v1/banks/{bank_b}/questions/{question_id}",
        headers=auth_headers(owner_b),
        json={"label_ids": [label_b["label_id"]]},
    )
    assert replace_response.status_code == 200, replace_response.text
    assert {row["label_id"] for row in replace_response.json()["labels"]} == {
        label_b["label_id"]
    }

    # Course A's assignment must have survived Course B's replacement.
    course_a_view = api_client.get(
        f"/api/v1/banks/{bank_a}/questions",
        headers=auth_headers(owner_a),
        params={"status": "all"},
    )
    shared_row_a = next(
        row for row in course_a_view.json() if row["question_id"] == question_id
    )
    assert {row["label_id"] for row in shared_row_a["labels"]} == {label_a["label_id"]}

    # Exam-question / available-question responses: attaching the shared
    # question to a Course B exam must not surface Course A's label.
    exam = create_exam_via_api(api_client, auth_headers(owner_b), offering_b, "Isolation Exam")

    available = api_client.get(
        f"/api/v1/exams/{exam['exam_id']}/available-questions",
        headers=auth_headers(owner_b),
    )
    assert available.status_code == 200
    for row in available.json():
        assert all(label["label_id"] != label_a["label_id"] for label in row["labels"])

    attach = api_client.post(
        f"/api/v1/exams/{exam['exam_id']}/questions/bulk",
        headers=auth_headers(owner_b),
        json={"questions": [{"question_id": question_id, "question_number": 1, "marks": 2}]},
    )
    assert attach.status_code == 201, attach.text
    assert all(
        label["label_id"] != label_a["label_id"] for label in attach.json()[0]["labels"]
    )

    exam_questions = api_client.get(
        f"/api/v1/exams/{exam['exam_id']}/questions",
        headers=auth_headers(owner_b),
    )
    assert exam_questions.status_code == 200
    exam_row = next(
        row for row in exam_questions.json() if row["question_id"] == question_id
    )
    assert all(label["label_id"] != label_a["label_id"] for label in exam_row["labels"])


def test_shared_question_label_history_isolated_across_courses(
    api_client,
    question_in_bank,
    other_course_with_offering,
    shared_question_across_courses,
):
    """Course B must never see Course A's label history for a question
    shared between their two banks -- neither while Course A's label still
    exists (label_id, name, actor, timestamps) nor after it's deleted, when
    label_id is nulled by the FK and only the scope/course_id snapshot
    recorded at write time still protects the row."""
    owner_a, course_a, bank_a, question_id = question_in_bank
    owner_b, _course_b, bank_b, _offering_b = other_course_with_offering
    assert shared_question_across_courses == question_id

    label_a = _create_label(api_client, owner_a, course_a, "Course A History Label")
    assign_a = api_client.post(
        f"/api/v1/banks/{bank_a}/questions/{question_id}/labels",
        headers=auth_headers(owner_a),
        json={"label_id": label_a["label_id"]},
    )
    assert assign_a.status_code == 201, assign_a.text

    history_before = api_client.get(
        f"/api/v1/banks/{bank_b}/questions/{question_id}/labels/history",
        headers=auth_headers(owner_b),
    )
    assert history_before.status_code == 200
    assert history_before.json() == []

    history_a_before = api_client.get(
        f"/api/v1/banks/{bank_a}/questions/{question_id}/labels/history",
        headers=auth_headers(owner_a),
    )
    assert [e["label_id"] for e in history_a_before.json()] == [label_a["label_id"]]

    delete_response = api_client.delete(
        f"/api/v1/labels/{label_a['label_id']}",
        headers=auth_headers(owner_a),
    )
    assert delete_response.status_code == 204

    history_after = api_client.get(
        f"/api/v1/banks/{bank_b}/questions/{question_id}/labels/history",
        headers=auth_headers(owner_b),
    )
    assert history_after.status_code == 200
    assert history_after.json() == []


@pytest.fixture
def second_course_same_instructor(db_connection, question_in_bank):
    """A second course + active bank owned by the SAME instructor as
    question_in_bank's owner -- used to prove bank-scoped label routes
    resolve the requesting bank's own course context even when one
    instructor can access both courses, regardless of which bank_id is
    numerically lower."""
    owner_id, _course_id, _bank_id, _question_id = question_in_bank
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) VALUES (%s, %s, %s) RETURNING course_id",
            (owner_id, "Second Course Same Owner", f"SCO{suffix[:5].upper()}"),
        )
        course_id_2 = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, status) "
            "VALUES (%s, %s, %s, 'active') RETURNING bank_id",
            (course_id_2, owner_id, "Second Bank Same Owner"),
        )
        bank_id_2 = cursor.fetchone()[0]
    db_connection.commit()

    yield course_id_2, bank_id_2

    try:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM question_label WHERE course_id = %s", (course_id_2,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id_2,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id_2,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_same_instructor_bank_scoped_routes_use_the_requesting_banks_course(
    api_client, question_in_bank, second_course_same_instructor, db_connection
):
    """One instructor who owns both Course A and Course B must get Course
    A's label context when going through bank_a and Course B's when going
    through bank_b -- regardless of which bank_id happens to be numerically
    lower. The prior bank-agnostic lookup always picked the lowest bank_id
    linked to the question, for any caller -- this covers the case that
    slipped through the two-different-instructors regression test above:
    one instructor with access to both courses."""
    owner, course_a, bank_a, question_id = question_in_bank
    course_b, bank_b = second_course_same_instructor

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (bank_b, question_id),
        )
    db_connection.commit()

    # Deliberately don't assume bank_a < bank_b -- the bug was keying off
    # whichever bank_id sorted lowest, so pin down which course that
    # actually is for this run and assert the *other* one still works.
    lower_bank, higher_bank = sorted([bank_a, bank_b])
    lower_course = course_a if lower_bank == bank_a else course_b
    higher_course = course_b if lower_bank == bank_a else course_a

    label_lower = _create_label(api_client, owner, lower_course, "Lower Course Label")
    label_higher = _create_label(api_client, owner, higher_course, "Higher Course Label")

    # Assign via the higher bank_id -- must resolve to the higher bank's
    # own course, not fall back to the lower bank_id.
    assign_higher = api_client.post(
        f"/api/v1/banks/{higher_bank}/questions/{question_id}/labels",
        headers=auth_headers(owner),
        json={"label_id": label_higher["label_id"]},
    )
    assert assign_higher.status_code == 201, assign_higher.text
    assert [e["label_id"] for e in assign_higher.json()] == [label_higher["label_id"]]

    # A label belonging to the lower course must be rejected when assigning
    # through the higher bank.
    reject_lower_via_higher = api_client.post(
        f"/api/v1/banks/{higher_bank}/questions/{question_id}/labels",
        headers=auth_headers(owner),
        json={"label_id": label_lower["label_id"]},
    )
    assert reject_lower_via_higher.status_code == 404

    # Listing/history via the lower bank_id must show none of the higher
    # course's assignment or history.
    list_via_lower = api_client.get(
        f"/api/v1/banks/{lower_bank}/questions/{question_id}/labels",
        headers=auth_headers(owner),
    )
    assert list_via_lower.status_code == 200
    assert list_via_lower.json() == []

    history_via_lower = api_client.get(
        f"/api/v1/banks/{lower_bank}/questions/{question_id}/labels/history",
        headers=auth_headers(owner),
    )
    assert history_via_lower.status_code == 200
    assert history_via_lower.json() == []

    # Removing the higher course's label via the lower bank must not touch
    # it -- a foreign label_id looks unassigned there.
    remove_via_lower = api_client.delete(
        f"/api/v1/banks/{lower_bank}/questions/{question_id}/labels/{label_higher['label_id']}",
        headers=auth_headers(owner),
    )
    assert remove_via_lower.status_code == 404

    # The higher course's assignment must have survived untouched.
    list_via_higher = api_client.get(
        f"/api/v1/banks/{higher_bank}/questions/{question_id}/labels",
        headers=auth_headers(owner),
    )
    assert [e["label_id"] for e in list_via_higher.json()] == [label_higher["label_id"]]


# ---------------------------------------------------------------------------
# Archived-course label mutation guard.
# ---------------------------------------------------------------------------


def test_archived_course_permits_label_reads(api_client, question_in_bank, db_connection):
    user_id, course_id, bank_id, _question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE course SET status = 'archived' WHERE course_id = %s", (course_id,))
    db_connection.commit()

    response = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    assert [row["label_id"] for row in response.json()] == [label["label_id"]]


def test_archived_course_blocks_label_creation(api_client, question_in_bank, db_connection):
    user_id, course_id, bank_id, _question_id = question_in_bank

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE course SET status = 'archived' WHERE course_id = %s", (course_id,))
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
        json={"name": "New Label"},
    )

    assert response.status_code == 409


def test_archived_course_blocks_label_update(api_client, question_in_bank, db_connection):
    user_id, course_id, bank_id, _question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE course SET status = 'archived' WHERE course_id = %s", (course_id,))
    db_connection.commit()

    response = api_client.patch(
        f"/api/v1/labels/{label['label_id']}",
        headers=auth_headers(user_id),
        json={"name": "Renamed"},
    )

    assert response.status_code == 409


def test_archived_course_blocks_label_deletion(api_client, question_in_bank, db_connection):
    user_id, course_id, bank_id, _question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE course SET status = 'archived' WHERE course_id = %s", (course_id,))
    db_connection.commit()

    response = api_client.delete(
        f"/api/v1/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 409


def test_archived_course_blocks_question_label_assignment(
    api_client, question_in_bank, db_connection
):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE course SET status = 'archived' WHERE course_id = %s", (course_id,))
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    assert response.status_code == 409


def test_archived_course_blocks_question_label_removal(
    api_client, question_in_bank, db_connection
):
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    assign_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    assert assign_response.status_code == 201, assign_response.text

    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE course SET status = 'archived' WHERE course_id = %s", (course_id,))
    db_connection.commit()

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 409


# ---------------------------------------------------------------------------
# Follow-up correctness fixes.
# ---------------------------------------------------------------------------


def test_duplicate_label_assignment_does_not_double_log_audit(
    api_client, question_in_bank, db_connection
):
    """assign_label is idempotent (returns False on a duplicate), so a
    second assign of the same label must not write a second
    'question_label.assign' audit_log entry claiming a mutation happened."""
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    first = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    assert first.status_code == 201, first.text

    second = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    assert second.status_code == 201, second.text

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT COUNT(*) FROM audit_log
            WHERE action = 'question_label.assign' AND target_id = %s
            """,
            (question_id,),
        )
        count = cursor.fetchone()[0]

    assert count == 1


def test_delete_label_writes_removed_history_for_active_assignment(
    api_client, question_in_bank, db_connection
):
    """Deleting a label that's still assigned to a question must append a
    'removed' question_label_history entry -- otherwise history shows the
    label being added but never shows its assignment ending."""
    user_id, course_id, bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    assign_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    assert assign_response.status_code == 201, assign_response.text

    delete_response = api_client.delete(
        f"/api/v1/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )
    assert delete_response.status_code == 204

    history_response = api_client.get(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/history",
        headers=auth_headers(user_id),
    )
    assert history_response.status_code == 200
    actions = [entry["action"] for entry in history_response.json()]
    assert actions == ["removed", "added"]

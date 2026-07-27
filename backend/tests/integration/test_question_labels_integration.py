"""
Integration tests for the reusable QuestionLabel system.

Endpoints under test:
    GET    /api/v1/courses/{course_id}/labels
    POST   /api/v1/courses/{course_id}/labels
    PATCH  /api/v1/labels/{label_id}
    DELETE /api/v1/labels/{label_id}
    GET    /api/v1/questions/{question_id}/labels
    POST   /api/v1/questions/{question_id}/labels
    DELETE /api/v1/questions/{question_id}/labels/{label_id}
    GET    /api/v1/banks/{bank_id}/questions?label_ids=...&match=...
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers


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
    user_id, course_id, _bank_id, _question_id = question_in_bank

    label = _create_label(api_client, user_id, course_id, "Algebra")

    assert label["name"] == "Algebra"
    assert label["usage_count"] == 0


def test_create_label_prevents_duplicate_names_in_course(api_client, question_in_bank):
    user_id, course_id, _bank_id, _question_id = question_in_bank

    _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.post(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
        json={"name": "algebra"},
    )

    assert response.status_code == 409


def test_list_course_labels_returns_created_labels(api_client, question_in_bank):
    user_id, course_id, _bank_id, _question_id = question_in_bank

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
    user_id, course_id, _bank_id, _question_id = question_in_bank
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
    user_id, course_id, _bank_id, _question_id = question_in_bank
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
    user_id, course_id, _bank_id, _question_id = question_in_bank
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
    user_id, course_id, _bank_id, _question_id = question_in_bank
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
    user_id, course_id, _bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    assert response.status_code == 201
    assert [entry["name"] for entry in response.json()] == ["Algebra"]


def test_assigning_same_label_twice_is_idempotent(api_client, question_in_bank):
    user_id, course_id, _bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    response = api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    assert response.status_code == 201
    assert [entry["name"] for entry in response.json()] == ["Algebra"]


def test_assign_label_increments_usage_count(api_client, question_in_bank):
    user_id, course_id, _bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    response = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
    )
    assert response.json()[0]["usage_count"] == 1


def test_remove_label_returns_updated_label_list(api_client, question_in_bank):
    user_id, course_id, _bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    response = api_client.delete(
        f"/api/v1/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_remove_label_decrements_usage_count(api_client, question_in_bank):
    user_id, course_id, _bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )
    api_client.delete(
        f"/api/v1/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    response = api_client.get(
        f"/api/v1/courses/{course_id}/labels",
        headers=auth_headers(user_id),
    )
    assert response.json()[0]["usage_count"] == 0


def test_remove_unassigned_label_returns_404(api_client, question_in_bank):
    user_id, course_id, _bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    response = api_client.delete(
        f"/api/v1/questions/{question_id}/labels/{label['label_id']}",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 404


def test_list_question_labels_reflects_assignments(api_client, question_in_bank):
    user_id, course_id, _bank_id, question_id = question_in_bank
    label = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    response = api_client.get(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
    )

    assert response.status_code == 200
    assert [entry["name"] for entry in response.json()] == ["Algebra"]


def test_list_questions_filters_by_single_label(api_client, question_in_bank):
    user_id, course_id, bank_id, question_id = question_in_bank
    algebra = _create_label(api_client, user_id, course_id, "Algebra")

    api_client.post(
        f"/api/v1/questions/{question_id}/labels",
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
        f"/api/v1/questions/{question_id}/labels",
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
        f"/api/v1/questions/{question_id}/labels",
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
        f"/api/v1/questions/{question_id}/labels",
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
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": algebra["label_id"]},
    )
    api_client.post(
        f"/api/v1/questions/{question_id}/labels",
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
    _owner_id, course_id, _bank_id, _question_id = question_in_bank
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
    _owner_id, course_id, _bank_id, _question_id = question_in_bank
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
    owner_id, course_id, _bank_id, question_id = question_in_bank
    collaborator_id = collaborator_in_bank

    label = _create_label(api_client, owner_id, course_id, "Geometry")

    assign_response = api_client.post(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(collaborator_id),
        json={"label_id": label["label_id"]},
    )
    assert assign_response.status_code == 201, assign_response.text
    assert [row["label_id"] for row in assign_response.json()] == [label["label_id"]]

    listed = api_client.get(
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(collaborator_id),
    )
    assert listed.status_code == 200
    assert [row["label_id"] for row in listed.json()] == [label["label_id"]]

    remove_response = api_client.delete(
        f"/api/v1/questions/{question_id}/labels/{label['label_id']}",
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
    owner_id, _course_id, _bank_id, _question_id = question_in_bank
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


def test_create_question_ignores_a_label_id_from_another_course(
    api_client, question_in_bank, foreign_course_label
):
    """label_ids on question creation must be scoped to the question's own
    course, same as the dedicated assign endpoint -- otherwise an instructor
    could attach a label belonging to a different course (#1)."""
    user_id, course_id, bank_id, _question_id = question_in_bank
    _other_course_id, foreign_label = foreign_course_label
    own_label = _create_label(api_client, user_id, course_id, "Own Course Label")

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

    assert response.status_code == 201, response.text
    returned_label_ids = {row["label_id"] for row in response.json()["labels"]}
    assert returned_label_ids == {own_label["label_id"]}


def test_update_question_ignores_a_label_id_from_another_course(
    api_client, question_in_bank, foreign_course_label
):
    """Same scoping guarantee on the update path: replacing a question's
    labels must not be able to pull in a label from another course."""
    user_id, course_id, bank_id, question_id = question_in_bank
    _other_course_id, foreign_label = foreign_course_label
    own_label = _create_label(api_client, user_id, course_id, "Own Course Label")

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=auth_headers(user_id),
        json={"label_ids": [own_label["label_id"], foreign_label["label_id"]]},
    )

    assert response.status_code == 200, response.text
    returned_label_ids = {row["label_id"] for row in response.json()["labels"]}
    assert returned_label_ids == {own_label["label_id"]}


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
        f"/api/v1/questions/{question_id}/labels",
        headers=auth_headers(user_id),
        json={"label_id": label["label_id"]},
    )

    assert response.status_code == 409

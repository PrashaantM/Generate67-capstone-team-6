"""
Integration tests for question_bank_history: field-level edit history for
bank metadata, questions within a bank, and share grant/update/revoke, plus
GET /banks/{bank_id}/history.
"""

import uuid

import pytest

import app.routers.question_banks as question_banks_router
from tests.integration.conftest import auth_headers


# Postgres sequences never roll back, even when the transaction that called
# nextval() does -- so on a long-lived shared dev database, repeated test
# runs monotonically push question_bank_history_history_id_seq upward
# forever. The boundary-crossing test below needs to pad up to the next
# power-of-10 above the current sequence value, which is usually a handful
# of rows but can spike to tens of millions right after crossing a digit
# boundary. Capping it here turns that spike into a skip instead of a
# multi-minute bulk insert.
_MAX_BOUNDARY_PADDING_ROWS = 2000


@pytest.fixture
def history_bank_fixture(db_connection, instructor_user):
    """A course + bank owned by instructor_user. Yields (course_id, bank_id)."""
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "History Course", f"HIS{suffix[:5].upper()}"),
        )
        course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (course_id, instructor_user, "History Bank"),
        )
        bank_id = cursor.fetchone()[0]
    db_connection.commit()

    yield course_id, bank_id

    try:
        with db_connection.cursor() as cursor:
            # question_bank_history cascades from question_bank.
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def _get_history(api_client, bank_id, course_id, user_id, **params):
    response = api_client.get(
        f"/api/v1/banks/{bank_id}/history",
        headers=auth_headers(user_id),
        params={"course_id": course_id, **params},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_rename_bank_records_field_level_history(
    api_client, history_bank_fixture, instructor_user
):
    course_id, bank_id = history_bank_fixture

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}",
        headers=auth_headers(instructor_user),
        params={"course_id": course_id},
        json={"bank_name": "Renamed Bank"},
    )
    assert response.status_code == 200

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    rename_entries = [e for e in entries if e["field_name"] == "bank_name"]
    assert len(rename_entries) == 1
    entry = rename_entries[0]
    assert entry["action"] == "bank.update"
    assert entry["entity_type"] == "bank"
    assert entry["old_value"] == "History Bank"
    assert entry["new_value"] == "Renamed Bank"
    assert entry["changed_by_user_id"] == instructor_user
    assert entry["changed_by_first_name"] == "Instructor"
    assert entry["changed_by_last_name"] == "User"


def test_archive_bank_records_status_history(
    api_client, history_bank_fixture, instructor_user
):
    course_id, bank_id = history_bank_fixture

    response = api_client.delete(
        f"/api/v1/banks/{bank_id}",
        headers=auth_headers(instructor_user),
        params={"course_id": course_id},
    )
    assert response.status_code == 204

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    archive_entries = [e for e in entries if e["action"] == "bank.archive"]
    assert len(archive_entries) == 1
    entry = archive_entries[0]
    assert entry["field_name"] == "status"
    assert entry["old_value"] == "active"
    assert entry["new_value"] == "archived"


def test_question_create_update_archive_record_history(
    api_client, history_bank_fixture, instructor_user
):
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    create_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "What is 2 + 2?",
            "difficulty": "easy",
            "answer_options": [{"option_text": "3"}, {"option_text": "4"}],
            "correct_option_indices": [1],
        },
    )
    assert create_response.status_code == 201
    question_id = create_response.json()["question_id"]

    update_response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=headers,
        json={"question_text": "What is 3 + 3?"},
    )
    assert update_response.status_code == 200

    archive_response = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=headers,
    )
    assert archive_response.status_code == 204

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    question_entries = [e for e in entries if e["entity_id"] == question_id]
    actions = {e["action"] for e in question_entries}
    assert actions == {"question.create", "question.update", "question.archive"}

    update_entry = next(e for e in question_entries if e["action"] == "question.update")
    assert update_entry["field_name"] == "question_text"
    assert update_entry["old_value"] == "What is 2 + 2?"
    assert update_entry["new_value"] == "What is 3 + 3?"

    archive_entry = next(e for e in question_entries if e["action"] == "question.archive")
    assert archive_entry["field_name"] == "status"
    assert archive_entry["new_value"] == "archived"


def test_answer_options_only_edit_records_history(
    api_client, history_bank_fixture, instructor_user
):
    """Regression: a PATCH that only replaces answer_options (no question_text/
    difficulty/... change) used to write nothing at all, because history was
    only recorded inside the `if updates:` branch -- see update_question."""
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    create_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "What is 2 + 2?",
            "difficulty": "easy",
            "answer_options": [{"option_text": "3"}, {"option_text": "4"}],
            "correct_option_indices": [1],
        },
    )
    assert create_response.status_code == 201
    question_id = create_response.json()["question_id"]

    update_response = api_client.patch(
        f"/api/v1/banks/{bank_id}/questions/{question_id}",
        headers=headers,
        json={
            "answer_options": [{"option_text": "3"}, {"option_text": "5"}],
            "correct_option_indices": [0],
        },
    )
    assert update_response.status_code == 200

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    option_entries = [
        e for e in entries if e["entity_id"] == question_id and e["field_name"] == "answer_options"
    ]
    assert len(option_entries) == 1
    entry = option_entries[0]
    assert entry["action"] == "question.update"
    assert entry["old_value"] == "3; ✓4"
    assert entry["new_value"] == "✓3; 5"


def test_history_hides_share_entries_from_non_share_managers(
    api_client, db_connection, history_bank_fixture, instructor_user, other_instructor
):
    """Regression: GET /banks/{bank_id}/history only gated on can_view_bank,
    so a plain view-only share recipient (who cannot see GET /shares) could
    read who else the bank was shared with, and their permission changes,
    through the merged history feed instead."""
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    rename_response = api_client.patch(
        f"/api/v1/banks/{bank_id}",
        headers=headers,
        params={"course_id": course_id},
        json={"bank_name": "Renamed For Leak Test"},
    )
    assert rename_response.status_code == 200

    with db_connection.cursor() as cursor:
        cursor.execute('SELECT email FROM "user" WHERE user_id = %s', (other_instructor,))
        invitee_email = cursor.fetchone()[0]

    share_response = api_client.post(
        f"/api/v1/banks/{bank_id}/shares",
        headers=headers,
        json={"email": invitee_email, "permission": "view"},
    )
    assert share_response.status_code == 201

    # The creator sees everything, including who the bank is shared with.
    creator_entries = _get_history(api_client, bank_id, course_id, instructor_user)
    assert any(e["entity_type"] == "share" for e in creator_entries)
    assert any(e["field_name"] == "bank_name" for e in creator_entries)

    # The view-only recipient can see the bank was renamed (they can view
    # the bank) but must not see the share entry -- they can't call
    # GET /shares themselves, so this feed can't hand it to them either.
    viewer_entries = _get_history(api_client, bank_id, course_id, other_instructor)
    assert any(e["field_name"] == "bank_name" for e in viewer_entries)
    assert not any(e["entity_type"] == "share" for e in viewer_entries)


def test_history_orders_same_transaction_diffs_numerically_not_lexically(
    api_client, db_connection, history_bank_fixture, instructor_user
):
    """Regression: the ORDER BY tiebreak used to compare the *display*
    history_id ("bank-99" vs "bank-100") as text, which sorts wrong across a
    digit-count boundary. A single PATCH that changes two fields writes two
    rows in the same transaction with an identical changed_at (Postgres fixes
    CURRENT_TIMESTAMP per-transaction), so the tiebreak is the only thing
    that determines their order -- pad the sequence so this PATCH's two rows
    straddle a boundary (e.g. ...99 / ...100) and confirm they still come
    back in true insertion order."""
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT nextval('question_bank_history_history_id_seq')")
        next_id = cursor.fetchone()[0]
        boundary = 10 ** len(str(next_id))
        # Land the last padding row on boundary-2, so this test's two real
        # rows (inserted right after) fall on boundary-1 and boundary.
        padding_needed = max(0, (boundary - 2) - next_id)
        if padding_needed > _MAX_BOUNDARY_PADDING_ROWS:
            pytest.skip(
                f"question_bank_history_history_id_seq is at {next_id}; the "
                f"next digit boundary needs {padding_needed} padding rows, "
                f"over the {_MAX_BOUNDARY_PADDING_ROWS} cap. Sequences never "
                "roll back, so a long-lived shared database can land here "
                "after enough test runs -- reset the database to re-cover "
                "this boundary case."
            )
        if padding_needed:
            cursor.execute(
                """
                INSERT INTO question_bank_history (bank_id, entity_type, action, changed_by_user_id)
                SELECT %s, 'bank', 'bank.update', %s FROM generate_series(1, %s)
                """,
                (bank_id, instructor_user, padding_needed),
            )
    db_connection.commit()

    response = api_client.patch(
        f"/api/v1/banks/{bank_id}",
        headers=headers,
        params={"course_id": course_id},
        json={"bank_name": "Boundary Bank", "description": "Boundary description"},
    )
    assert response.status_code == 200

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    relevant = [e for e in entries if e["field_name"] in ("bank_name", "description")]
    assert len(relevant) >= 2
    # Both rows came from the same transaction.
    assert relevant[0]["changed_at"] == relevant[1]["changed_at"]

    bank_name_index = next(i for i, e in enumerate(relevant) if e["field_name"] == "bank_name")
    description_index = next(i for i, e in enumerate(relevant) if e["field_name"] == "description")
    # record_field_diffs iterates fields=["bank_name", "description", "status"]
    # in order, so bank_name is written first (lower id) and description
    # second (higher id) -- DESC order must put description first.
    assert description_index < bank_name_index


def test_share_add_update_remove_record_history(
    api_client, history_bank_fixture, instructor_user, other_instructor, db_connection
):
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    with db_connection.cursor() as cursor:
        cursor.execute('SELECT email FROM "user" WHERE user_id = %s', (other_instructor,))
        invitee_email = cursor.fetchone()[0]

    add_response = api_client.post(
        f"/api/v1/banks/{bank_id}/shares",
        headers=headers,
        json={"email": invitee_email, "permission": "view"},
    )
    assert add_response.status_code == 201

    update_response = api_client.patch(
        f"/api/v1/banks/{bank_id}/shares/{other_instructor}",
        headers=headers,
        json={"permission": "edit"},
    )
    assert update_response.status_code == 200

    remove_response = api_client.delete(
        f"/api/v1/banks/{bank_id}/shares/{other_instructor}",
        headers=headers,
    )
    assert remove_response.status_code == 204

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    share_entries = [e for e in entries if e["entity_type"] == "share"]
    actions = {e["action"] for e in share_entries}
    assert actions == {"share.add", "share.update", "share.remove"}

    add_entry = next(e for e in share_entries if e["action"] == "share.add")
    assert add_entry["new_value"] == "view"
    assert add_entry["entity_id"] == other_instructor

    update_entry = next(e for e in share_entries if e["action"] == "share.update")
    assert update_entry["field_name"] == "permission"
    assert update_entry["old_value"] == "view"
    assert update_entry["new_value"] == "edit"

    remove_entry = next(e for e in share_entries if e["action"] == "share.remove")
    assert remove_entry["field_name"] == "permission"
    assert remove_entry["old_value"] == "edit"


def test_history_ordered_most_recent_first(
    api_client, history_bank_fixture, instructor_user
):
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    api_client.patch(
        f"/api/v1/banks/{bank_id}",
        headers=headers,
        params={"course_id": course_id},
        json={"description": "First edit"},
    )
    api_client.patch(
        f"/api/v1/banks/{bank_id}",
        headers=headers,
        params={"course_id": course_id},
        json={"description": "Second edit"},
    )

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    description_entries = [e for e in entries if e["field_name"] == "description"]
    assert len(description_entries) == 2
    # Most recent change first.
    assert description_entries[0]["new_value"] == "Second edit"
    assert description_entries[1]["new_value"] == "First edit"


def test_tag_and_label_changes_are_merged_into_history(
    api_client, history_bank_fixture, instructor_user
):
    """question_tag_history and question_label_history predate this feature
    and are written to independently -- GET /banks/{bank_id}/history merges
    them in at read time rather than duplicating writes into
    question_bank_history (see get_bank_history)."""
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    create_response = api_client.post(
        f"/api/v1/banks/{bank_id}/questions",
        headers=headers,
        json={
            "question_text": "What is 2 + 2?",
            "difficulty": "easy",
            "answer_options": [{"option_text": "3"}, {"option_text": "4"}],
            "correct_option_indices": [1],
        },
    )
    assert create_response.status_code == 201
    question_id = create_response.json()["question_id"]

    tag_add = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags",
        headers=headers,
        json={"tag": "arithmetic"},
    )
    assert tag_add.status_code == 201

    tag_remove = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/tags/arithmetic",
        headers=headers,
    )
    assert tag_remove.status_code == 200

    label_response = api_client.post(
        f"/api/v1/courses/{course_id}/labels",
        headers=headers,
        json={"name": "Needs Review"},
    )
    assert label_response.status_code == 201
    label_id = label_response.json()["label_id"]

    label_assign = api_client.post(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels",
        headers=headers,
        json={"label_id": label_id},
    )
    assert label_assign.status_code == 201

    label_remove = api_client.delete(
        f"/api/v1/banks/{bank_id}/questions/{question_id}/labels/{label_id}",
        headers=headers,
    )
    assert label_remove.status_code == 200

    entries = _get_history(api_client, bank_id, course_id, instructor_user)
    tag_entries = [e for e in entries if e["entity_type"] == "tag"]
    label_entries = [e for e in entries if e["entity_type"] == "label"]

    assert {e["action"] for e in tag_entries} == {"question.tag.add", "question.tag.remove"}
    tag_add_entry = next(e for e in tag_entries if e["action"] == "question.tag.add")
    assert tag_add_entry["new_value"] == "arithmetic"
    assert tag_add_entry["entity_label_snapshot"] == "What is 2 + 2?"
    assert tag_add_entry["entity_id"] == question_id
    tag_remove_entry = next(e for e in tag_entries if e["action"] == "question.tag.remove")
    assert tag_remove_entry["old_value"] == "arithmetic"

    assert {e["action"] for e in label_entries} == {"question.label.add", "question.label.remove"}
    label_add_entry = next(e for e in label_entries if e["action"] == "question.label.add")
    assert label_add_entry["new_value"] == "Needs Review"
    label_remove_entry = next(e for e in label_entries if e["action"] == "question.label.remove")
    assert label_remove_entry["old_value"] == "Needs Review"

    # history_id is synthesized across three source tables -- must still be
    # unique so the frontend can key a list on it.
    assert len({e["history_id"] for e in entries}) == len(entries)

    # Labels are course-scoped (FK to course), so this must be cleaned up
    # before history_bank_fixture's teardown deletes the course, or that
    # teardown fails with a ForeignKeyViolation.
    api_client.delete(f"/api/v1/labels/{label_id}", headers=headers)


def test_history_pagination_limit_and_offset(
    api_client, history_bank_fixture, instructor_user
):
    course_id, bank_id = history_bank_fixture
    headers = auth_headers(instructor_user)

    # history_bank_fixture inserts the bank directly via SQL (not through the
    # create endpoint), so it carries no history row of its own -- these 4
    # edits are the only rows.
    for i in range(4):
        api_client.patch(
            f"/api/v1/banks/{bank_id}",
            headers=headers,
            params={"course_id": course_id},
            json={"description": f"Edit {i}"},
        )

    first_page = _get_history(api_client, bank_id, course_id, instructor_user, limit=2)
    assert len(first_page) == 2
    assert first_page[0]["new_value"] == "Edit 3"
    assert first_page[1]["new_value"] == "Edit 2"

    second_page = _get_history(
        api_client, bank_id, course_id, instructor_user, limit=2, offset=2
    )
    assert len(second_page) == 2
    assert second_page[0]["new_value"] == "Edit 1"
    assert second_page[1]["new_value"] == "Edit 0"

    # A page shorter than `limit` (here, empty) is the client's signal there's
    # no more to load.
    third_page = _get_history(
        api_client, bank_id, course_id, instructor_user, limit=2, offset=4
    )
    assert len(third_page) == 0


def test_history_write_failure_rolls_back_bank_rename(
    api_client, db_connection, history_bank_fixture, instructor_user, monkeypatch
):
    """The history write and the primary mutation must be atomic: if the
    history INSERT fails, the bank rename must not be committed either."""
    course_id, bank_id = history_bank_fixture

    async def _boom(*args, **kwargs):
        raise RuntimeError("simulated history write failure")

    monkeypatch.setattr(question_banks_router, "record_field_diffs", _boom)

    with pytest.raises(RuntimeError, match="simulated history write failure"):
        api_client.patch(
            f"/api/v1/banks/{bank_id}",
            headers=auth_headers(instructor_user),
            params={"course_id": course_id},
            json={"bank_name": "Should Not Persist"},
        )

    monkeypatch.undo()

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT bank_name FROM question_bank WHERE bank_id = %s", (bank_id,))
        bank_name = cursor.fetchone()[0]
    assert bank_name == "History Bank", (
        "A failed history write must roll back the paired bank rename"
    )

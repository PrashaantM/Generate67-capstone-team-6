"""
Integration tests for POST /api/v1/banks/{bank_id}/duplicate (FR3.8 / FR3.9).
"""

import uuid

import pytest

from tests.integration.conftest import auth_headers


@pytest.fixture
def duplication_fixture(db_connection, instructor_user, other_instructor):
    """
    Builds two courses owned by `instructor_user` (source + target), one
    course owned by `other_instructor`, and a source bank with an active
    question (with a tag) and an archived question owned by
    `instructor_user`'s source course.

    Yields a dict of ids for use across tests.
    """
    suffix = uuid.uuid4().hex[:8]
    question_ids = []

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Source Course", f"SRC{suffix[:5].upper()}"),
        )
        source_course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (instructor_user, "Target Course", f"TGT{suffix[:5].upper()}"),
        )
        target_course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (other_instructor, "Other's Course", f"OTH{suffix[:5].upper()}"),
        )
        other_course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name, description) "
            "VALUES (%s, %s, %s, %s) RETURNING bank_id",
            (source_course_id, instructor_user, "Source Bank", "Original description"),
        )
        source_bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, topic, learning_outcome, status) "
            "VALUES (%s, 'easy', 'Topic A', 'Outcome A', 'active') RETURNING question_id",
            ("What is 2+2?",),
        )
        active_qid = cursor.fetchone()[0]
        question_ids.append(active_qid)
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, '3', 'A', FALSE), (%s, '4', 'B', TRUE)",
            (active_qid, active_qid),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id, source_label, notes) "
            "VALUES (%s, %s, %s, %s)",
            (source_bank_id, active_qid, "A1", "some notes"),
        )
        cursor.execute(
            "INSERT INTO question_tag (question_id, tag) VALUES (%s, %s)",
            (active_qid, "algebra"),
        )

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'hard', 'archived') RETURNING question_id",
            ("Archived question",),
        )
        archived_qid = cursor.fetchone()[0]
        question_ids.append(archived_qid)
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (source_bank_id, archived_qid),
        )

    db_connection.commit()

    ids = {
        "instructor_user": instructor_user,
        "source_course_id": source_course_id,
        "target_course_id": target_course_id,
        "other_course_id": other_course_id,
        "source_bank_id": source_bank_id,
    }

    yield ids

    try:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM question_bank WHERE course_id = ANY(%s)",
                ([source_course_id, target_course_id, other_course_id],),
            )
            cursor.execute(
                "DELETE FROM answer_option WHERE question_id = ANY(%s)", (question_ids,)
            )
            cursor.execute("DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,))
            cursor.execute(
                "DELETE FROM course WHERE course_id = ANY(%s)",
                ([source_course_id, target_course_id, other_course_id],),
            )
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def test_duplicate_creates_independent_bank_with_default_name(
    api_client, db_connection, duplication_fixture
):
    ids = duplication_fixture

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["bank_name"] == "Copy of Source Bank"
    assert body["course_id"] == ids["target_course_id"]
    assert body["description"] == "Original description"
    assert body["status"] == "active"
    new_bank_id = body["bank_id"]
    assert new_bank_id != ids["source_bank_id"]

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT COUNT(*) FROM question_bank_question WHERE bank_id = %s",
            (new_bank_id,),
        )
        assert cursor.fetchone()[0] == 2

        cursor.execute(
            """
            SELECT q.question_text, q.difficulty, q.topic, q.learning_outcome, q.status
            FROM question q
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s AND q.status = 'active'
            """,
            (new_bank_id,),
        )
        active_row = cursor.fetchone()
        assert active_row == ("What is 2+2?", "easy", "Topic A", "Outcome A", "active")

        cursor.execute(
            """
            SELECT ao.option_text, ao.default_label, ao.is_correct
            FROM answer_option ao
            JOIN question q ON q.question_id = ao.question_id
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s AND q.status = 'active'
            ORDER BY ao.answer_option_id
            """,
            (new_bank_id,),
        )
        options = cursor.fetchall()
        assert options == [("3", "A", False), ("4", "B", True)]

        cursor.execute(
            """
            SELECT qt.tag
            FROM question_tag qt
            JOIN question q ON q.question_id = qt.question_id
            JOIN question_bank_question qbq ON qbq.question_id = q.question_id
            WHERE qbq.bank_id = %s
            """,
            (new_bank_id,),
        )
        assert [row[0] for row in cursor.fetchall()] == ["algebra"]

        cursor.execute(
            "SELECT status FROM question q "
            "JOIN question_bank_question qbq ON qbq.question_id = q.question_id "
            "WHERE qbq.bank_id = %s AND q.status = 'archived'",
            (new_bank_id,),
        )
        assert cursor.fetchone() is not None

        cursor.execute(
            "SELECT source_label, notes FROM question_bank_question "
            "WHERE bank_id = %s AND question_id != ANY("
            "  SELECT question_id FROM question WHERE status = 'archived'"
            ")",
            (new_bank_id,),
        )
        assert cursor.fetchone() == ("A1", "some notes")


def test_duplicate_keeps_identical_content_questions_correctly_separated(
    api_client, db_connection, duplication_fixture
):
    """
    Regression test for a blocking review finding: duplicate_question_bank
    used to batch-insert every duplicated `question` row in one
    INSERT ... SELECT ... FROM UNNEST statement and pair the RETURNING rows
    back to their source question by array position -- unsafe because
    Postgres does not guarantee that order, and because question_text/
    difficulty/topic/etc. are not unique, so there's no natural key to fall
    back on either. Two source questions with identical content (but
    different answer options and tags) is exactly the scenario where a
    position mix-up would silently swap which options/tags land on which
    duplicated question. The fix inserts `question` rows one at a time
    instead.
    """
    ids = duplication_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question (question_text, difficulty, topic, learning_outcome, status) "
            "VALUES (%s, 'medium', 'Topic Z', 'Outcome Z', 'active') RETURNING question_id",
            ("Identical question text",),
        )
        first_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO question (question_text, difficulty, topic, learning_outcome, status) "
            "VALUES (%s, 'medium', 'Topic Z', 'Outcome Z', 'active') RETURNING question_id",
            ("Identical question text",),
        )
        second_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'first-option', 'A', TRUE)",
            (first_id,),
        )
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, 'second-option', 'A', TRUE)",
            (second_id,),
        )
        cursor.execute(
            "INSERT INTO question_tag (question_id, tag) VALUES (%s, %s)",
            (first_id, "first-tag"),
        )
        cursor.execute(
            "INSERT INTO question_tag (question_id, tag) VALUES (%s, %s)",
            (second_id, "second-tag"),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id, source_label) "
            "VALUES (%s, %s, %s)",
            (ids["source_bank_id"], first_id, "FIRST"),
        )
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id, source_label) "
            "VALUES (%s, %s, %s)",
            (ids["source_bank_id"], second_id, "SECOND"),
        )
    db_connection.commit()

    try:
        response = api_client.post(
            f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
            headers=auth_headers(ids["instructor_user"]),
            json={"target_course_id": ids["target_course_id"]},
        )
        assert response.status_code == 201, response.text
        new_bank_id = response.json()["bank_id"]

        with db_connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT qbq.source_label, ao.option_text, qt.tag
                FROM question_bank_question qbq
                JOIN question q ON q.question_id = qbq.question_id
                JOIN answer_option ao ON ao.question_id = q.question_id
                JOIN question_tag qt ON qt.question_id = q.question_id
                WHERE qbq.bank_id = %s
                  AND qbq.source_label IN ('FIRST', 'SECOND')
                """,
                (new_bank_id,),
            )
            rows = {row[0]: (row[1], row[2]) for row in cursor.fetchall()}

        # Each duplicated question must keep its own option/tag, not the
        # other identical-content question's.
        assert rows["FIRST"] == ("first-option", "first-tag")
        assert rows["SECOND"] == ("second-option", "second-tag")
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM answer_option WHERE question_id IN (%s, %s)",
                (first_id, second_id),
            )
            cursor.execute(
                "DELETE FROM question WHERE question_id IN (%s, %s)",
                (first_id, second_id),
            )
        db_connection.commit()


def test_duplicate_does_not_mutate_the_source_bank(api_client, db_connection, duplication_fixture):
    ids = duplication_fixture

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )
    assert response.status_code == 201, response.text

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT COUNT(*) FROM question_bank_question WHERE bank_id = %s",
            (ids["source_bank_id"],),
        )
        assert cursor.fetchone()[0] == 2


def test_duplicate_honors_explicit_new_name(api_client, duplication_fixture):
    ids = duplication_fixture

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"], "new_name": "My Custom Copy"},
    )

    assert response.status_code == 201, response.text
    assert response.json()["bank_name"] == "My Custom Copy"


def test_duplicate_rejects_name_collision_in_target_course(
    api_client, db_connection, duplication_fixture
):
    ids = duplication_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s)",
            (ids["target_course_id"], ids["instructor_user"], "Taken Name"),
        )
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"], "new_name": "Taken Name"},
    )

    assert response.status_code == 409


def test_duplicate_auto_name_appends_suffix_on_collision(
    api_client, db_connection, duplication_fixture
):
    ids = duplication_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s)",
            (ids["target_course_id"], ids["instructor_user"], "Copy of Source Bank"),
        )
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 201, response.text
    assert response.json()["bank_name"] == "Copy of Source Bank (2)"


def test_duplicate_rejects_bank_from_a_course_the_caller_does_not_own(
    api_client, duplication_fixture
):
    """A collaborator with course access, but not ownership, cannot copy the bank."""
    ids = duplication_fixture

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["other_course_id"]},
    )

    assert response.status_code == 404


def test_duplicate_rejects_source_bank_owned_by_another_instructor(
    api_client, db_connection, duplication_fixture, other_instructor
):
    ids = duplication_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (ids["other_course_id"], other_instructor, "Other's Bank"),
        )
        other_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{other_bank_id}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 404


def test_duplicate_allows_a_collaborator_to_copy_their_own_bank(
    api_client, db_connection, duplication_fixture, other_instructor
):
    """Course access (not course ownership) is enough once the caller owns the bank."""
    ids = duplication_fixture
    question_ids = []

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO course_member (course_id, user_id) VALUES (%s, %s)",
            (ids["source_course_id"], other_instructor),
        )
        cursor.execute(
            "INSERT INTO course (created_by_user_id, course_name, course_code) "
            "VALUES (%s, %s, %s) RETURNING course_id",
            (other_instructor, "Collaborator's Own Course", f"COL{uuid.uuid4().hex[:5].upper()}"),
        )
        collaborator_course_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (ids["source_course_id"], other_instructor, "Collaborator's Own Bank"),
        )
        collaborator_bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("Collaborator's question",),
        )
        question_id = cursor.fetchone()[0]
        question_ids.append(question_id)
        cursor.execute(
            "INSERT INTO question_bank_question (bank_id, question_id) VALUES (%s, %s)",
            (collaborator_bank_id, question_id),
        )
    db_connection.commit()

    try:
        response = api_client.post(
            f"/api/v1/banks/{collaborator_bank_id}/duplicate",
            headers=auth_headers(other_instructor),
            json={"target_course_id": collaborator_course_id},
        )

        assert response.status_code == 201, response.text
        assert response.json()["course_id"] == collaborator_course_id
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM question_bank WHERE course_id = ANY(%s)",
                ([collaborator_course_id],),
            )
            cursor.execute(
                "DELETE FROM question_bank WHERE bank_id = %s", (collaborator_bank_id,)
            )
            cursor.execute(
                "DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,)
            )
            cursor.execute("DELETE FROM course WHERE course_id = %s", (collaborator_course_id,))
        db_connection.commit()


def test_duplicate_rejects_same_source_and_target_course(api_client, duplication_fixture):
    ids = duplication_fixture

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["source_course_id"]},
    )

    assert response.status_code == 409


def test_duplicate_rejects_empty_bank(api_client, db_connection, duplication_fixture):
    ids = duplication_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (ids["source_course_id"], ids["instructor_user"], "Empty Bank"),
        )
        empty_bank_id = cursor.fetchone()[0]
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{empty_bank_id}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 409


def test_duplicate_rejects_archived_target_course(api_client, db_connection, duplication_fixture):
    ids = duplication_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE course SET status = 'archived' WHERE course_id = %s",
            (ids["target_course_id"],),
        )
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 409

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE course SET status = 'active' WHERE course_id = %s",
            (ids["target_course_id"],),
        )
    db_connection.commit()


def test_duplicate_auto_name_fits_varchar_200_for_a_max_length_source_name(
    api_client, db_connection, duplication_fixture
):
    """A 200-char source name is legal (schema caps bank_name at 200), so the
    auto-generated "Copy of X" name must fit too instead of overflowing the
    column and crashing with an unhandled DB error."""
    ids = duplication_fixture
    max_length_name = "A" * 200

    with db_connection.cursor() as cursor:
        cursor.execute(
            "UPDATE question_bank SET bank_name = %s WHERE bank_id = %s",
            (max_length_name, ids["source_bank_id"]),
        )
    db_connection.commit()

    response = api_client.post(
        f"/api/v1/banks/{ids['source_bank_id']}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 201, response.text
    assert len(response.json()["bank_name"]) <= 200
    assert response.json()["bank_name"].startswith("Copy of AAAA")


def test_duplicate_rejects_missing_bank(api_client, duplication_fixture):
    ids = duplication_fixture

    response = api_client.post(
        "/api/v1/banks/999999999/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 404


# --- UR2.27: duplicate gated by question_bank_share permission -------------


@pytest.fixture
def other_owned_bank(db_connection, duplication_fixture, other_instructor):
    """A non-empty bank owned by other_instructor, in their own course, not shared by default."""
    ids = duplication_fixture

    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank (course_id, created_by_user_id, bank_name) "
            "VALUES (%s, %s, %s) RETURNING bank_id",
            (ids["other_course_id"], other_instructor, "Other's Shareable Bank"),
        )
        bank_id = cursor.fetchone()[0]

        cursor.execute(
            "INSERT INTO question (question_text, difficulty, status) "
            "VALUES (%s, 'easy', 'active') RETURNING question_id",
            ("What is 3+3?",),
        )
        question_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO answer_option (question_id, option_text, default_label, is_correct) "
            "VALUES (%s, '5', 'A', FALSE), (%s, '6', 'B', TRUE)",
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
            cursor.execute("DELETE FROM question_bank_share WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM question_bank WHERE bank_id = %s", (bank_id,))
            cursor.execute("DELETE FROM answer_option WHERE question_id = %s", (question_id,))
            cursor.execute("DELETE FROM question WHERE question_id = %s", (question_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise


def _share_bank(db_connection, bank_id, user_id, permission):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO question_bank_share (bank_id, user_id, permission) VALUES (%s, %s, %s)",
            (bank_id, user_id, permission),
        )
    db_connection.commit()


@pytest.mark.parametrize("permission", ["edit"])
def test_duplicate_allowed_via_bank_share_at_edit(
    api_client, db_connection, duplication_fixture, other_owned_bank, permission
):
    """Edit share permission lets the recipient duplicate the bank (FR3.8)."""
    ids = duplication_fixture
    _share_bank(db_connection, other_owned_bank, ids["instructor_user"], permission)

    response = api_client.post(
        f"/api/v1/banks/{other_owned_bank}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 201, response.text


def test_duplicate_rejects_view_only_share(
    api_client, db_connection, duplication_fixture, other_owned_bank
):
    """A view-only share cannot be used to reuse/copy the bank."""
    ids = duplication_fixture
    _share_bank(db_connection, other_owned_bank, ids["instructor_user"], "view")

    response = api_client.post(
        f"/api/v1/banks/{other_owned_bank}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 404


def test_duplicate_rejects_bank_with_no_share_and_no_course_access(
    api_client, duplication_fixture, other_owned_bank
):
    ids = duplication_fixture

    response = api_client.post(
        f"/api/v1/banks/{other_owned_bank}/duplicate",
        headers=auth_headers(ids["instructor_user"]),
        json={"target_course_id": ids["target_course_id"]},
    )

    assert response.status_code == 404


# --- UR2.27: GET /banks/detail/{bank_id} exposes the caller's rights -------


def test_detail_reports_full_rights_for_the_owner(api_client, duplication_fixture):
    ids = duplication_fixture

    response = api_client.get(
        f"/api/v1/banks/detail/{ids['source_bank_id']}",
        headers=auth_headers(ids["instructor_user"]),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["can_edit"] is True
    assert body["can_copy"] is True
    assert body["can_manage_shares"] is True


@pytest.mark.parametrize(
    "permission,expected_edit,expected_copy,expected_manage",
    [
        ("view", False, False, False),
        ("edit", True, True, False),
    ],
)
def test_detail_reports_rights_matching_the_share_permission(
    api_client,
    db_connection,
    duplication_fixture,
    other_owned_bank,
    permission,
    expected_edit,
    expected_copy,
    expected_manage,
):
    ids = duplication_fixture
    _share_bank(db_connection, other_owned_bank, ids["instructor_user"], permission)

    response = api_client.get(
        f"/api/v1/banks/detail/{other_owned_bank}",
        headers=auth_headers(ids["instructor_user"]),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["can_edit"] is expected_edit
    assert body["can_copy"] is expected_copy
    assert body["can_manage_shares"] is expected_manage


def test_detail_rejects_bank_with_no_share_and_no_course_access(
    api_client, duplication_fixture, other_owned_bank
):
    ids = duplication_fixture

    response = api_client.get(
        f"/api/v1/banks/detail/{other_owned_bank}",
        headers=auth_headers(ids["instructor_user"]),
    )

    assert response.status_code == 404

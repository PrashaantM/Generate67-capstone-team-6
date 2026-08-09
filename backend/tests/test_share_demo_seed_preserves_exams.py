"""Regression: share-demo seed must preserve offering-owned demo state on re-run.

junkiesy review: collapsing INST2-101 / INST101 must not delete offerings that
carry exams, roster membership, or TA permissions.
"""

from __future__ import annotations

from pathlib import Path

import pytest

INIT_DIR = Path(__file__).resolve().parents[2] / "infrastructure" / "database" / "init"
SEED_PATH = INIT_DIR / "21_question_bank_share_demo_seed.sql"


def _clear_inst_courses(cur, instructor2_id: int) -> None:
    cur.execute(
        """
        SELECT course_id FROM course
        WHERE created_by_user_id = %s
          AND course_code IN ('INST101', 'INST2-101')
        """,
        (instructor2_id,),
    )
    for (course_id,) in cur.fetchall():
        cur.execute("DELETE FROM question_label WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM question_bank WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM course_member WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM course_offering WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM course WHERE course_id = %s", (course_id,))


def _instructor2_id(cur) -> int:
    cur.execute(
        "SELECT user_id FROM \"user\" WHERE email = %s",
        ("instructor2@example.com",),
    )
    row = cur.fetchone()
    if row is None:
        pytest.skip("instructor2 seed user missing")
    return row[0]


def test_share_demo_seed_preserves_exam_on_legacy_duplicate(db_cursor):
    cur = db_cursor
    instructor2_id = _instructor2_id(cur)
    _clear_inst_courses(cur, instructor2_id)

    # Normalized course with an offering + exam, but no question banks.
    cur.execute(
        """
        INSERT INTO course (
            created_by_user_id, course_name, course_code, course_description, status
        )
        VALUES (%s, 'Instructor Two Course', 'INST101', 'has exam', 'active')
        RETURNING course_id
        """,
        (instructor2_id,),
    )
    inst101_id = cur.fetchone()[0]

    cur.execute(
        """
        INSERT INTO course_offering (
            course_id, start_date, end_date, section, term, year, status
        )
        VALUES (%s, CURRENT_DATE, CURRENT_DATE + 120, '001', 'Fall', 2026, 'active')
        RETURNING offering_id
        """,
        (inst101_id,),
    )
    offering_id = cur.fetchone()[0]

    cur.execute(
        """
        INSERT INTO exam (
            offering_id, created_by_user_id, exam_title, exam_date,
            instructions, total_marks, status
        )
        VALUES (%s, %s, 'Preserve Me Exam', CURRENT_DATE, 'regression', 1, 'draft')
        RETURNING exam_id
        """,
        (offering_id, instructor2_id),
    )
    exam_id = cur.fetchone()[0]

    # Legacy course with a bank and no exams (old selection would prefer this).
    cur.execute(
        """
        INSERT INTO course (
            created_by_user_id, course_name, course_code, course_description, status
        )
        VALUES (%s, 'Legacy Instructor Two', 'INST2-101', 'has bank only', 'active')
        RETURNING course_id
        """,
        (instructor2_id,),
    )
    legacy_id = cur.fetchone()[0]

    cur.execute(
        """
        INSERT INTO question_bank (
            course_id, created_by_user_id, bank_name, description, status
        )
        VALUES (%s, %s, 'Legacy Only Bank', 'should migrate', 'active')
        """,
        (legacy_id, instructor2_id),
    )

    cur.execute(SEED_PATH.read_text(encoding="utf-8"))

    cur.execute("SELECT exam_id, offering_id FROM exam WHERE exam_id = %s", (exam_id,))
    preserved = cur.fetchone()
    assert preserved is not None, "exam was cascade-deleted by share demo seed re-run"
    assert preserved[0] == exam_id

    cur.execute(
        """
        SELECT course_id FROM course
        WHERE created_by_user_id = %s AND course_code = 'INST101'
        """,
        (instructor2_id,),
    )
    keepers = cur.fetchall()
    assert len(keepers) == 1
    assert keepers[0][0] == inst101_id

    cur.execute(
        "SELECT COUNT(*) FROM question_bank WHERE course_id = %s",
        (inst101_id,),
    )
    assert cur.fetchone()[0] >= 1, "legacy bank should migrate onto the exam-bearing keeper"

    cur.execute(
        "SELECT course_id FROM course_offering WHERE offering_id = %s",
        (offering_id,),
    )
    assert cur.fetchone()[0] == inst101_id


def test_share_demo_seed_preserves_roster_offering_without_exam(db_cursor):
    """Offering with roster/TA state but no exam must not be deleted on re-seed."""
    cur = db_cursor
    instructor2_id = _instructor2_id(cur)
    _clear_inst_courses(cur, instructor2_id)

    cur.execute(
        "SELECT user_id FROM \"user\" WHERE email = %s",
        ("ta@example.com",),
    )
    ta_row = cur.fetchone()
    if ta_row is None:
        pytest.skip("ta seed user missing")
    ta_id = ta_row[0]

    # Keeper: normalized code, bank only (no offering yet).
    cur.execute(
        """
        INSERT INTO course (
            created_by_user_id, course_name, course_code, course_description, status
        )
        VALUES (%s, 'Instructor Two Course', 'INST101', 'keeper banks', 'active')
        RETURNING course_id
        """,
        (instructor2_id,),
    )
    keeper_id = cur.fetchone()[0]
    cur.execute(
        """
        INSERT INTO question_bank (
            course_id, created_by_user_id, bank_name, description, status
        )
        VALUES (%s, %s, 'Keeper Bank', 'banks win old selection', 'active')
        """,
        (keeper_id, instructor2_id),
    )

    # Legacy loser: offering + roster + TA assignment, no exam.
    cur.execute(
        """
        INSERT INTO course (
            created_by_user_id, course_name, course_code, course_description, status
        )
        VALUES (%s, 'Legacy Instructor Two', 'INST2-101', 'offering state', 'active')
        RETURNING course_id
        """,
        (instructor2_id,),
    )
    legacy_id = cur.fetchone()[0]

    cur.execute(
        """
        INSERT INTO course_offering (
            course_id, start_date, end_date, section, term, year, status
        )
        VALUES (%s, CURRENT_DATE, CURRENT_DATE + 120, '002', 'Fall', 2026, 'active')
        RETURNING offering_id
        """,
        (legacy_id,),
    )
    offering_id = cur.fetchone()[0]

    cur.execute(
        """
        INSERT INTO student (student_number, first_name, last_name, email)
        VALUES ('91000001', 'Roster', 'Keep', 'roster.keep@example.edu')
        ON CONFLICT (student_number) DO UPDATE
        SET first_name = EXCLUDED.first_name
        RETURNING student_id
        """
    )
    student_id = cur.fetchone()[0]
    cur.execute(
        """
        INSERT INTO offering_roster (offering_id, student_id)
        VALUES (%s, %s)
        ON CONFLICT (offering_id, student_id) DO NOTHING
        """,
        (offering_id, student_id),
    )

    cur.execute(
        """
        INSERT INTO course_member (course_id, user_id, role)
        VALUES (%s, %s, 'ta')
        ON CONFLICT (course_id, user_id) DO NOTHING
        """,
        (legacy_id, ta_id),
    )
    cur.execute(
        """
        INSERT INTO offering_ta_assignment (
            offering_id, ta_user_id, assigned_by_user_id,
            can_view_exams, can_view_roster, can_view_results, can_view_analytics
        )
        VALUES (%s, %s, %s, TRUE, TRUE, FALSE, FALSE)
        ON CONFLICT (offering_id, ta_user_id) DO NOTHING
        """,
        (offering_id, ta_id, instructor2_id),
    )

    cur.execute(SEED_PATH.read_text(encoding="utf-8"))

    cur.execute(
        """
        SELECT course_id FROM course_offering WHERE offering_id = %s
        """,
        (offering_id,),
    )
    offering_owner = cur.fetchone()
    assert offering_owner is not None, "offering was deleted instead of preserved/migrated"
    final_course_id = offering_owner[0]

    cur.execute(
        """
        SELECT course_id, course_code FROM course
        WHERE created_by_user_id = %s AND course_code = 'INST101'
        """,
        (instructor2_id,),
    )
    keepers = cur.fetchall()
    assert len(keepers) == 1
    assert keepers[0][0] == final_course_id

    cur.execute(
        "SELECT COUNT(*) FROM offering_roster WHERE offering_id = %s",
        (offering_id,),
    )
    assert cur.fetchone()[0] == 1, "roster rows must survive offering migration"

    cur.execute(
        """
        SELECT COUNT(*) FROM offering_ta_assignment
        WHERE offering_id = %s AND ta_user_id = %s
        """,
        (offering_id, ta_id),
    )
    assert cur.fetchone()[0] == 1, "TA offering permissions must survive migration"

    cur.execute(
        "SELECT COUNT(*) FROM question_bank WHERE course_id = %s",
        (final_course_id,),
    )
    assert cur.fetchone()[0] >= 1, "banks should live on the surviving INST101 course"

    # Exactly one of the original shells should remain (the selected keeper).
    cur.execute(
        """
        SELECT COUNT(*) FROM course
        WHERE course_id IN (%s, %s)
        """,
        (keeper_id, legacy_id),
    )
    assert cur.fetchone()[0] == 1

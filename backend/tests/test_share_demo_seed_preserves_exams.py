"""Regression: share-demo seed must not wipe exam/result state on re-run.

junkiesy review: preferring question-bank count when collapsing INST2-101 /
INST101 could delete the normalized course's offerings (and cascade exams).
"""

from __future__ import annotations

from pathlib import Path

import pytest

INIT_DIR = Path(__file__).resolve().parents[2] / "infrastructure" / "database" / "init"
SEED_PATH = INIT_DIR / "21_question_bank_share_demo_seed.sql"


def test_share_demo_seed_preserves_exam_on_legacy_duplicate(db_cursor):
    cur = db_cursor

    cur.execute(
        "SELECT user_id FROM \"user\" WHERE email = %s",
        ("instructor2@example.com",),
    )
    row = cur.fetchone()
    if row is None:
        pytest.skip("instructor2 seed user missing")
    instructor2_id = row[0]

    # Remove existing INST demo courses for a clean conflict setup.
    cur.execute(
        """
        SELECT course_id FROM course
        WHERE created_by_user_id = %s
          AND course_code IN ('INST101', 'INST2-101')
        """,
        (instructor2_id,),
    )
    existing_ids = [r[0] for r in cur.fetchall()]
    for course_id in existing_ids:
        cur.execute("DELETE FROM question_label WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM question_bank WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM course_member WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM course_offering WHERE course_id = %s", (course_id,))
        cur.execute("DELETE FROM course WHERE course_id = %s", (course_id,))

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
    cur.connection.commit()

    # Re-run the share demo seed against this conflicting state.
    cur.execute(SEED_PATH.read_text(encoding="utf-8"))
    cur.connection.commit()

    cur.execute("SELECT exam_id, offering_id FROM exam WHERE exam_id = %s", (exam_id,))
    preserved = cur.fetchone()
    assert preserved is not None, "exam was cascade-deleted by share demo seed re-run"
    assert preserved[0] == exam_id

    cur.execute(
        """
        SELECT course_id, course_code FROM course
        WHERE created_by_user_id = %s
          AND course_code = 'INST101'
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

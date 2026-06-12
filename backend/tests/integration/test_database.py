def insert_variant(cursor, exam_id, label):
    cursor.execute(
        """
        INSERT INTO exam_variant (exam_id, variant_label)
        VALUES (%s, %s)
        RETURNING variant_id;
        """,
        (exam_id, label),
    )
    return cursor.fetchone()[0]


def test_database_integration_persists_row(db_cursor):
    db_cursor.execute(
        """
        INSERT INTO "user"
        (first_name, last_name, email, password_hash, role)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING user_id;
        """,
        ("Test", "User", "test@example.com", "hashed_password_placeholder", "instructor"),
    )
    user_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO course (created_by_user_id, course_name, course_code)
        VALUES (%s, %s, %s)
        RETURNING course_id;
        """,
        (user_id, "Test Course", "COSC499"),
    )
    course_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO course_offering (course_id, section, term, year)
        VALUES (%s, %s, %s, %s)
        RETURNING offering_id;
        """,
        (course_id, "001", "Winter", 2026),
    )
    offering_id = db_cursor.fetchone()[0]

    db_cursor.execute(
        """
        INSERT INTO exam (offering_id, created_by_user_id, exam_title, status)
        VALUES (%s, %s, %s, %s)
        RETURNING exam_id;
        """,
        (offering_id, user_id, "Test Exam Title", "draft"),
    )
    exam_id = db_cursor.fetchone()[0]

    variant_id = insert_variant(db_cursor, exam_id, "VarAlpha")

    db_cursor.execute(
        "SELECT variant_label FROM exam_variant WHERE variant_id = %s;",
        (variant_id,),
    )
    record = db_cursor.fetchone()

    assert record is not None
    assert record[0] == "VarAlpha"

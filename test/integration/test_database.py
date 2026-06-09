import pytest
import uuid
import json

def insert_variant(cursor, exam_id, label):
    question_order_data = {"order": 1}
    answer_key_data = {"q1": "A"}

    cursor.execute(
        """
        INSERT INTO exam_variants
        (exam_id, variant_label, question_order, answer_key)
        VALUES (%s::uuid, %s, %s::jsonb, %s::jsonb)
        RETURNING id;
        """,
        (
            str(exam_id),
            label,
            json.dumps(question_order_data),
            json.dumps(answer_key_data)
        )
    )
    return cursor.fetchone()[0]

def test_database_integration_persists_row(db_cursor):
    # 1. Create a dummy User
    user_id = str(uuid.uuid4())
    db_cursor.execute(
        """
        INSERT INTO users
        (id, email, first_name, last_name, password_hash, role)
        VALUES (%s::uuid, %s, %s, %s, %s, %s);
        """,
        (user_id, "test@example.com", "Test", "User", "hashed_password_placeholder", "instructor")
    )

    # 2. Create a dummy Exam
    exam_id = str(uuid.uuid4())
    db_cursor.execute(
        "INSERT INTO exams (id, title, owner_id, status) VALUES (%s::uuid, %s, %s::uuid, %s);",
        (exam_id, "Test Exam Title", user_id, "draft")
    )

    # 3. Now insert the variant
    new_id = insert_variant(db_cursor, exam_id, "VarAlpha")

    db_cursor.execute("SELECT variant_label FROM exam_variants WHERE id = %s;", (new_id,))
    record = db_cursor.fetchone()

    assert record is not None
    assert record[0] == "VarAlpha"

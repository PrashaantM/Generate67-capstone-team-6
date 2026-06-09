# Simulating an insertion query inside app/ to test connection persistence
def insert_variant(cursor, exam_id, version):
    cursor.execute(
        "INSERT INTO exam_variants (exam_id, version) VALUES (%s, %s) RETURNING id;",
        (exam_id, version)
    )
    return cursor.fetchone()[0]

def test_database_integration_persists_row(db_cursor):
    new_id = insert_variant(db_cursor, 499, "Variant Alpha")

    db_cursor.execute("SELECT version FROM exam_variants WHERE id = %s;", (new_id,))
    record = db_cursor.fetchone()

    assert record is not None
    assert record[0] == "Variant Alpha"

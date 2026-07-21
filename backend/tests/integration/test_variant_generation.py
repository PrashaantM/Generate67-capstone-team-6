"""Integration tests for exam variant generation (Feature 13 — Issue #166)."""

from tests.integration.conftest import auth_headers, create_exam_via_api


def _create_question_with_options(db_connection, question_text: str, labels: list[str]):
  with db_connection.cursor() as cursor:
    cursor.execute(
      """
      INSERT INTO question (question_text, difficulty, status)
      VALUES (%s, %s, %s)
      RETURNING question_id
      """,
      (question_text, "easy", "active"),
    )
    question_id = cursor.fetchone()[0]

    for label in labels:
      cursor.execute(
        """
        INSERT INTO answer_option (question_id, option_text, default_label, is_correct)
        VALUES (%s, %s, %s, %s)
        """,
        (question_id, f"Option {label}", label, label == "A"),
      )

  db_connection.commit()
  return question_id


def _attach_questions_to_exam(db_connection, exam_id: int, question_ids: list[int]):
  with db_connection.cursor() as cursor:
    for number, question_id in enumerate(question_ids, start=1):
      cursor.execute(
        """
        INSERT INTO exam_question (exam_id, question_id, question_number, marks)
        VALUES (%s, %s, %s, %s)
        """,
        (exam_id, question_id, number, 1),
      )
    cursor.execute(
      "UPDATE exam SET total_marks = %s WHERE exam_id = %s",
      (len(question_ids), exam_id),
    )
  db_connection.commit()


def _finalize_exam(api_client, headers, exam_id: int):
  response = api_client.patch(
    f"/api/v1/exams/{exam_id}",
    headers=headers,
    json={"status": "finalized"},
  )
  assert response.status_code == 200, response.text


def _advance_exam_to_completed(api_client, headers, exam_id: int):
  """Results uploads are only accepted for completed/analytics_available
  exams, so tests that upload results after generating variants need to walk
  the exam through finalized -> ongoing -> completed first."""
  ongoing_response = api_client.patch(
    f"/api/v1/exams/{exam_id}",
    headers=headers,
    json={"status": "ongoing"},
  )
  assert ongoing_response.status_code == 200, ongoing_response.text

  completed_response = api_client.patch(
    f"/api/v1/exams/{exam_id}",
    headers=headers,
    json={"status": "completed"},
  )
  assert completed_response.status_code == 200, completed_response.text


def _seed_finalized_exam_with_questions(
  api_client,
  db_connection,
  instructor_user,
  offering_id,
  *,
  question_count: int = 3,
):
  headers = auth_headers(instructor_user)
  exam = create_exam_via_api(api_client, headers, offering_id, "Variant Integration Exam")
  question_ids = [
    _create_question_with_options(
      db_connection,
      f"Question {index}",
      ["A", "B", "C", "D"],
    )
    for index in range(1, question_count + 1)
  ]
  _attach_questions_to_exam(db_connection, exam["exam_id"], question_ids)

  _finalize_exam(api_client, headers, exam["exam_id"])
  return headers, exam["exam_id"]


def test_generate_variants_persists_rows(api_client, db_connection, instructor_user, offering_id):
  headers, exam_id = _seed_finalized_exam_with_questions(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
  )

  response = api_client.post(
    f"/api/v1/exams/{exam_id}/generate-variants",
    headers=headers,
    json={"count": 2, "strategy": "both"},
  )

  assert response.status_code == 201, response.text
  body = response.json()
  assert body["count"] == 2
  assert [variant["variant_label"] for variant in body["variants"]] == ["1", "2"]
  assert "stub" not in body

  list_response = api_client.get(f"/api/v1/exams/{exam_id}/variants", headers=headers)
  assert list_response.status_code == 200
  assert len(list_response.json()) == 2

  with db_connection.cursor() as cursor:
    cursor.execute(
      "SELECT COUNT(*) FROM variant_question vq JOIN exam_variant ev USING (variant_id) WHERE ev.exam_id = %s",
      (exam_id,),
    )
    assert cursor.fetchone()[0] == 6

    cursor.execute(
      """
      SELECT COUNT(*) FROM variant_answer_option vao
      JOIN variant_question vq USING (variant_question_id)
      JOIN exam_variant ev USING (variant_id)
      WHERE ev.exam_id = %s
      """,
      (exam_id,),
    )
    assert cursor.fetchone()[0] == 24


def test_generate_variants_rejects_draft_exam(api_client, db_connection, instructor_user, offering_id):
  headers = auth_headers(instructor_user)
  exam = create_exam_via_api(api_client, headers, offering_id, "Draft Exam")
  question_id = _create_question_with_options(db_connection, "Draft Q", ["A", "B"])
  _attach_questions_to_exam(db_connection, exam["exam_id"], [question_id])

  response = api_client.post(
    f"/api/v1/exams/{exam['exam_id']}/generate-variants",
    headers=headers,
    json={"count": 1, "strategy": "both"},
  )

  assert response.status_code == 400
  assert "finalized" in response.json()["detail"].lower()


def test_generate_variants_appends_new_generation(api_client, db_connection, instructor_user, offering_id):
  headers, exam_id = _seed_finalized_exam_with_questions(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
    question_count=2,
  )

  first = api_client.post(
    f"/api/v1/exams/{exam_id}/generate-variants",
    headers=headers,
    json={"count": 2},
  )
  assert first.status_code == 201

  second = api_client.post(
    f"/api/v1/exams/{exam_id}/generate-variants",
    headers=headers,
    json={"count": 2},
  )
  assert second.status_code == 201

  list_response = api_client.get(f"/api/v1/exams/{exam_id}/variants", headers=headers)
  assert list_response.status_code == 200
  assert len(list_response.json()) == 4


def test_generate_variants_unique_question_orders(api_client, db_connection, instructor_user, offering_id):
  headers, exam_id = _seed_finalized_exam_with_questions(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
    question_count=3,
  )

  response = api_client.post(
    f"/api/v1/exams/{exam_id}/generate-variants",
    headers=headers,
    json={"count": 3, "strategy": "questions"},
  )
  assert response.status_code == 201

  with db_connection.cursor() as cursor:
    cursor.execute(
      """
      SELECT ev.variant_label,
             ARRAY_AGG(vq.exam_question_id ORDER BY vq.question_number) AS question_order
      FROM exam_variant ev
      JOIN variant_question vq ON vq.variant_id = ev.variant_id
      WHERE ev.exam_id = %s
      GROUP BY ev.variant_id, ev.variant_label
      ORDER BY ev.variant_label
      """,
      (exam_id,),
    )
    orders = [tuple(row[1]) for row in cursor.fetchall()]

  assert len(orders) == 3
  assert len(set(orders)) == 3


def test_generate_variants_preserves_correct_answer_option_id(
  api_client,
  db_connection,
  instructor_user,
  offering_id,
):
  """FR13.3: correct answer_option_id must persist after answer shuffling."""
  headers = auth_headers(instructor_user)
  exam = create_exam_via_api(api_client, headers, offering_id, "Answer Mapping Exam")
  question_id = _create_question_with_options(db_connection, "Mapping Q", ["A", "B", "C", "D"])
  _attach_questions_to_exam(db_connection, exam["exam_id"], [question_id])
  _finalize_exam(api_client, headers, exam["exam_id"])
  exam_id = exam["exam_id"]

  with db_connection.cursor() as cursor:
    cursor.execute(
      """
      SELECT answer_option_id
      FROM answer_option
      WHERE question_id = %s AND is_correct = TRUE
      """,
      (question_id,),
    )
    correct_answer_option_id = cursor.fetchone()[0]

  response = api_client.post(
    f"/api/v1/exams/{exam_id}/generate-variants",
    headers=headers,
    json={"count": 2, "strategy": "answers"},
  )
  assert response.status_code == 201, response.text

  with db_connection.cursor() as cursor:
    cursor.execute(
      """
      SELECT
        ao.answer_option_id,
        ao.is_correct,
        vao.option_label,
        ao.default_label
      FROM variant_answer_option vao
      JOIN answer_option ao ON ao.answer_option_id = vao.answer_option_id
      JOIN variant_question vq ON vq.variant_question_id = vao.variant_question_id
      JOIN exam_variant ev ON ev.variant_id = vq.variant_id
      WHERE ev.exam_id = %s AND ao.is_correct = TRUE
      ORDER BY ev.variant_label
      """,
      (exam_id,),
    )
    rows = cursor.fetchall()

  assert len(rows) == 2
  assert all(row[0] == correct_answer_option_id for row in rows)
  assert all(row[1] is True for row in rows)


def test_generate_variants_persists_answer_option_mappings(
  api_client,
  db_connection,
  instructor_user,
  offering_id,
):
  """FR13.3: each variant stores all answer_option_id rows with valid shuffled labels."""
  headers = auth_headers(instructor_user)
  exam = create_exam_via_api(api_client, headers, offering_id, "Answer Label Exam")
  question_id = _create_question_with_options(db_connection, "Labels Q", ["A", "B", "C", "D"])
  _attach_questions_to_exam(db_connection, exam["exam_id"], [question_id])
  _finalize_exam(api_client, headers, exam["exam_id"])
  exam_id = exam["exam_id"]

  with db_connection.cursor() as cursor:
    cursor.execute(
      """
      SELECT answer_option_id
      FROM answer_option
      WHERE question_id = %s
      ORDER BY answer_option_id
      """,
      (question_id,),
    )
    source_option_ids = [row[0] for row in cursor.fetchall()]

  response = api_client.post(
    f"/api/v1/exams/{exam_id}/generate-variants",
    headers=headers,
    json={"count": 2, "strategy": "answers"},
  )
  assert response.status_code == 201, response.text

  with db_connection.cursor() as cursor:
    cursor.execute(
      """
      SELECT ev.variant_label, ao.answer_option_id, vao.option_label
      FROM variant_answer_option vao
      JOIN answer_option ao ON ao.answer_option_id = vao.answer_option_id
      JOIN variant_question vq ON vq.variant_question_id = vao.variant_question_id
      JOIN exam_variant ev ON ev.variant_id = vq.variant_id
      WHERE ev.exam_id = %s
      ORDER BY ev.variant_label, ao.answer_option_id
      """,
      (exam_id,),
    )
    rows = cursor.fetchall()

  labels_by_variant = {}
  for variant_label, answer_option_id, option_label in rows:
    labels_by_variant.setdefault(variant_label, []).append(
      (answer_option_id, option_label)
    )

  assert len(labels_by_variant) == 2
  for entries in labels_by_variant.values():
    assert [entry[0] for entry in entries] == source_option_ids
    assert sorted(entry[1] for entry in entries) == ["A", "B", "C", "D"]


def test_generate_variants_rejects_exam_without_questions(
  api_client,
  db_connection,
  instructor_user,
  offering_id,
):
  headers = auth_headers(instructor_user)
  exam = create_exam_via_api(api_client, headers, offering_id, "Empty Exam")

  # The public finalization API correctly blocks empty exams. Seed a legacy or
  # inconsistent finalized row directly so generation's defensive guard is
  # still exercised without weakening the finalization invariant.
  with db_connection.cursor() as cursor:
    cursor.execute(
      "UPDATE exam SET status = 'finalized' WHERE exam_id = %s",
      (exam["exam_id"],),
    )
  db_connection.commit()

  response = api_client.post(
    f"/api/v1/exams/{exam['exam_id']}/generate-variants",
    headers=headers,
    json={"count": 1, "strategy": "both"},
  )

  assert response.status_code == 400
  assert "no questions" in response.json()["detail"].lower()


def test_generate_variants_rejects_impossible_unique_variant_count(
  api_client,
  db_connection,
  instructor_user,
  offering_id,
):
  headers, exam_id = _seed_finalized_exam_with_questions(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
    question_count=3,
  )

  response = api_client.post(
    f"/api/v1/exams/{exam_id}/generate-variants",
    headers=headers,
    json={"count": 7, "strategy": "questions"},
  )

  assert response.status_code == 422
  assert "unique" in response.json()["detail"].lower()

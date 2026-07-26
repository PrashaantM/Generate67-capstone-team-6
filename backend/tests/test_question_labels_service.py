"""
Unit tests for app.services.question_labels against an in-memory fake that
implements real relational semantics for question_label,
question_label_assignment, and question_label_history (unlike the
substring-dispatch fakes in test_questions.py, which only simulate the
question/answer_option tables touched by their own endpoints).
"""

import pytest

from app.services import question_labels as labels_service


class FakeLabelDB:
    def __init__(self):
        self.labels: dict[int, dict] = {}
        self.assignments: set[tuple[int, int]] = set()
        self.history: list[dict] = []
        self._next_label_id = 1

    async def fetchrow(self, query, *args):
        if "WHERE label_id = $1" in query and query.strip().startswith("SELECT"):
            return self.labels.get(args[0])

        if query.strip().startswith("SELECT") and "scope_type = 'course'" in query:
            course_id, name = args
            for label in self.labels.values():
                if (
                    label["scope_type"] == "course"
                    and label["course_id"] == course_id
                    and label["name"].lower() == name.lower()
                ):
                    return label
            return None

        if query.strip().startswith("SELECT") and "scope_type = 'global'" in query:
            (name,) = args
            for label in self.labels.values():
                if label["scope_type"] == "global" and label["name"].lower() == name.lower():
                    return label
            return None

        if "INSERT INTO question_label (" in query:
            name, description, color, scope_type, course_id, created_by_user_id = args
            for label in self.labels.values():
                if (
                    label["scope_type"] == scope_type
                    and label.get("course_id") == course_id
                    and label["name"].lower() == name.lower()
                ):
                    return None  # ON CONFLICT DO NOTHING

            label_id = self._next_label_id
            self._next_label_id += 1
            label = {
                "label_id": label_id,
                "name": name,
                "description": description,
                "color": color,
                "scope_type": scope_type,
                "course_id": course_id,
                "usage_count": 0,
                "created_at": "2026-01-01T00:00:00",
            }
            self.labels[label_id] = label
            return label

        if "INSERT INTO question_label_assignment" in query:
            question_id, label_id = args
            key = (question_id, label_id)
            if key in self.assignments:
                return None
            self.assignments.add(key)
            return {"question_label_assignment_id": len(self.assignments)}

        if "DELETE FROM question_label_assignment" in query:
            question_id, label_id = args
            key = (question_id, label_id)
            if key not in self.assignments:
                return None
            self.assignments.remove(key)
            return {"question_label_assignment_id": 1}

        return None

    async def fetch(self, query, *args):
        if "FROM question_label ql" in query:
            (question_id,) = args
            return [
                self.labels[label_id]
                for (q_id, label_id) in sorted(self.assignments)
                if q_id == question_id
            ]

        if "FROM question_label_history" in query:
            (question_id,) = args
            matching = [h for h in self.history if h["question_id"] == question_id]
            return list(reversed(matching))

        return []

    async def execute(self, query, *args):
        if query.strip().startswith("UPDATE question_label"):
            (label_id,) = args
            if label_id in self.labels:
                self.labels[label_id]["usage_count"] = sum(
                    1 for (_, lid) in self.assignments if lid == label_id
                )
            return "UPDATE 1"

        if query.strip().startswith("INSERT INTO question_label_history"):
            question_id, label_id, label_name_snapshot, changed_by_user_id = args
            action = "added" if "'added'" in query else "removed"
            self.history.append(
                {
                    "question_id": question_id,
                    "label_id": label_id,
                    "label_name_snapshot": label_name_snapshot,
                    "action": action,
                    "changed_by_user_id": changed_by_user_id,
                }
            )
            return "INSERT 0 1"

        return "OK"


@pytest.mark.asyncio
async def test_get_or_create_label_creates_then_reuses():
    db = FakeLabelDB()

    created = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")
    reused = await labels_service.get_or_create_label(db, course_id=1, name="algebra")

    assert created["label_id"] == reused["label_id"]
    assert len(db.labels) == 1


@pytest.mark.asyncio
async def test_get_or_create_label_is_scoped_per_course():
    db = FakeLabelDB()

    course_1_label = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")
    course_2_label = await labels_service.get_or_create_label(db, course_id=2, name="Algebra")

    assert course_1_label["label_id"] != course_2_label["label_id"]


@pytest.mark.asyncio
async def test_get_or_create_label_blank_name_returns_none():
    db = FakeLabelDB()

    result = await labels_service.get_or_create_label(db, course_id=1, name="   ")

    assert result is None
    assert db.labels == {}


@pytest.mark.asyncio
async def test_assign_label_writes_history_and_usage_count():
    db = FakeLabelDB()
    label = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")

    assigned = await labels_service.assign_label(
        db, question_id=10, label_id=label["label_id"], changed_by_user_id=5
    )

    assert assigned is True
    assert db.labels[label["label_id"]]["usage_count"] == 1
    assert db.history == [
        {
            "question_id": 10,
            "label_id": label["label_id"],
            "label_name_snapshot": "Algebra",
            "action": "added",
            "changed_by_user_id": 5,
        }
    ]


@pytest.mark.asyncio
async def test_assign_label_twice_is_idempotent():
    db = FakeLabelDB()
    label = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")

    first = await labels_service.assign_label(db, question_id=10, label_id=label["label_id"])
    second = await labels_service.assign_label(db, question_id=10, label_id=label["label_id"])

    assert first is True
    assert second is False
    assert len(db.history) == 1
    assert db.labels[label["label_id"]]["usage_count"] == 1


@pytest.mark.asyncio
async def test_remove_label_writes_history_and_decrements_usage_count():
    db = FakeLabelDB()
    label = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")
    await labels_service.assign_label(db, question_id=10, label_id=label["label_id"])

    removed = await labels_service.remove_label(
        db, question_id=10, label_id=label["label_id"], changed_by_user_id=5
    )

    assert removed is True
    assert db.labels[label["label_id"]]["usage_count"] == 0
    assert db.history[-1]["action"] == "removed"


@pytest.mark.asyncio
async def test_remove_label_not_assigned_returns_false():
    db = FakeLabelDB()
    label = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")

    removed = await labels_service.remove_label(db, question_id=10, label_id=label["label_id"])

    assert removed is False
    assert db.history == []


@pytest.mark.asyncio
async def test_list_question_labels_returns_only_assigned_labels():
    db = FakeLabelDB()
    algebra = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")
    geometry = await labels_service.get_or_create_label(db, course_id=1, name="Geometry")
    await labels_service.assign_label(db, question_id=10, label_id=algebra["label_id"])

    question_10_labels = await labels_service.list_question_labels(db, 10)
    question_11_labels = await labels_service.list_question_labels(db, 11)

    assert [label["name"] for label in question_10_labels] == ["Algebra"]
    assert question_11_labels == []
    assert geometry["label_id"] not in {label["label_id"] for label in question_10_labels}


@pytest.mark.asyncio
async def test_get_label_history_orders_newest_first():
    db = FakeLabelDB()
    label = await labels_service.get_or_create_label(db, course_id=1, name="Algebra")

    await labels_service.assign_label(db, question_id=10, label_id=label["label_id"])
    await labels_service.remove_label(db, question_id=10, label_id=label["label_id"])

    history = await labels_service.get_label_history(db, 10)

    assert [entry["action"] for entry in history] == ["removed", "added"]

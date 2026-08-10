import asyncio
import importlib.util
import os
import uuid
from pathlib import Path

import asyncpg
import pytest
from fastapi.testclient import TestClient
from jose import jwt


def migration_sql(suffix: str) -> str:
    """Read a migration by filename suffix rather than by number.

    Migration numbers move. 0015_exam_parameter_change_log_timestamptz.sql
    collided with 0015_ta_role.sql and had to be renumbered, and pinning the
    number in a test means the test silently stops running the next time that
    happens. Matching on the descriptive tail survives renumbering.
    """
    from app.migrations import MIGRATIONS_DIR

    matches = sorted(MIGRATIONS_DIR.glob(f"*{suffix}"))
    if not matches:
        pytest.skip(f"no migration matching *{suffix} is mounted")
    assert len(matches) == 1, f"expected exactly one, found {[m.name for m in matches]}"
    return matches[0].read_text(encoding="utf-8")


def _ensure_legal_notice_accepted(user_id: int) -> None:
    """Stamp current-notice acceptance so integration fixtures are not gated."""
    import psycopg2

    from app.services.legal_notice import LEGAL_NOTICE_VERSION

    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        return

    conn = psycopg2.connect(db_url)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE "user"
                SET legal_notice_accepted_at = COALESCE(legal_notice_accepted_at, NOW()),
                    legal_notice_version = %s
                WHERE user_id = %s
                """,
                (LEGAL_NOTICE_VERSION, user_id),
            )
        conn.commit()
    finally:
        conn.close()


def auth_headers(user_id: int, role: str = "instructor") -> dict[str, str]:
    _ensure_legal_notice_accepted(user_id)
    token = jwt.encode(
        {"sub": str(user_id), "role": role},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


_WORKER_TASKS_PATH = Path(__file__).resolve().parents[3] / "worker" / "worker_app" / "tasks.py"


def _load_worker_tasks_module():
    spec = importlib.util.spec_from_file_location(
        "worker_tasks_integration", _WORKER_TASKS_PATH
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


async def drain_variant_generation_jobs_async():
    """
    Awaitable core of drain_variant_generation_jobs() -- call this directly
    (with `await`) from `async def` tests, which already run inside an event
    loop where asyncio.run() would raise. Sync tests should call the
    drain_variant_generation_jobs() wrapper instead.
    """
    if not _WORKER_TASKS_PATH.is_file():
        pytest.skip("worker source is not mounted in the backend test container")

    module = _load_worker_tasks_module()
    db_url = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://", 1)

    conn = await asyncpg.connect(db_url)
    try:
        await module.generate_exam_variants(conn)
    finally:
        await conn.close()


def drain_variant_generation_jobs():
    """
    Runs the worker's queue-draining task (worker/worker_app/tasks.py:
    generate_exam_variants) once, synchronously, against the same test
    database the API client is using.

    generate-variants/regenerate now only enqueue a row and return 202 --
    no worker process runs alongside pytest, so integration tests that need
    to see the result call this right after enqueueing instead. Only usable
    from plain `def` tests -- `async def` tests must await
    drain_variant_generation_jobs_async() directly.
    """
    asyncio.run(drain_variant_generation_jobs_async())


def create_exam_via_api(client, headers, offering_id, title="Integration Exam"):
    response = client.post(
        "/api/v1/exams",
        headers=headers,
        json={
            "offering_id": offering_id,
            "exam_title": title,
            "exam_date": "2026-10-15",
            "instructions": "Answer all questions.",
            "total_marks": 100,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture(scope="session")
def api_client(db_connection):
    """FastAPI client backed by the real Postgres test database."""
    from app.main import app

    with TestClient(app) as client:
        yield client


@pytest.fixture
def instructor_user(db_connection):
    with db_connection.cursor() as cursor:
        cursor.execute(
            'SELECT user_id FROM "user" WHERE email = %s',
            ("instructor@example.com",),
        )
        row = cursor.fetchone()
    assert row is not None, "Seed instructor must exist (02_seed.sql)"
    return row[0]


@pytest.fixture
def instructor2_user(db_connection):
    """Second seed instructor (instructor2@example.com) for UR2.27 share demos."""
    with db_connection.cursor() as cursor:
        cursor.execute(
            'SELECT user_id FROM "user" WHERE email = %s',
            ("instructor2@example.com",),
        )
        row = cursor.fetchone()
    assert row is not None, "Seed instructor2 must exist (02_seed.sql)"
    return row[0]


@pytest.fixture
def other_instructor(db_connection):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO "user"
            (first_name, last_name, email, password_hash, role)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING user_id
            """,
            (
                "Other",
                "Instructor",
                f"other-{suffix}@example.com",
                "hashed_password_placeholder",
                "instructor",
            ),
        )
        user_id = cursor.fetchone()[0]
    db_connection.commit()

    yield user_id

    # `exam.created_by_user_id` cascades, but a future test could still attach
    # other data to this user with a restrictive FK — don't let cleanup fail the test.
    try:
        with db_connection.cursor() as cursor:
            cursor.execute('DELETE FROM "user" WHERE user_id = %s', (user_id,))
        db_connection.commit()
    except Exception:
        db_connection.rollback()


@pytest.fixture
def offering_id(db_connection, instructor_user):
    suffix = uuid.uuid4().hex[:8]
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO course (created_by_user_id, course_name, course_code)
            VALUES (%s, %s, %s)
            RETURNING course_id
            """,
            (instructor_user, f"Integration Course {suffix}", f"INT{suffix[:6].upper()}"),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO course_offering (course_id, section, term, year)
            VALUES (%s, %s, %s, %s)
            RETURNING offering_id
            """,
            (course_id, "001", "Winter", 2026),
        )
        offering_id = cursor.fetchone()[0]
    db_connection.commit()

    yield offering_id

    try:
        with db_connection.cursor() as cursor:
            # Questions aren't owned by a course, so capture those reached through
            # either its exams or question banks before deleting the linking rows.
            cursor.execute(
                """
                SELECT DISTINCT question_id
                FROM (
                    SELECT eq.question_id
                    FROM exam_question eq
                    JOIN exam e ON e.exam_id = eq.exam_id
                    WHERE e.offering_id = %s
                    UNION
                    SELECT qbq.question_id
                    FROM question_bank_question qbq
                    JOIN question_bank qb ON qb.bank_id = qbq.bank_id
                    WHERE qb.course_id = %s
                ) linked_questions
                """,
                (offering_id, course_id),
            )
            question_ids = [row[0] for row in cursor.fetchall()]

            # course_offering -> exam -> {exam_question, exam_variant, ...} all cascade.
            cursor.execute("DELETE FROM course_offering WHERE offering_id = %s", (offering_id,))
            # question_bank must be removed explicitly before its parent course.
            cursor.execute("DELETE FROM question_bank WHERE course_id = %s", (course_id,))
            cursor.execute("DELETE FROM course WHERE course_id = %s", (course_id,))

            if question_ids:
                cursor.execute(
                    "DELETE FROM answer_option WHERE question_id = ANY(%s)", (question_ids,)
                )
                cursor.execute(
                    "DELETE FROM question WHERE question_id = ANY(%s)", (question_ids,)
                )
        db_connection.commit()
    except Exception:
        db_connection.rollback()
        raise

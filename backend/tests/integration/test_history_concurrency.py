"""PostgreSQL concurrency coverage for destructive history mutations."""

import asyncio
import random
from io import BytesIO

import asyncpg
import pytest
from fastapi import HTTPException, UploadFile

from app.database import DATABASE_URL
from app.routers.courses import archive_course
from app.routers.exams import unarchive_exam, update_exam
from app.routers.question_banks import delete_question_bank, import_question_bank
from app.routers.results import upload_exam_results
from app.routers.variant_assignments import upsert_variant_assignment
from app.schemas.exams import ExamUpdate
from app.schemas.variant_assignments import VariantAssignmentUpsert
from app.services.exam_history_lock import lock_exam_history
from app.services.variant_generation import (
    VariantRegenerationBlockedError,
    generate_variants_for_exam,
)
from tests.integration.conftest import auth_headers
from tests.integration.test_results_import_versioning import (
    _correct_option_label,
    _upsert_and_enroll_student,
)
from tests.integration.test_variant_generation import (
    _seed_finalized_exam_with_questions,
)


async def _connect_many(count: int):
    assert DATABASE_URL is not None
    return [await asyncpg.connect(DATABASE_URL) for _ in range(count)]


async def _close_many(connections) -> None:
    await asyncio.gather(
        *(connection.close() for connection in connections),
        return_exceptions=True,
    )


async def _wait_until_lock_wait(
    observer: asyncpg.Connection,
    blocked_pid: int,
    *,
    timeout: float = 3.0,
) -> None:
    async def waiting() -> None:
        while True:
            state = await observer.fetchrow(
                """
                SELECT wait_event_type, wait_event
                FROM pg_stat_activity
                WHERE pid = $1
                """,
                blocked_pid,
            )
            if state is not None and state["wait_event_type"] == "Lock":
                return
            await asyncio.sleep(0.01)

    await asyncio.wait_for(waiting(), timeout=timeout)


def _seed_exam_variant(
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
        question_count=1,
    )
    response = api_client.post(
        f"/api/v1/exams/{exam_id}/generate-variants",
        headers=headers,
        json={"count": 1, "strategy": "answers"},
    )
    assert response.status_code == 201, response.text

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT variant_id
            FROM exam_variant
            WHERE exam_id = %s
            ORDER BY variant_id
            LIMIT 1
            """,
            (exam_id,),
        )
        variant_id = cursor.fetchone()[0]

    return exam_id, variant_id


@pytest.mark.asyncio
async def test_regeneration_and_assignment_upsert_are_serialized(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    exam_id, old_variant_id = _seed_exam_variant(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
    )
    student_id = _upsert_and_enroll_student(
        db_connection,
        offering_id,
        "lock-assign-100001",
        "Ada",
        "Lovelace",
        "ada-lock@example.com",
    )

    blocker, regeneration_db, assignment_db, observer = await _connect_many(4)
    blocker_transaction = blocker.transaction()
    tasks = []
    released = False

    try:
        await blocker_transaction.start()
        await lock_exam_history(blocker, exam_id)

        regeneration_task = asyncio.create_task(
            generate_variants_for_exam(
                regeneration_db,
                exam_id,
                1,
                "answers",
                replace_existing=True,
                rng=random.Random(7),
                user_id=instructor_user,
            )
        )
        tasks.append(regeneration_task)
        await _wait_until_lock_wait(observer, regeneration_db.get_server_pid())

        assignment_task = asyncio.create_task(
            upsert_variant_assignment(
                exam_id=exam_id,
                student_id=student_id,
                payload=VariantAssignmentUpsert(variant_id=old_variant_id),
                current_user={"sub": str(instructor_user), "role": "instructor"},
                db=assignment_db,
            )
        )
        tasks.append(assignment_task)
        await _wait_until_lock_wait(observer, assignment_db.get_server_pid())

        assert not regeneration_task.done()
        assert not assignment_task.done()

        await blocker_transaction.commit()
        released = True

        regeneration_result, assignment_result = await asyncio.wait_for(
            asyncio.gather(
                regeneration_task,
                assignment_task,
                return_exceptions=True,
            ),
            timeout=5.0,
        )

        assignment_count = await observer.fetchval(
            """
            SELECT COUNT(*)
            FROM student_variant_assignment
            WHERE exam_id = $1
              AND student_id = $2
            """,
            exam_id,
            student_id,
        )
        old_variant_exists = await observer.fetchval(
            "SELECT EXISTS(SELECT 1 FROM exam_variant WHERE variant_id = $1)",
            old_variant_id,
        )

        if isinstance(assignment_result, BaseException):
            assert isinstance(assignment_result, HTTPException)
            assert assignment_result.status_code == 404
            assert not isinstance(regeneration_result, BaseException)
            assert assignment_count == 0
            assert old_variant_exists is False
        else:
            assert isinstance(
                regeneration_result,
                VariantRegenerationBlockedError,
            )
            assert assignment_count == 1
            assert old_variant_exists is True
    finally:
        if not released:
            await blocker_transaction.rollback()
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        await _close_many((blocker, regeneration_db, assignment_db, observer))


@pytest.mark.asyncio
async def test_concurrent_result_uploads_are_serialized(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    # Variant regeneration only accepts a "finalized" exam and results
    # upload only accepts a "completed"/"analytics_available" one (see
    # results.py's _verify_exam_owner status gate), so an exam can no
    # longer legitimately be in a state where both a regeneration and a
    # results import could race each other — regeneration always closes
    # off before upload opens up. The still-real race this lock protects
    # is two results uploads landing for the same exam at once (e.g. two
    # instructors, or a doubled-up client retry), so that's what this test
    # exercises instead of the old regeneration-vs-import pairing.
    exam_id, variant_id = _seed_exam_variant(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
    )
    headers = auth_headers(instructor_user)
    completed_response = api_client.patch(
        f"/api/v1/exams/{exam_id}",
        headers=headers,
        json={"status": "completed"},
    )
    assert completed_response.status_code == 200, completed_response.text

    _upsert_and_enroll_student(
        db_connection,
        offering_id,
        "lock-result-100001",
        "Grace",
        "Hopper",
        "grace-lock@example.com",
    )
    _upsert_and_enroll_student(
        db_connection,
        offering_id,
        "lock-result-100002",
        "Ada",
        "Lovelace",
        "ada-lock@example.com",
    )
    correct_label = _correct_option_label(db_connection, variant_id)
    csv_a = (
        "student_number,first_name,last_name,email,variant_label,variant_id,q1\n"
        f"lock-result-100001,Grace,Hopper,grace-lock@example.com,1,"
        f"{variant_id},{correct_label}\n"
    )
    csv_b = (
        "student_number,first_name,last_name,email,variant_label,variant_id,q1\n"
        f"lock-result-100002,Ada,Lovelace,ada-lock@example.com,1,"
        f"{variant_id},{correct_label}\n"
    )
    upload_a = UploadFile(
        file=BytesIO(csv_a.encode("utf-8")),
        filename="concurrent-results-a.csv",
    )
    upload_b = UploadFile(
        file=BytesIO(csv_b.encode("utf-8")),
        filename="concurrent-results-b.csv",
    )

    blocker, upload_a_db, upload_b_db, observer = await _connect_many(4)
    blocker_transaction = blocker.transaction()
    tasks = []
    released = False

    try:
        await blocker_transaction.start()
        await lock_exam_history(blocker, exam_id)

        task_a = asyncio.create_task(
            upload_exam_results(
                exam_id=exam_id,
                file=upload_a,
                current_user={"sub": str(instructor_user), "role": "instructor"},
                db=upload_a_db,
            )
        )
        tasks.append(task_a)
        await _wait_until_lock_wait(observer, upload_a_db.get_server_pid())

        task_b = asyncio.create_task(
            upload_exam_results(
                exam_id=exam_id,
                file=upload_b,
                current_user={"sub": str(instructor_user), "role": "instructor"},
                db=upload_b_db,
            )
        )
        tasks.append(task_b)
        await _wait_until_lock_wait(observer, upload_b_db.get_server_pid())

        assert not task_a.done()
        assert not task_b.done()

        await blocker_transaction.commit()
        released = True

        result_a, result_b = await asyncio.wait_for(
            asyncio.gather(task_a, task_b, return_exceptions=True),
            timeout=5.0,
        )

        assert not isinstance(result_a, BaseException), result_a
        assert not isinstance(result_b, BaseException), result_b

        result_count = await observer.fetchval(
            """
            SELECT COUNT(*)
            FROM student_exam_result ser
            JOIN result_upload ru ON ru.upload_id = ser.upload_id
            WHERE ru.exam_id = $1
            """,
            exam_id,
        )
        assert result_count == 2
    finally:
        if not released:
            await blocker_transaction.rollback()
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        await upload_a.close()
        await upload_b.close()
        await _close_many((blocker, upload_a_db, upload_b_db, observer))


@pytest.mark.asyncio
async def test_concurrent_question_bank_archive_writes_one_audit_record(
    db_connection,
    instructor_user,
    offering_id,
):
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO question_bank (
                course_id,
                created_by_user_id,
                bank_name,
                status
            )
            VALUES (%s, %s, %s, 'active')
            RETURNING bank_id
            """,
            (course_id, instructor_user, "Concurrent Archive Bank"),
        )
        bank_id = cursor.fetchone()[0]
    db_connection.commit()

    blocker, first_db, second_db, observer = await _connect_many(4)
    blocker_transaction = blocker.transaction()
    tasks = []
    released = False

    try:
        await blocker_transaction.start()
        await blocker.fetchrow(
            "SELECT bank_id FROM question_bank WHERE bank_id = $1 FOR UPDATE",
            bank_id,
        )

        first_task = asyncio.create_task(
            delete_question_bank(
                bank_id=bank_id,
                course_id=course_id,
                current_user={"sub": str(instructor_user), "role": "instructor"},
                db=first_db,
            )
        )
        tasks.append(first_task)
        await _wait_until_lock_wait(observer, first_db.get_server_pid())

        second_task = asyncio.create_task(
            delete_question_bank(
                bank_id=bank_id,
                course_id=course_id,
                current_user={"sub": str(instructor_user), "role": "instructor"},
                db=second_db,
            )
        )
        tasks.append(second_task)
        await _wait_until_lock_wait(observer, second_db.get_server_pid())

        assert not first_task.done()
        assert not second_task.done()

        await blocker_transaction.commit()
        released = True

        results = await asyncio.wait_for(
            asyncio.gather(first_task, second_task, return_exceptions=True),
            timeout=5.0,
        )

        successes = [result for result in results if result is None]
        failures = [result for result in results if isinstance(result, BaseException)]

        assert len(successes) == 1
        assert len(failures) == 1
        assert isinstance(failures[0], HTTPException)
        assert failures[0].status_code == 409
        assert failures[0].detail == "Question bank is already archived"

        bank_status = await observer.fetchval(
            "SELECT status FROM question_bank WHERE bank_id = $1",
            bank_id,
        )
        audit_count = await observer.fetchval(
            """
            SELECT COUNT(*)
            FROM audit_log
            WHERE action = 'question_bank.archive'
              AND target_type = 'question_bank'
              AND target_id = $1
              AND actor_user_id = $2
            """,
            bank_id,
            instructor_user,
        )

        assert bank_status == "archived"
        assert audit_count == 1

    finally:
        if not released:
            await blocker_transaction.rollback()
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        if not observer.is_closed():
            await observer.execute(
                """
                DELETE FROM audit_log
                WHERE action = 'question_bank.archive'
                  AND target_type = 'question_bank'
                  AND target_id = $1
                """,
                bank_id,
            )
        await _close_many((blocker, first_db, second_db, observer))


@pytest.mark.asyncio
async def test_concurrent_archive_and_status_update_are_serialized(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    """Regression for the update_exam race (finding: `update_exam` and
    `unarchive_exam` read-then-write without a lock).

    Both PATCHes below read the same "finalized" snapshot and validate
    against it: one archiving, one moving to "completed" — both individually
    legal from "finalized". Without a row lock, whichever write lands last
    would silently overwrite the other's committed status instead of
    re-validating against it, e.g. an archived exam getting quietly flipped
    back to "completed".
    """
    headers, exam_id = _seed_finalized_exam_with_questions(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
        question_count=1,
    )
    # Marking an exam "completed" now requires at least one variant.
    variant_response = api_client.post(
        f"/api/v1/exams/{exam_id}/generate-variants",
        headers=headers,
        json={"count": 1, "strategy": "answers"},
    )
    assert variant_response.status_code == 201, variant_response.text

    blocker, archive_db, completed_db, observer = await _connect_many(4)
    blocker_transaction = blocker.transaction()
    tasks = []
    released = False
    current_user = {"sub": str(instructor_user), "role": "instructor"}

    try:
        await blocker_transaction.start()
        await lock_exam_history(blocker, exam_id)

        archive_task = asyncio.create_task(
            update_exam(
                exam_id=exam_id,
                exam_update=ExamUpdate(status="archived"),
                current_user=current_user,
                db=archive_db,
            )
        )
        tasks.append(archive_task)
        await _wait_until_lock_wait(observer, archive_db.get_server_pid())

        completed_task = asyncio.create_task(
            update_exam(
                exam_id=exam_id,
                exam_update=ExamUpdate(status="completed"),
                current_user=current_user,
                db=completed_db,
            )
        )
        tasks.append(completed_task)
        await _wait_until_lock_wait(observer, completed_db.get_server_pid())

        assert not archive_task.done()
        assert not completed_task.done()

        await blocker_transaction.commit()
        released = True

        archive_result, completed_result = await asyncio.wait_for(
            asyncio.gather(archive_task, completed_task, return_exceptions=True),
            timeout=5.0,
        )

        final_status = await observer.fetchval(
            "SELECT status FROM exam WHERE exam_id = $1",
            exam_id,
        )

        archive_failed = isinstance(archive_result, BaseException)
        completed_failed = isinstance(completed_result, BaseException)

        # Exactly one racer wins; the other must be rejected against the
        # winner's committed state rather than silently overwriting it.
        assert archive_failed != completed_failed

        if archive_failed:
            assert isinstance(archive_result, HTTPException)
            assert archive_result.status_code == 409
            assert final_status == "completed"
        else:
            assert isinstance(completed_result, HTTPException)
            assert completed_result.status_code == 409
            assert final_status == "archived"
    finally:
        if not released:
            await blocker_transaction.rollback()
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        await _close_many((blocker, archive_db, completed_db, observer))


@pytest.mark.asyncio
async def test_concurrent_unarchive_requests_are_serialized(
    api_client,
    db_connection,
    instructor_user,
    offering_id,
):
    """Regression for the unarchive_exam race: the final UPDATE only filters
    on exam_id/created_by_user_id (no status condition), so two concurrent
    unarchive calls both pass the earlier "is it archived?" check read from
    the same stale snapshot. Without a row lock, both would succeed and both
    write an audit record instead of the second being rejected."""
    headers, exam_id = _seed_finalized_exam_with_questions(
        api_client,
        db_connection,
        instructor_user,
        offering_id,
        question_count=1,
    )
    archive_response = api_client.patch(
        f"/api/v1/exams/{exam_id}",
        headers=headers,
        json={"status": "archived"},
    )
    assert archive_response.status_code == 200, archive_response.text

    blocker, first_db, second_db, observer = await _connect_many(4)
    blocker_transaction = blocker.transaction()
    tasks = []
    released = False
    current_user = {"sub": str(instructor_user), "role": "instructor"}

    try:
        await blocker_transaction.start()
        await lock_exam_history(blocker, exam_id)

        first_task = asyncio.create_task(
            unarchive_exam(
                exam_id=exam_id,
                current_user=current_user,
                db=first_db,
            )
        )
        tasks.append(first_task)
        await _wait_until_lock_wait(observer, first_db.get_server_pid())

        second_task = asyncio.create_task(
            unarchive_exam(
                exam_id=exam_id,
                current_user=current_user,
                db=second_db,
            )
        )
        tasks.append(second_task)
        await _wait_until_lock_wait(observer, second_db.get_server_pid())

        assert not first_task.done()
        assert not second_task.done()

        await blocker_transaction.commit()
        released = True

        results = await asyncio.wait_for(
            asyncio.gather(first_task, second_task, return_exceptions=True),
            timeout=5.0,
        )

        successes = [result for result in results if not isinstance(result, BaseException)]
        failures = [result for result in results if isinstance(result, BaseException)]

        assert len(successes) == 1
        assert len(failures) == 1
        assert isinstance(failures[0], HTTPException)
        assert failures[0].status_code == 409
        assert failures[0].detail == "Only archived exams can be unarchived"

        final_status = await observer.fetchval(
            "SELECT status FROM exam WHERE exam_id = $1",
            exam_id,
        )
        audit_count = await observer.fetchval(
            """
            SELECT COUNT(*)
            FROM audit_log
            WHERE action = 'exam.unarchive'
              AND target_type = 'exam'
              AND target_id = $1
            """,
            exam_id,
        )

        assert final_status == "finalized"
        assert audit_count == 1
    finally:
        if not released:
            await blocker_transaction.rollback()
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        await _close_many((blocker, first_db, second_db, observer))


@pytest.mark.asyncio
async def test_concurrent_course_archive_and_bank_import_are_serialized(
    db_connection,
    instructor_user,
    offering_id,
):
    """Regression for the AIKEN import race: the course's archived-status
    check used to run once, before the file was read/parsed and well before
    the transaction that writes the bank/questions. A concurrent archive
    could land in that window and the import would still create a bank
    under an archived course. `verify_course_owner(..., for_update=True)`
    now re-checks under a row lock inside the same transaction as the
    write, so an archive and an import racing for the same course must
    serialize instead of both seeing a stale "active" snapshot."""
    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT course_id FROM course_offering WHERE offering_id = %s",
            (offering_id,),
        )
        course_id = cursor.fetchone()[0]

    aiken_content = b"What is 2+2?\nA. 3\nB. 4\nANSWER: B\n"
    current_user = {"sub": str(instructor_user), "role": "instructor"}

    blocker, archive_db, import_db, observer = await _connect_many(4)
    blocker_transaction = blocker.transaction()
    tasks = []
    released = False
    upload = UploadFile(file=BytesIO(aiken_content), filename="concurrent-import.txt")

    try:
        await blocker_transaction.start()
        await blocker.fetchrow(
            "SELECT status FROM course WHERE course_id = $1 FOR UPDATE",
            course_id,
        )

        archive_task = asyncio.create_task(
            archive_course(
                course_id=course_id,
                current_user=current_user,
                db=archive_db,
            )
        )
        tasks.append(archive_task)
        await _wait_until_lock_wait(observer, archive_db.get_server_pid())

        import_task = asyncio.create_task(
            import_question_bank(
                file=upload,
                course_id=course_id,
                bank_name="Concurrent Import Bank",
                difficulties="{}",
                offering_id=None,
                manual_format=None,
                current_user=current_user,
                db=import_db,
            )
        )
        tasks.append(import_task)
        await _wait_until_lock_wait(observer, import_db.get_server_pid())

        assert not archive_task.done()
        assert not import_task.done()

        await blocker_transaction.commit()
        released = True

        archive_result, import_result = await asyncio.wait_for(
            asyncio.gather(archive_task, import_task, return_exceptions=True),
            timeout=5.0,
        )

        # Nothing else can make archive_course itself fail here (the course
        # starts active and nothing but this test touches it), so only the
        # import's outcome depends on which side won the lock.
        assert not isinstance(archive_result, BaseException), archive_result

        final_status = await observer.fetchval(
            "SELECT status FROM course WHERE course_id = $1",
            course_id,
        )
        assert final_status == "archived"

        bank_row = await observer.fetchrow(
            "SELECT bank_id FROM question_bank WHERE course_id = $1 AND bank_name = $2",
            course_id,
            "Concurrent Import Bank",
        )

        if isinstance(import_result, BaseException):
            assert isinstance(import_result, HTTPException)
            assert import_result.status_code == 409
            assert bank_row is None, (
                "A bank must never be created under a course that is already "
                "archived at the time the import transaction commits"
            )
        else:
            # The import won the race and committed while the course was
            # still active; the archive then applies on top of it. That
            # ordering is legitimate, so the bank must exist.
            assert bank_row is not None
    finally:
        if not released:
            await blocker_transaction.rollback()
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        await upload.close()
        await _close_many((blocker, archive_db, import_db, observer))

"""
Behavioral coverage for worker/worker_app/tasks.py:generate_exam_variants(conn).

generate-variants/regenerate no longer do the work inline in the FastAPI
request handler (see backend/tests/test_variants.py) — they enqueue a row in
variant_generation_job and return 202. This module drives the worker side of
that flow: claiming a queued job with `FOR UPDATE SKIP LOCKED`, running the
real `app.services.variant_generation.generate_variants_for_exam` against a
fake asyncpg connection, and marking the job completed/failed.

worker/worker_app/tasks.py imports app.services.variant_generation and
app.services.audit_log via `from app.services... import ...` inside a
try/except ImportError, guarding against the worker container not having the
backend package mounted (in the real Docker deployment, docker-compose.yml
mounts ./backend/app to /app/app inside the worker container specifically so
this import resolves — see that file's worker service volumes). These tests
run from backend/tests, where `app` is already backend/app (imported by
other test modules in this suite), so that import resolves to the real
service code — letting us exercise genuine claim -> generate -> persist ->
complete/fail logic against a fake connection, without a real Postgres
instance.
"""

import importlib.util
import logging
import uuid
from datetime import datetime
from pathlib import Path

import pytest

_WORKER_TASKS_PATH = (
    Path(__file__).resolve().parents[2] / "worker" / "worker_app" / "tasks.py"
)


def _load_worker_tasks_module():
    if not _WORKER_TASKS_PATH.is_file():
        pytest.skip("worker source is not mounted in the backend test container")
    spec = importlib.util.spec_from_file_location(
        "worker_tasks_under_test", _WORKER_TASKS_PATH
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


def _question_rows(exam_question_id: int, option_labels=("A", "B")):
    return [
        {
            "exam_question_id": exam_question_id,
            "question_number": 1,
            "answer_option_id": 9000 + index,
            "default_label": label,
            "is_correct": index == 0,
        }
        for index, label in enumerate(option_labels)
    ]


class FakeWorkerConnection:
    """
    Minimal stand-in for asyncpg.Connection that answers every query
    generate_exam_variants (and the real generate_variants_for_exam it
    calls) issues, by pattern-matching on SQL text the same way
    backend/tests/test_variants.py's *_side_effect() helpers do.
    """

    def __init__(
        self,
        jobs,
        exams,
        questions_by_exam,
        variant_counts=None,
        reclaim_job_id_during_persist=None,
        raise_on_questions_fetch=None,
    ):
        # The real claim query also selects status/started_at (see
        # STUCK_PROCESSING_JOB_TIMEOUT_MINUTES reclaim logic) -- default
        # every fixture job to a freshly queued row unless a test overrides
        # it to simulate a stuck 'processing' job being reclaimed.
        self._queued_jobs = [
            {
                "status": "queued",
                "started_at": None,
                "attempt_count": 0,
                "max_attempts": 3,
                **job,
            }
            for job in jobs
        ]
        self._exams = exams
        self._questions_by_exam = questions_by_exam
        self._variant_counts = variant_counts or {}
        self._variant_seq = 0
        self.executed: list[tuple[str, tuple]] = []
        # When set, simulates another worker's stuck-job reclaim landing
        # partway through this attempt's persistence work -- see
        # test_stale_lease_is_not_committed_when_job_is_reclaimed_mid_run.
        self._reclaim_job_id_during_persist = reclaim_job_id_during_persist
        # When set, raised from fetch() the first time the questions query
        # runs -- simulates a transient (infrastructure) failure partway
        # through generation, e.g. a dropped DB connection mid-job.
        self._raise_on_questions_fetch = raise_on_questions_fetch
        # job_id -> the lease_token most recently stamped by a claim (see
        # execute()'s "SET status = 'processing' ... lease_token" branch
        # below). The completion-update fetchrow branch compares against
        # this, so a test can simulate "another worker reclaimed this job
        # and stamped a newer token" by driving a second claim for the same
        # job_id before the first attempt's completion update runs -- see
        # test_stale_lease_is_not_committed_when_job_is_reclaimed_mid_run.
        self._current_lease_token_by_job_id: dict[int, object] = {}

    def transaction(self):
        return _FakeTransaction()

    async def fetchrow(self, query, *args):
        if "FOR UPDATE SKIP LOCKED" in query:
            return self._queued_jobs.pop(0) if self._queued_jobs else None
        if "SELECT status, created_by_user_id FROM exam" in query:
            return self._exams.get(args[0])
        if "INSERT INTO variant_generation_session" in query:
            return {"generation_id": 1}
        if "dependency_type" in query:
            return None  # regeneration never blocked in these tests
        if "lease_token = $2" in query and (
            "status = 'completed'" in query
            or "status = 'failed'" in query
            or "status = 'queued'" in query
        ):
            # Covers the completion, failure (_mark_job_failed), and retry
            # (_schedule_retry_or_fail) updates -- all three share the same
            # "WHERE job_id = $1 AND lease_token = $2 ... RETURNING job_id"
            # shape, so a stale lease_token fails all three identically.
            job_id, lease_token = args[0], args[1]
            self.executed.append((query, args))
            if self._current_lease_token_by_job_id.get(job_id) != lease_token:
                return None
            return {"job_id": job_id}
        if "FOR UPDATE" in query:
            return {"exam_id": args[0]}  # lock_exam_history
        return None

    async def fetch(self, query, *args):
        if "FROM exam_question eq" in query:
            if self._raise_on_questions_fetch is not None:
                exc, self._raise_on_questions_fetch = self._raise_on_questions_fetch, None
                raise exc
            return self._questions_by_exam.get(args[0], [])
        if "INSERT INTO exam_variant" in query:
            if self._reclaim_job_id_during_persist is not None:
                # Another worker's stuck-job reclaim stamps a fresh
                # lease_token right as this attempt starts persisting --
                # exactly the race the completion update's lease check
                # guards against.
                self._current_lease_token_by_job_id[
                    self._reclaim_job_id_during_persist
                ] = uuid.uuid4()
            exam_id, _generation_id, labels = args
            rows = []
            for label in labels:
                self._variant_seq += 1
                rows.append(
                    {
                        "variant_id": self._variant_seq,
                        "exam_id": exam_id,
                        "variant_label": label,
                        "status": "generated",
                        "generated_at": datetime(2026, 6, 25, 12, 0, 0),
                    }
                )
            return rows
        if "INSERT INTO variant_question" in query:
            variant_id, exam_question_ids, _question_numbers = args
            return [
                {
                    "variant_question_id": variant_id * 100 + i,
                    "exam_question_id": exam_question_id,
                }
                for i, exam_question_id in enumerate(exam_question_ids)
            ]
        return []

    async def fetchval(self, query, *args):
        if "SELECT exam_title FROM exam" in query:
            return self._exams.get(args[0], {}).get("exam_title", "Untitled")
        if "SELECT COUNT(*) FROM exam_variant" in query:
            return self._variant_counts.get(args[0], 0)
        return None

    async def execute(self, query, *args):
        self.executed.append((query, args))
        if "SET status = 'processing'" in query and "lease_token = $2" in query:
            # Claim UPDATE now also takes lease_expires_at (a third arg) --
            # only job_id/lease_token matter for the fake's bookkeeping.
            job_id, lease_token = args[0], args[1]
            self._current_lease_token_by_job_id[job_id] = lease_token
        return "OK"


def _executed_queries(conn, needle):
    return [(q, a) for q, a in conn.executed if needle in q]


class TestGenerateExamVariantsWorkerTask:
    async def test_claims_processes_and_completes_a_queued_job(self):
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 1,
                    "exam_id": 10,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                }
            ],
            exams={
                10: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "Midterm",
                }
            },
            questions_by_exam={10: _question_rows(501)},
        )

        processed = await tasks.generate_exam_variants(conn)
        assert processed == 1  # lets pollers back off when nothing was claimed

        processing_updates = _executed_queries(conn, "status = 'processing'")
        assert len(processing_updates) == 1
        assert processing_updates[0][1][0] == 1  # job_id

        completed_updates = _executed_queries(conn, "status = 'completed'")
        assert len(completed_updates) == 1
        job_id, lease_token, result_json = completed_updates[0][1]
        assert job_id == 1
        assert lease_token == conn._current_lease_token_by_job_id[1]
        assert '"variant_label": "1"' in result_json
        assert '"exam_id": 10' in result_json

        audit_inserts = _executed_queries(conn, "INSERT INTO audit_log")
        assert len(audit_inserts) == 1
        audit_args = audit_inserts[0][1]
        # write_audit_log positional order: actor_user_id, actor_email, action, ...
        assert audit_args[2] == "exam.variants.generate"
        assert "count=1" in audit_args[7]

        # No more queued jobs — claim loop must stop instead of looping forever.
        assert conn._queued_jobs == []

    async def test_regenerate_job_records_previous_variant_count_in_audit_log(self):
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 2,
                    "exam_id": 20,
                    "requested_by_user_id": 3,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": True,
                }
            ],
            exams={
                20: {
                    "status": "ready",
                    "created_by_user_id": 3,
                    "exam_title": "Final",
                }
            },
            questions_by_exam={20: _question_rows(701)},
            variant_counts={20: 4},
        )

        await tasks.generate_exam_variants(conn)

        completed_updates = _executed_queries(conn, "status = 'completed'")
        assert len(completed_updates) == 1

        audit_inserts = _executed_queries(conn, "INSERT INTO audit_log")
        assert len(audit_inserts) == 1
        audit_args = audit_inserts[0][1]
        assert audit_args[2] == "exam.variants.regenerate"
        assert "previous_variant_count=4" in audit_args[7]
        assert "new_count=1" in audit_args[7]

        delete_calls = _executed_queries(conn, "DELETE FROM exam_variant")
        assert len(delete_calls) == 1

    async def test_marks_job_failed_without_stopping_the_drain_loop(self):
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 3,
                    "exam_id": 30,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                },
                {
                    "job_id": 4,
                    "exam_id": 10,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                },
            ],
            exams={
                30: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "No Questions Exam",
                },
                10: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "Midterm",
                },
            },
            questions_by_exam={30: [], 10: _question_rows(501)},
        )

        await tasks.generate_exam_variants(conn)

        failed_updates = _executed_queries(conn, "status = 'failed'")
        assert len(failed_updates) == 1
        failed_job_id, _lease_token, error_message = failed_updates[0][1]
        assert failed_job_id == 3
        assert "no questions" in error_message.lower()

        completed_updates = _executed_queries(conn, "status = 'completed'")
        assert len(completed_updates) == 1
        assert completed_updates[0][1][0] == 4

        # The failed job must not produce an audit log entry.
        audit_inserts = _executed_queries(conn, "INSERT INTO audit_log")
        assert len(audit_inserts) == 1

    async def test_no_queued_jobs_is_a_no_op(self):
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(jobs=[], exams={}, questions_by_exam={})

        await tasks.generate_exam_variants(conn)

        assert conn.executed == []

    async def test_shutdown_requested_stops_claiming_new_jobs(self):
        """
        Once shutdown_requested() returns True, the drain loop must stop
        claiming new jobs -- graceful shutdown should let a worker finish
        whatever it already has and stop picking up more, not keep draining
        the whole queue regardless of the shutdown signal.
        """
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 9,
                    "exam_id": 10,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                }
            ],
            exams={
                10: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "Midterm",
                }
            },
            questions_by_exam={10: _question_rows(501)},
        )

        processed = await tasks.generate_exam_variants(
            conn, shutdown_requested=lambda: True
        )

        assert processed == 0
        assert conn.executed == []
        assert conn._queued_jobs != []  # left for another worker/poll tick

    async def test_reclaims_and_completes_a_job_stuck_in_processing(self, caplog):
        """
        Regression test for the "worker crashes after claiming a job" gap:
        a job left at status='processing' (e.g. by a worker that died before
        marking it completed/failed) must still get drained by the next
        claim instead of sitting stuck forever, and the reclaim should be
        logged so it's visible in worker logs rather than happening silently.
        """
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 5,
                    "exam_id": 10,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                    "status": "processing",
                    "started_at": datetime(2026, 6, 25, 11, 0, 0),
                }
            ],
            exams={
                10: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "Midterm",
                }
            },
            questions_by_exam={10: _question_rows(501)},
        )

        with caplog.at_level(logging.WARNING):
            await tasks.generate_exam_variants(conn)

        completed_updates = _executed_queries(conn, "status = 'completed'")
        assert len(completed_updates) == 1
        assert completed_updates[0][1][0] == 5

        assert any(
            "Reclaiming" in record.message and "5" in record.message
            for record in caplog.records
        ), "reclaiming a stuck 'processing' job must be logged"

    async def test_stale_lease_is_not_committed_when_job_is_reclaimed_mid_run(
        self, caplog
    ):
        """
        Regression test for the "long-running job reclaimed while still
        legitimately alive" gap named in the review: STUCK_PROCESSING_JOB_
        TIMEOUT_MINUTES firing does not always mean the original worker
        crashed -- it might just be slower than the timeout. If another
        worker reclaims the job in that window and starts a second,
        concurrent attempt, this (now-stale) worker's completion update
        must not take effect: no duplicate 'completed' status with this
        worker's variants, and no audit log entry for work nobody should
        treat as authoritative.
        """
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 6,
                    "exam_id": 10,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                }
            ],
            exams={
                10: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "Midterm",
                }
            },
            questions_by_exam={10: _question_rows(501)},
            reclaim_job_id_during_persist=6,
        )

        with caplog.at_level(logging.WARNING):
            await tasks.generate_exam_variants(conn)

        # The completion update was attempted (and recorded -- the fake
        # logs every fetchrow call matching this pattern regardless of
        # outcome) but the lease_token it used no longer matches the one
        # the simulated reclaim stamped, so it must not have taken effect.
        completed_updates = _executed_queries(conn, "status = 'completed'")
        assert len(completed_updates) == 1
        _job_id, attempted_lease_token, _result_json = completed_updates[0][1]
        assert attempted_lease_token != conn._current_lease_token_by_job_id[6]

        # This worker did not encounter a real failure -- it lost a race.
        # The job must not be marked 'failed' either, which would clobber
        # whatever the reclaiming worker eventually sets.
        assert _executed_queries(conn, "status = 'failed'") == []

        # No audit log entry for work that was never actually committed.
        assert _executed_queries(conn, "INSERT INTO audit_log") == []

        assert any(
            "reclaimed by another worker" in record.message and "6" in record.message
            for record in caplog.records
        ), "losing the lease race must be logged, not silently swallowed"

    async def test_transient_failure_is_rescheduled_for_retry_not_failed(self, caplog):
        """
        A transient (infrastructure) error -- e.g. a dropped DB connection
        mid-job -- should not permanently fail the job on the first
        attempt. It goes back to 'queued' with next_attempt_at set after a
        backoff delay, so the next poll tick (from this worker or another)
        picks it up again instead of losing the request outright.
        """
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 7,
                    "exam_id": 10,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                }
            ],
            exams={
                10: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "Midterm",
                }
            },
            questions_by_exam={10: _question_rows(501)},
            raise_on_questions_fetch=ConnectionResetError("connection lost"),
        )

        with caplog.at_level(logging.WARNING):
            await tasks.generate_exam_variants(conn)

        retry_updates = _executed_queries(conn, "status = 'queued'")
        assert len(retry_updates) == 1
        job_id, _lease_token, delay_seconds, error_message = retry_updates[0][1]
        assert job_id == 7
        assert delay_seconds > 0
        assert "connection lost" in error_message

        # Must not also be marked failed -- retry and fail are exclusive.
        assert _executed_queries(conn, "status = 'failed'") == []
        assert any(
            "retrying in" in record.message for record in caplog.records
        ), "a transient failure must be logged as a scheduled retry"

    async def test_transient_failure_exhausting_max_attempts_marks_failed(
        self, caplog
    ):
        """
        A job must not retry forever: once attempt_count reaches
        max_attempts, a transient failure marks it 'failed' (with the
        attempt budget noted in error_message) instead of scheduling yet
        another retry, so one persistently-broken job can't monopolize the
        queue.
        """
        tasks = _load_worker_tasks_module()

        conn = FakeWorkerConnection(
            jobs=[
                {
                    "job_id": 8,
                    "exam_id": 10,
                    "requested_by_user_id": 2,
                    "count": 1,
                    "strategy": "both",
                    "replace_existing": False,
                    # This attempt (the claim increments it) reaches
                    # max_attempts, so it must be the last one.
                    "attempt_count": 1,
                    "max_attempts": 2,
                }
            ],
            exams={
                10: {
                    "status": "ready",
                    "created_by_user_id": 2,
                    "exam_title": "Midterm",
                }
            },
            questions_by_exam={10: _question_rows(501)},
            raise_on_questions_fetch=ConnectionResetError("connection lost"),
        )

        with caplog.at_level(logging.WARNING):
            await tasks.generate_exam_variants(conn)

        failed_updates = _executed_queries(conn, "status = 'failed'")
        assert len(failed_updates) == 1
        job_id, _lease_token, error_message = failed_updates[0][1]
        assert job_id == 8
        assert "Max attempts (2) exceeded" in error_message

        assert _executed_queries(conn, "status = 'queued'") == []
        assert any("exhausted" in record.message for record in caplog.records)

    async def test_missing_backend_package_logs_loudly_instead_of_silent_return(
        self, monkeypatch, caplog
    ):
        """
        Regression test for the deployment bug where the worker container
        didn't have backend/app mounted: generate_exam_variants used to hit
        the ImportError branch on every poll tick and return with zero log
        output, so queued jobs sat at 'queued' forever with no signal
        anywhere. Simulate that ImportError here (rather than actually
        unmounting the package) and assert it's now logged as an error.
        """
        import sys

        tasks = _load_worker_tasks_module()

        # Inserting None for a module in sys.modules is the standard way to
        # force `from <module> import X` to raise ImportError without
        # actually removing the real package other tests in this suite need.
        monkeypatch.setitem(sys.modules, "app.services.variant_generation", None)

        conn = FakeWorkerConnection(jobs=[], exams={}, questions_by_exam={})

        with caplog.at_level(logging.ERROR):
            await tasks.generate_exam_variants(conn)

        assert any(
            "Cannot import" in record.message and record.levelno == logging.ERROR
            for record in caplog.records
        ), "ImportError branch must log an error, not fail silently"

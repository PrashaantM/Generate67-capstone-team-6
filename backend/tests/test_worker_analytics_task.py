"""
Behavioral coverage for worker/worker_app/tasks.py:compute_analytics(conn).

results.py enqueues a row in analytics_refresh_queue after a successful
results upload (see that router's INSERT INTO analytics_refresh_queue call)
instead of leaving analysis.py::get_exam_summary to recompute the summary
from scratch on every dashboard view. This module drives the worker side of
that flow: claiming a queued exam_id with `FOR UPDATE SKIP LOCKED`, running
the real `app.services.exam_analytics.compute_exam_summary` against a fake
asyncpg connection, and upserting the result into exam_analytics_cache.

Same import-boundary story as test_worker_variant_generation_task.py: these
tests run from backend/tests, where `app` already resolves to backend/app,
letting the real service code run against a fake connection without a real
Postgres instance.
"""

import importlib.util
import json
import logging
from pathlib import Path

import pytest

_WORKER_TASKS_PATH = (
    Path(__file__).resolve().parents[2] / "worker" / "worker_app" / "tasks.py"
)


def _load_worker_tasks_module():
    if not _WORKER_TASKS_PATH.is_file():
        pytest.skip("worker source is not mounted in the backend test container")
    spec = importlib.util.spec_from_file_location(
        "worker_analytics_tasks_under_test", _WORKER_TASKS_PATH
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class _FakeTransaction:
    """
    Simulates just enough of asyncpg's transaction rollback semantics for
    compute_analytics' tests: on a clean exit, whatever happened inside
    (the claim pop, any executed statements) stays; on an exception, both
    are rolled back to how they looked at __aenter__, then the exception is
    left to propagate (matching real ROLLBACK-then-reraise behavior).
    """

    def __init__(self, conn):
        self._conn = conn

    async def __aenter__(self):
        self._queue_snapshot = list(self._conn._queued_exam_ids)
        self._executed_snapshot = len(self._conn.executed)
        return self

    async def __aexit__(self, exc_type, exc, tb):
        if exc_type is not None:
            self._conn._queued_exam_ids = self._queue_snapshot
            del self._conn.executed[self._executed_snapshot :]
        return False


class FakeAnalyticsConnection:
    """
    Minimal stand-in for asyncpg.Connection that answers every query
    compute_analytics (and the real compute_exam_summary it calls) issues.
    """

    def __init__(self, queued_exam_ids, score_rows=None, question_rows=None):
        self._queued_exam_ids = list(queued_exam_ids)
        self._score_rows = score_rows or []
        self._question_rows = question_rows or []
        self.executed: list[tuple[str, tuple]] = []

    def transaction(self):
        return _FakeTransaction(self)

    async def fetchrow(self, query, *args):
        if "FOR UPDATE SKIP LOCKED" in query:
            excluded = set(args[0]) if args and args[0] else set()
            for index, exam_id in enumerate(self._queued_exam_ids):
                if exam_id not in excluded:
                    return {"exam_id": self._queued_exam_ids.pop(index)}
            return None
        return None

    async def fetch(self, query, *args):
        if "student_question_response sqr" in query:
            return self._question_rows
        if "ser.variant_id" in query:
            return self._score_rows
        if "generated_at" in query:
            return []
        return []

    async def execute(self, query, *args):
        self.executed.append((query, args))
        return "OK"


def _executed_queries(conn, needle):
    return [(q, a) for q, a in conn.executed if needle in q]


class TestComputeAnalyticsWorkerTask:
    async def test_claims_and_caches_a_queued_exam(self):
        tasks = _load_worker_tasks_module()

        conn = FakeAnalyticsConnection(
            queued_exam_ids=[10],
            score_rows=[
                {"variant_id": 1, "variant_label": "1", "percentage": 80.0},
            ],
        )

        await tasks.compute_analytics(conn)

        upserts = _executed_queries(conn, "INSERT INTO exam_analytics_cache")
        assert len(upserts) == 1
        exam_id, summary_json = upserts[0][1]
        assert exam_id == 10
        summary = json.loads(summary_json)
        assert summary["exam_id"] == 10
        assert summary["student_count"] == 1
        assert summary["average_percentage"] == 80.0

        # No more queued exams -- claim loop must stop instead of looping forever.
        assert conn._queued_exam_ids == []

    async def test_drains_multiple_queued_exams(self):
        tasks = _load_worker_tasks_module()

        conn = FakeAnalyticsConnection(queued_exam_ids=[10, 20])

        await tasks.compute_analytics(conn)

        upserts = _executed_queries(conn, "INSERT INTO exam_analytics_cache")
        assert {call_args[0] for _, call_args in upserts} == {10, 20}

    async def test_no_queued_exams_is_a_no_op(self):
        tasks = _load_worker_tasks_module()

        conn = FakeAnalyticsConnection(queued_exam_ids=[])

        await tasks.compute_analytics(conn)

        assert conn.executed == []

    async def test_missing_backend_package_logs_loudly_instead_of_silent_return(
        self, monkeypatch, caplog
    ):
        import sys

        tasks = _load_worker_tasks_module()

        monkeypatch.setitem(sys.modules, "app.services.exam_analytics", None)

        conn = FakeAnalyticsConnection(queued_exam_ids=[])

        with caplog.at_level(logging.ERROR):
            await tasks.compute_analytics(conn)

        assert any(
            "Cannot import" in record.message and record.levelno == logging.ERROR
            for record in caplog.records
        ), "ImportError branch must log an error, not fail silently"

    async def test_failed_refresh_rolls_back_the_claim_instead_of_losing_it(
        self, monkeypatch, caplog
    ):
        """
        A failure between claiming a row and finishing its cache upsert
        (compute_exam_summary raising here) must roll back the
        DELETE FROM analytics_refresh_queue claim along with it, so the
        exam is retried on the next poll tick instead of the refresh
        request silently disappearing with the stale cache left in place.
        """
        tasks = _load_worker_tasks_module()

        import app.services.exam_analytics as exam_analytics_module

        async def _boom(db, exam_id, variant_id=None):
            raise RuntimeError("boom")

        monkeypatch.setattr(exam_analytics_module, "compute_exam_summary", _boom)

        conn = FakeAnalyticsConnection(queued_exam_ids=[10])

        with caplog.at_level(logging.ERROR):
            await tasks.compute_analytics(conn)

        # Rolled back -- exam 10 is still queued, not lost.
        assert conn._queued_exam_ids == [10]
        # Nothing was (partially) written to the cache.
        assert conn.executed == []
        assert any(
            "analytics refresh for exam 10 failed" in record.message
            for record in caplog.records
        )

    async def test_failed_exam_does_not_spin_reclaiming_itself(self, monkeypatch):
        """
        Once a claim is rolled back, that exam_id is back at the front of
        the queue. compute_analytics must not loop straight back into
        reclaiming (and re-failing on) the same row forever -- it should
        stop draining for this call and let the next poll tick retry, so a
        single persistently-broken exam can't spin the worker in a tight
        claim-fail-rollback loop.
        """
        tasks = _load_worker_tasks_module()

        import app.services.exam_analytics as exam_analytics_module

        call_count = 0

        async def _always_boom(db, exam_id, variant_id=None):
            nonlocal call_count
            call_count += 1
            raise RuntimeError("boom")

        monkeypatch.setattr(
            exam_analytics_module, "compute_exam_summary", _always_boom
        )

        conn = FakeAnalyticsConnection(queued_exam_ids=[10])

        await tasks.compute_analytics(conn)

        assert call_count == 1
        assert conn._queued_exam_ids == [10]

    async def test_one_failed_exam_does_not_block_other_queued_exams(
        self, monkeypatch
    ):
        """
        A failure on one exam must not starve every other exam behind it in
        the queue: the failing exam_id is excluded from further claims for
        the rest of this call (see the no-tight-loop test above), so a
        different, healthy exam later in the queue still gets refreshed in
        the same drain instead of waiting on a fix for the broken one.
        """
        tasks = _load_worker_tasks_module()

        import app.services.exam_analytics as exam_analytics_module

        real_compute = exam_analytics_module.compute_exam_summary

        async def _fail_only_for_ten(db, exam_id, variant_id=None):
            if exam_id == 10:
                raise RuntimeError("boom")
            return await real_compute(db, exam_id, variant_id)

        monkeypatch.setattr(
            exam_analytics_module, "compute_exam_summary", _fail_only_for_ten
        )

        conn = FakeAnalyticsConnection(queued_exam_ids=[10, 20])

        await tasks.compute_analytics(conn)

        # Exam 10's claim was rolled back -- still queued for the next tick.
        assert conn._queued_exam_ids == [10]
        # Exam 20 was not starved by exam 10's failure.
        upserts = _executed_queries(conn, "INSERT INTO exam_analytics_cache")
        assert {call_args[0] for _, call_args in upserts} == {20}

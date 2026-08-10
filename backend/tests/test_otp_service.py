"""
Unit tests for app.services.otp.verify_and_lock_otp against a fake db, no
Postgres required.

Covers the extra_valid predicate specifically: its type hint promises
support for an async callable (bool | Awaitable[bool]), but the check must
actually await it rather than treating the returned coroutine object as
truthy (which it always is).
"""

import asyncio
from datetime import datetime, timedelta, timezone

from app.services.otp import hash_otp_code, verify_and_lock_otp


def _utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class _FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


class _FakeDb:
    def __init__(self, row):
        self._row = row
        self.executed = []

    def transaction(self):
        return _FakeTransaction()

    async def fetchrow(self, query, *args):
        return self._row

    async def execute(self, query, *args):
        self.executed.append((query, args))


def _make_row(**overrides):
    row = {
        "token_id": 1,
        "token_hash": hash_otp_code("123456"),
        "expires_at": _utcnow() + timedelta(minutes=15),
        "used_at": None,
        "attempt_count": 0,
        "user_id": 42,
        "role": "instructor",
        "is_active": True,
        "activated_at": None,
    }
    row.update(overrides)
    return row


def _run(coro):
    return asyncio.run(coro)


def test_sync_extra_valid_true_allows_match():
    db = _FakeDb(_make_row())

    row, otp_matches = _run(
        verify_and_lock_otp(
            db,
            table="password_reset_token",
            email="instructor@example.com",
            otp_code="123456",
            now=_utcnow(),
            extra_valid=lambda row: row["role"] == "instructor",
        )
    )

    assert otp_matches is True
    assert row["user_id"] == 42


def test_sync_extra_valid_false_rejects_match():
    db = _FakeDb(_make_row())

    _, otp_matches = _run(
        verify_and_lock_otp(
            db,
            table="password_reset_token",
            email="instructor@example.com",
            otp_code="123456",
            now=_utcnow(),
            extra_valid=lambda row: row["role"] == "admin",
        )
    )

    assert otp_matches is False


def test_async_extra_valid_true_is_awaited_and_allows_match():
    db = _FakeDb(_make_row())

    async def extra_valid(row):
        return row["role"] == "instructor"

    _, otp_matches = _run(
        verify_and_lock_otp(
            db,
            table="password_reset_token",
            email="instructor@example.com",
            otp_code="123456",
            now=_utcnow(),
            extra_valid=extra_valid,
        )
    )

    assert otp_matches is True


def test_async_extra_valid_false_is_awaited_and_rejects_match():
    db = _FakeDb(_make_row())

    async def extra_valid(row):
        return False

    _, otp_matches = _run(
        verify_and_lock_otp(
            db,
            table="password_reset_token",
            email="instructor@example.com",
            otp_code="123456",
            now=_utcnow(),
            extra_valid=extra_valid,
        )
    )

    # Before the fix, the coroutine object returned by this async predicate
    # was never awaited and was always truthy, silently bypassing the check.
    assert otp_matches is False

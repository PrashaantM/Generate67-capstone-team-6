"""
Multi-user safety and scale checks for admin audit logs (UR1.3 / FR1.4).

Covers:
  - Many accounts logging in and appearing under time + action filters
  - Concurrent login bursts still produce one success audit row per account
  - Pagination stability when scanning a large recent-login window
  - Actor-email isolation (no cross-user leakage)
  - Admin-only access under load
  - Limit bounds (max 200) and combined filters remaining consistent
"""

from __future__ import annotations

import os
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from jose import jwt

from app.main import app
from app.security.passwords import hash_password

PASSWORD = "password123"
USER_COUNT = 25
CONCURRENT_COUNT = 12


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def _admin_headers(db_cursor) -> dict:
    db_cursor.execute('SELECT user_id FROM "user" WHERE email = %s', ("admin@example.com",))
    admin_id = db_cursor.fetchone()[0]
    token = jwt.encode(
        {"sub": str(admin_id), "role": "admin"},
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _insert_activated_instructor(db_cursor, email: str) -> None:
    db_cursor.execute(
        """
        INSERT INTO "user"
            (first_name, last_name, email, password_hash, role, is_active, activated_at)
        VALUES (%s, %s, %s, %s, 'instructor', TRUE, CURRENT_TIMESTAMP)
        """,
        ("Stress", "User", email, hash_password(PASSWORD)),
    )
    db_cursor.connection.commit()


def _cleanup_users(db_cursor, emails: list[str]) -> None:
    """Remove generated users and their audit rows.

    audit_log.actor_user_id is ON DELETE SET NULL, so deleting users alone
    leaves actor_email rows behind and pollutes shared DBs / pagination checks.
    """
    if not emails:
        return
    db_cursor.execute(
        "DELETE FROM audit_log WHERE actor_email = ANY(%s)",
        (list(emails),),
    )
    for email in emails:
        db_cursor.execute('DELETE FROM "user" WHERE email = %s', (email,))
    db_cursor.connection.commit()


def _login(client: TestClient, email: str):
    return client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": PASSWORD},
    )


def _collect_login_emails(client: TestClient, headers: dict, *, created_after: str) -> set[str]:
    emails: set[str] = set()
    offset = 0
    limit = 200
    while True:
        response = client.get(
            "/api/v1/admin/audit-logs",
            params={
                "action": "auth.login.success",
                "success": True,
                "created_after": created_after,
                "limit": limit,
                "offset": offset,
            },
            headers=headers,
        )
        assert response.status_code == 200
        body = response.json()
        page = body["logs"]
        emails.update(log["actor_email"] for log in page if log.get("actor_email"))
        offset += limit
        if offset >= body["total"] or not page:
            break
    return emails


def test_many_users_login_events_appear_in_time_filtered_audit(client, db_cursor):
    suffix = uuid4().hex[:10]
    emails = [f"stress-login-{i}-{suffix}@example.com" for i in range(USER_COUNT)]
    window_start = datetime.now(timezone.utc) - timedelta(minutes=2)

    try:
        for email in emails:
            _insert_activated_instructor(db_cursor, email)

        for email in emails:
            response = _login(client, email)
            assert response.status_code == 200, (email, response.json())

        headers = _admin_headers(db_cursor)
        found = _collect_login_emails(
            client,
            headers,
            created_after=window_start.isoformat(),
        )
        missing = set(emails) - found
        assert not missing, f"missing login audits for: {sorted(missing)[:5]}"
    finally:
        _cleanup_users(db_cursor, emails)


def test_concurrent_logins_write_one_success_audit_per_user(client, db_cursor):
    suffix = uuid4().hex[:10]
    emails = [f"stress-concurrent-{i}-{suffix}@example.com" for i in range(CONCURRENT_COUNT)]
    window_start = datetime.now(timezone.utc) - timedelta(minutes=2)

    try:
        for email in emails:
            _insert_activated_instructor(db_cursor, email)

        with ThreadPoolExecutor(max_workers=CONCURRENT_COUNT) as pool:
            futures = {pool.submit(_login, client, email): email for email in emails}
            for future in as_completed(futures):
                email = futures[future]
                response = future.result()
                assert response.status_code == 200, (email, response.json())

        headers = _admin_headers(db_cursor)
        response = client.get(
            "/api/v1/admin/audit-logs",
            params={
                "action": "auth.login.success",
                "success": True,
                "created_after": window_start.isoformat(),
                "limit": 200,
            },
            headers=headers,
        )
        assert response.status_code == 200
        logs = response.json()["logs"]
        by_email = {}
        for log in logs:
            email = log.get("actor_email")
            if email in emails:
                by_email.setdefault(email, 0)
                by_email[email] += 1

        assert set(by_email) == set(emails)
        assert all(count == 1 for count in by_email.values()), by_email
    finally:
        _cleanup_users(db_cursor, emails)


def test_actor_email_filter_does_not_leak_other_users(client, db_cursor):
    suffix = uuid4().hex[:10]
    emails = [f"stress-isolate-{i}-{suffix}@example.com" for i in range(8)]

    try:
        for email in emails:
            _insert_activated_instructor(db_cursor, email)
            assert _login(client, email).status_code == 200

        target = emails[3]
        headers = _admin_headers(db_cursor)
        response = client.get(
            "/api/v1/admin/audit-logs",
            params={
                "action": "auth.login.success",
                "actor_email": target,
                "limit": 50,
            },
            headers=headers,
        )
        assert response.status_code == 200
        logs = response.json()["logs"]
        assert logs
        assert all(log.get("actor_email") == target for log in logs)
        leaked = [e for e in emails if e != target and any(log.get("actor_email") == e for log in logs)]
        assert not leaked
    finally:
        _cleanup_users(db_cursor, emails)


def test_audit_pagination_is_stable_across_large_recent_window(client, db_cursor):
    suffix = uuid4().hex[:10]
    emails = [f"stress-page-{i}-{suffix}@example.com" for i in range(18)]
    window_start = datetime.now(timezone.utc) - timedelta(minutes=2)

    try:
        for email in emails:
            _insert_activated_instructor(db_cursor, email)
            assert _login(client, email).status_code == 200

        headers = _admin_headers(db_cursor)
        page_size = 5
        seen_ids: list[int] = []
        offset = 0
        total = None

        while True:
            response = client.get(
                "/api/v1/admin/audit-logs",
                params={
                    "action": "auth.login.success",
                    "created_after": window_start.isoformat(),
                    "limit": page_size,
                    "offset": offset,
                },
                headers=headers,
            )
            assert response.status_code == 200
            body = response.json()
            if total is None:
                total = body["total"]
            else:
                assert body["total"] == total

            page_ids = [log["audit_id"] for log in body["logs"]]
            assert len(page_ids) == len(set(page_ids))
            overlap = set(page_ids) & set(seen_ids)
            assert not overlap, f"duplicate audit_ids across pages: {overlap}"
            seen_ids.extend(page_ids)

            offset += page_size
            if offset >= total or not page_ids:
                break

        assert len(seen_ids) == total
        assert set(emails).issubset(
            {
                log["actor_email"]
                for log in client.get(
                    "/api/v1/admin/audit-logs",
                    params={
                        "action": "auth.login.success",
                        "created_after": window_start.isoformat(),
                        "limit": 200,
                    },
                    headers=headers,
                ).json()["logs"]
                if log.get("actor_email")
            }
        )
    finally:
        _cleanup_users(db_cursor, emails)


def test_audit_limit_is_capped_at_200_under_load(client, db_cursor):
    headers = _admin_headers(db_cursor)
    response = client.get(
        "/api/v1/admin/audit-logs",
        params={"limit": 5000},
        headers=headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["limit"] == 200
    assert body["count"] <= 200
    assert len(body["logs"]) <= 200


def test_combined_filters_remain_consistent_for_many_accounts(client, db_cursor):
    suffix = uuid4().hex[:10]
    success_emails = [f"stress-ok-{i}-{suffix}@example.com" for i in range(10)]
    fail_email = f"stress-fail-{suffix}@example.com"
    window_start = datetime.now(timezone.utc) - timedelta(minutes=2)

    try:
        for email in success_emails:
            _insert_activated_instructor(db_cursor, email)
            assert _login(client, email).status_code == 200

        _insert_activated_instructor(db_cursor, fail_email)
        bad = client.post(
            "/api/v1/auth/login",
            json={"email": fail_email, "password": "definitely-wrong"},
        )
        assert bad.status_code == 401

        headers = _admin_headers(db_cursor)
        success = client.get(
            "/api/v1/admin/audit-logs",
            params={
                "action": "auth.login.success",
                "success": True,
                "created_after": window_start.isoformat(),
                "limit": 200,
            },
            headers=headers,
        )
        assert success.status_code == 200
        success_set = {
            log["actor_email"]
            for log in success.json()["logs"]
            if log.get("actor_email") in success_emails
        }
        assert success_set == set(success_emails)
        assert all(log["success"] is True for log in success.json()["logs"])

        failures = client.get(
            "/api/v1/admin/audit-logs",
            params={
                "action": "auth.login.failure",
                "success": False,
                "actor_email": fail_email,
                "created_after": window_start.isoformat(),
                "limit": 50,
            },
            headers=headers,
        )
        assert failures.status_code == 200
        fail_logs = failures.json()["logs"]
        assert fail_logs
        assert all(log["actor_email"] == fail_email for log in fail_logs)
        assert all(log["success"] is False for log in fail_logs)
        assert all(log["action"] == "auth.login.failure" for log in fail_logs)
    finally:
        _cleanup_users(db_cursor, [*success_emails, fail_email])


def test_instructors_cannot_access_audit_logs_even_after_login_burst(client, db_cursor):
    suffix = uuid4().hex[:10]
    emails = [f"stress-rbac-{i}-{suffix}@example.com" for i in range(5)]

    try:
        tokens = []
        for email in emails:
            _insert_activated_instructor(db_cursor, email)
            login = _login(client, email)
            assert login.status_code == 200
            tokens.append(login.json()["access_token"])

        for token in tokens:
            response = client.get(
                "/api/v1/admin/audit-logs",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert response.status_code == 403
    finally:
        _cleanup_users(db_cursor, emails)


def test_future_created_after_excludes_just_completed_burst(client, db_cursor):
    suffix = uuid4().hex[:10]
    emails = [f"stress-future-{i}-{suffix}@example.com" for i in range(6)]

    try:
        for email in emails:
            _insert_activated_instructor(db_cursor, email)
            assert _login(client, email).status_code == 200

        future = datetime.now(timezone.utc) + timedelta(minutes=5)
        headers = _admin_headers(db_cursor)
        response = client.get(
            "/api/v1/admin/audit-logs",
            params={
                "action": "auth.login.success",
                "created_after": future.isoformat(),
                "limit": 200,
            },
            headers=headers,
        )
        assert response.status_code == 200
        leaked = [
            log["actor_email"]
            for log in response.json()["logs"]
            if log.get("actor_email") in emails
        ]
        assert not leaked
        assert response.json()["total"] == 0 or not leaked
    finally:
        _cleanup_users(db_cursor, emails)

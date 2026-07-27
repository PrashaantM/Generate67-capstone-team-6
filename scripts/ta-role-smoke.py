"""
API + limited HTML smoke crawl for god-admin / admin / instructor / TA workflows.

Runs against local Docker stack:
  API  http://localhost:8000
  UI   http://localhost:5173
  Mail http://localhost:8025

Usage:
  python3 scripts/ta-role-smoke.py
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from typing import Any

API = "http://localhost:8000/api/v1"
UI = "http://localhost:5173"
MAILPIT = "http://localhost:8025/api/v1"


class Fail(Exception):
    pass


def _request(
    method: str,
    url: str,
    *,
    token: str | None = None,
    body: dict | None = None,
    expect: int | tuple[int, ...] = 200,
) -> Any:
    data = None
    headers = {"Accept": "application/json"}
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            status = resp.status
            raw = resp.read().decode() or "null"
            payload = json.loads(raw) if raw != "null" else None
    except urllib.error.HTTPError as exc:
        status = exc.code
        raw = exc.read().decode()
        try:
            payload = json.loads(raw) if raw else {"detail": raw}
        except json.JSONDecodeError:
            payload = {"detail": raw}
    allowed = expect if isinstance(expect, tuple) else (expect,)
    if status not in allowed:
        raise Fail(f"{method} {url} -> {status}, expected {allowed}; body={payload!r}")
    return payload


def login(email: str, password: str = "password123") -> dict:
    return _request(
        "POST",
        f"{API}/auth/login",
        body={"email": email, "password": password},
        expect=200,
    )


def check(label: str, ok: bool, detail: str = "") -> None:
    mark = "PASS" if ok else "FAIL"
    print(f"[{mark}] {label}" + (f" — {detail}" if detail else ""))
    if not ok:
        raise Fail(label)


def main() -> int:
    print("=== TA role localhost smoke ===")

    # UI reachable
    try:
        with urllib.request.urlopen(UI, timeout=10) as resp:
            check("frontend reachable", resp.status == 200)
    except Exception as exc:  # noqa: BLE001
        raise Fail(f"frontend not reachable at {UI}: {exc}") from exc

    admin = login("admin@example.com")
    check("admin login", admin["role"] == "admin", admin["user"]["email"])
    check("god admin flag", admin["user"].get("is_god_admin") is True)
    admin_token = admin["access_token"]

    instructor = login("instructor@example.com")
    check("instructor login", instructor["role"] == "instructor")
    instructor_token = instructor["access_token"]

    # God/admin path: admin can list instructors; cannot invite TA on a course
    users = _request("GET", f"{API}/admin/users", token=admin_token)
    check("admin list instructors", isinstance(users, list) and len(users) >= 1)

    courses = _request("GET", f"{API}/courses", token=instructor_token)
    check("instructor list courses", isinstance(courses, list) and len(courses) >= 1)
    course_id = courses[0]["course_id"]

    # Admin blocked from instructor-only TA invite
    _request(
        "POST",
        f"{API}/courses/{course_id}/ta-invites",
        token=admin_token,
        body={
            "first_name": "Blocked",
            "last_name": "Admin",
            "email": "blocked.admin.ta@example.com",
        },
        expect=403,
    )
    check("admin cannot invite TA", True)

    # Attach existing seeded TA (activated) to course
    seeded = _request(
        "POST",
        f"{API}/courses/{course_id}/ta-invites",
        token=instructor_token,
        body={
            "first_name": "Teaching",
            "last_name": "Assistant",
            "email": "ta@example.com",
        },
        expect=(201, 409),
    )
    if isinstance(seeded, dict) and seeded.get("role") == "ta":
        check("instructor invites/attaches seeded TA", True, f"user_id={seeded.get('user_id')}")
    else:
        check("seeded TA already on course (409 ok)", True, str(seeded))

    # Invite a brand-new TA (activation email path)
    new_email = "ta.smoke.new@example.com"
    invited = _request(
        "POST",
        f"{API}/courses/{course_id}/ta-invites",
        token=instructor_token,
        body={
            "first_name": "Smoke",
            "last_name": "TA",
            "email": new_email,
            "department": "COSC",
        },
        expect=(201, 409),
    )
    if isinstance(invited, dict) and invited.get("role") == "ta":
        check(
            "instructor invites new TA",
            True,
            f"activation_email_sent={invited.get('activation_email_sent')}",
        )
    else:
        check("new TA invite already exists (409 ok)", True)

    # New TA cannot login until activation
    _request(
        "POST",
        f"{API}/auth/login",
        body={"email": new_email, "password": "password123"},
        expect=(401, 403),
    )
    check("pending TA cannot login before activation", True)

    # Seeded activated TA can login
    ta = login("ta@example.com")
    check("activated TA login", ta["role"] == "ta")
    ta_token = ta["access_token"]

    ta_courses = _request("GET", f"{API}/courses", token=ta_token)
    check("TA can list assigned courses", any(c["course_id"] == course_id for c in ta_courses))

    _request("GET", f"{API}/courses/{course_id}", token=ta_token, expect=200)
    check("TA can view course detail", True)

    _request(
        "POST",
        f"{API}/courses",
        token=ta_token,
        body={"course_name": "Nope", "course_code": "NOPE999"},
        expect=403,
    )
    check("TA cannot create course", True)

    _request(
        "POST",
        f"{API}/courses/{course_id}/ta-invites",
        token=ta_token,
        body={"first_name": "X", "last_name": "Y", "email": "x.y.ta@example.com"},
        expect=403,
    )
    check("TA cannot invite another TA", True)

    _request("GET", f"{API}/banks/{course_id}", token=ta_token, expect=403)
    check("TA cannot access question banks", True)

    exams = _request("GET", f"{API}/exams", token=ta_token, expect=200)
    check("TA can list exams", isinstance(exams, list))

    _request(
        "POST",
        f"{API}/exams",
        token=ta_token,
        body={
            "offering_id": 1,
            "exam_title": "TA should not create",
            "exam_date": "2026-08-01",
            "start_time": "09:00:00",
            "duration_minutes": 60,
            "total_marks": 100,
        },
        expect=(403, 404, 422),
    )
    check("TA cannot create exam (blocked)", True)

    # Admin UI pages forbidden to TA
    _request("GET", f"{API}/admin/users", token=ta_token, expect=403)
    check("TA cannot access admin APIs", True)

    # Instructor2 (non-owner) should not invite if not owner — best-effort if course owned by instructor1
    instructor2 = login("instructor2@example.com")
    _request(
        "POST",
        f"{API}/courses/{course_id}/ta-invites",
        token=instructor2["access_token"],
        body={
            "first_name": "No",
            "last_name": "Owner",
            "email": "no.owner.ta@example.com",
        },
        expect=(403, 404),
    )
    check("non-owner instructor cannot invite TA", True)

    # Lightweight UI crawl: login page HTML loads; protected app shell reachable
    with urllib.request.urlopen(f"{UI}/login", timeout=10) as resp:
        html = resp.read().decode(errors="ignore")
        check("UI /login loads", "Sign" in html or "login" in html.lower() or len(html) > 100)

    # Mailpit reachable (activation emails land here in docker)
    try:
        with urllib.request.urlopen(f"{MAILPIT}/messages", timeout=10) as resp:
            check("Mailpit reachable", resp.status == 200)
    except Exception as exc:  # noqa: BLE001
        print(f"[WARN] Mailpit not reachable ({exc}); skip mail assertion")

    print("=== ALL SMOKE CHECKS PASSED ===")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Fail as err:
        print(f"SMOKE FAILED: {err}", file=sys.stderr)
        raise SystemExit(1) from err

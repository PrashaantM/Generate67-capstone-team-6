#!/usr/bin/env python3
"""
Docker smoke test for FR12.2 legal-notice acceptance.

Checks:
  - unauthenticated / bad-token / bad-version denials on accept
  - inactive-account login denial
  - login shows accepted=false before accept
  - accept once, then login stays accepted=true (one-time gate)
  - second accept is idempotent
  - public /legal UI route is reachable

Usage (stack already up):
  python3 scripts/smoke-legal-notice.py

Reset + smoke in one go via Docker helpers inside the script.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from typing import Any

API = os.environ.get("SMOKE_API", "http://localhost:8000/api/v1")
UI = os.environ.get("SMOKE_UI", "http://localhost:5173")
EMAIL = os.environ.get("SMOKE_LEGAL_EMAIL", "instructor@example.com")
PASSWORD = os.environ.get("SMOKE_LEGAL_PASSWORD", "password123")
VERSION = "1.0"


class Fail(Exception):
    pass


def _request(
    method: str,
    url: str,
    *,
    token: str | None = None,
    body: dict | None = None,
    expect: int | tuple[int, ...] = 200,
    json_response: bool = True,
    accept: str | None = None,
) -> Any:
    data = None
    headers = {"Accept": accept or ("application/json" if json_response else "text/html,*/*")}
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            status = resp.status
            raw = resp.read().decode() or ""
    except urllib.error.HTTPError as exc:
        status = exc.code
        raw = exc.read().decode() or ""
    allowed = expect if isinstance(expect, tuple) else (expect,)
    if status not in allowed:
        raise Fail(f"{method} {url} -> {status}, expected {allowed}; body={raw[:400]!r}")
    if not json_response:
        return raw
    if not raw:
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return raw


def check(label: str, ok: bool, detail: str = "") -> None:
    mark = "PASS" if ok else "FAIL"
    print(f"[{mark}] {label}" + (f" — {detail}" if detail else ""))
    if not ok:
        raise Fail(label)


def reset_acceptance(email: str) -> None:
    """Clear acceptance columns via the backend container (uses DATABASE_URL)."""
    py = f"""
import asyncio, os, asyncpg
async def main():
    conn = await asyncpg.connect(os.environ['DATABASE_URL'])
    n = await conn.execute(
        '''UPDATE "user"
           SET legal_notice_accepted_at = NULL, legal_notice_version = NULL
           WHERE email = $1''',
        {email!r},
    )
    print(n)
    await conn.close()
asyncio.run(main())
"""
    result = subprocess.run(
        ["docker", "compose", "exec", "-T", "backend", "python", "-"],
        input=py,
        text=True,
        capture_output=True,
        cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        check=False,
    )
    if result.returncode != 0:
        raise Fail(f"reset failed: {result.stderr or result.stdout}")
    check("reset acceptance for smoke user", "UPDATE" in (result.stdout or ""))


def mint_token_for_email(email: str) -> str:
    """Mint a JWT for a user even if they cannot log in (inactive)."""
    py = f"""
import asyncio, os, asyncpg
from app.jwt_utils import create_token
async def main():
    conn = await asyncpg.connect(os.environ['DATABASE_URL'])
    row = await conn.fetchrow(
        'SELECT user_id, role FROM "user" WHERE email=$1',
        {email!r},
    )
    if row is None:
        raise SystemExit('missing user')
    print(create_token(str(row['user_id']), row['role']))
    await conn.close()
asyncio.run(main())
"""
    result = subprocess.run(
        ["docker", "compose", "exec", "-T", "backend", "python", "-"],
        input=py,
        text=True,
        capture_output=True,
        cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        check=False,
    )
    if result.returncode != 0:
        raise Fail(f"mint token failed: {result.stderr or result.stdout}")
    token = (result.stdout or "").strip().splitlines()[-1]
    if not token:
        raise Fail("empty minted token")
    return token


def main() -> int:
    print("=== Legal notice Docker smoke ===")
    print(f"API={API} UI={UI} user={EMAIL}")

    # Health
    _request("GET", API.replace("/api/v1", "/health"), expect=200, json_response=False)
    check("API health", True)

    ui = _request(
        "GET",
        f"{UI}/legal",
        expect=200,
        json_response=False,
        accept="text/html,*/*",
    )
    check("UI /legal reachable", "<!doctype html>" in ui.lower() or "<html" in ui.lower())

    reset_acceptance(EMAIL)

    # --- Authorization denials ---
    no_auth = _request(
        "POST",
        f"{API}/auth/legal-notice/accept",
        body={"version": VERSION},
        expect=(401, 403),
    )
    check("accept without token denied", True, f"detail={no_auth}")

    bad_token = _request(
        "POST",
        f"{API}/auth/legal-notice/accept",
        token="not.a.real.jwt",
        body={"version": VERSION},
        expect=(401, 403),
    )
    check("accept with bad token denied", True, f"detail={bad_token}")

    inactive_login = _request(
        "POST",
        f"{API}/auth/login",
        body={"email": "deactivated@example.com", "password": PASSWORD},
        expect=403,
    )
    check(
        "inactive account cannot login",
        "inactive" in str(inactive_login).lower(),
        f"{inactive_login}",
    )

    inactive_token = mint_token_for_email("deactivated@example.com")
    inactive_accept = _request(
        "POST",
        f"{API}/auth/legal-notice/accept",
        token=inactive_token,
        body={"version": VERSION},
        expect=403,
    )
    check(
        "inactive account cannot accept notice",
        "cannot accept" in str(inactive_accept).lower(),
        f"{inactive_accept}",
    )

    # --- One-time accept happy path ---
    first_login = _request(
        "POST",
        f"{API}/auth/login",
        body={"email": EMAIL, "password": PASSWORD},
        expect=200,
    )
    check(
        "first login reports not accepted",
        first_login["user"]["legal_notice_accepted"] is False,
        str(first_login["user"].get("legal_notice_accepted")),
    )
    token = first_login["access_token"]

    bad_version = _request(
        "POST",
        f"{API}/auth/legal-notice/accept",
        token=token,
        body={"version": "9.9"},
        expect=400,
    )
    check(
        "wrong version rejected",
        "unsupported" in str(bad_version).lower(),
        f"{bad_version}",
    )

    still = _request(
        "POST",
        f"{API}/auth/login",
        body={"email": EMAIL, "password": PASSWORD},
        expect=200,
    )
    check(
        "still not accepted after bad-version attempt",
        still["user"]["legal_notice_accepted"] is False,
    )

    accepted = _request(
        "POST",
        f"{API}/auth/legal-notice/accept",
        token=token,
        body={"version": VERSION},
        expect=200,
    )
    check(
        "accept succeeds once",
        accepted.get("legal_notice_accepted") is True
        and accepted.get("legal_notice_version") == VERSION,
        str(accepted),
    )

    second_login = _request(
        "POST",
        f"{API}/auth/login",
        body={"email": EMAIL, "password": PASSWORD},
        expect=200,
    )
    check(
        "login after accept stays accepted (shows once)",
        second_login["user"]["legal_notice_accepted"] is True
        and second_login["user"]["legal_notice_version"] == VERSION,
        str(second_login["user"]),
    )

    again = _request(
        "POST",
        f"{API}/auth/legal-notice/accept",
        token=second_login["access_token"],
        body={"version": VERSION},
        expect=200,
    )
    check(
        "second accept is idempotent",
        "already accepted" in str(again.get("message", "")).lower(),
        str(again),
    )

    third_login = _request(
        "POST",
        f"{API}/auth/login",
        body={"email": EMAIL, "password": PASSWORD},
        expect=200,
    )
    check(
        "third login still accepted (no re-prompt flag)",
        third_login["user"]["legal_notice_accepted"] is True,
    )

    # Wrong password still denied after accept
    wrong = _request(
        "POST",
        f"{API}/auth/login",
        body={"email": EMAIL, "password": "definitely-wrong-pass"},
        expect=401,
    )
    check("wrong password still denied", True, str(wrong))

    print("\nAll legal-notice smoke checks passed.")
    print(
        "Manual UI check: open http://localhost:5173/login as "
        f"{EMAIL} / {PASSWORD} — you should NOT see the accept gate "
        "(already accepted). Clear acceptance with the reset helper if you "
        "want to see the gate again."
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Fail as exc:
        print(f"\nSMOKE FAILED: {exc}", file=sys.stderr)
        raise SystemExit(1)

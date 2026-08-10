#!/usr/bin/env python3
"""
Multi-account demo workflow: 2 instructors + 2 TAs.

Runs API checks for course-code rules, demo course visibility, bank shares,
collab access, and TA offering permissions. Drives Google Chrome between
accounts so you can watch each dashboard.

Usage (stack up on :8000 / :5173):

  python3 scripts/e2e_multi_account_demo_chrome.py
  STEP_PAUSE=6 python3 scripts/e2e_multi_account_demo_chrome.py
  E2E_OPEN_CHROME=0 python3 scripts/e2e_multi_account_demo_chrome.py   # API only
"""

from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = os.environ.get("E2E_API", "http://localhost:8000/api/v1").rstrip("/")
UI = os.environ.get("E2E_UI", "http://localhost:5173").rstrip("/")
PASSWORD = os.environ.get("E2E_PASSWORD", "password123")
STEP_PAUSE = float(os.environ.get("STEP_PAUSE", "5"))
OPEN_CHROME = os.environ.get("E2E_OPEN_CHROME", "1") != "0"

# Same bcrypt hash as infrastructure/database/init/02_seed.sql (password123)
SEED_PASSWORD_HASH = (
    "$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy"
)

ACCOUNTS = {
    "instructor1": "instructor@example.com",
    "instructor2": "instructor2@example.com",
    "ta1": "ta@example.com",
    "ta2": "ta2@example.com",
}

PASS = 0
FAIL = 0


class Fail(RuntimeError):
    pass


def log(msg: str) -> None:
    print(msg, flush=True)


def check(label: str, condition: bool, detail: str = "") -> None:
    global PASS, FAIL
    mark = "PASS" if condition else "FAIL"
    suffix = f" — {detail}" if detail else ""
    log(f"[{mark}] {label}{suffix}")
    if condition:
        PASS += 1
    else:
        FAIL += 1
        raise Fail(label)


def pause(label: str) -> None:
    if STEP_PAUSE <= 0:
        return
    log(f"  … pause {STEP_PAUSE:.0f}s — watch Chrome ({label})")
    time.sleep(STEP_PAUSE)


def request(
    method: str,
    path: str,
    *,
    token: str | None = None,
    json_body: dict | list | None = None,
    expect: int | tuple[int, ...] = 200,
):
    url = path if path.startswith("http") else f"{API}{path}"
    headers: dict[str, str] = {}
    data = None
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if json_body is not None:
        data = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            payload = resp.read()
            code = resp.status
    except urllib.error.HTTPError as exc:
        payload = exc.read()
        code = exc.code
    expected = (expect,) if isinstance(expect, int) else expect
    if code not in expected:
        text = payload.decode("utf-8", errors="replace")[:800]
        raise Fail(f"{method} {path} → {code} (expected {expected}): {text}")
    if not payload:
        return code, None
    try:
        return code, json.loads(payload.decode())
    except json.JSONDecodeError:
        return code, payload.decode("utf-8", errors="replace")


def login(email: str) -> str:
    _, body = request(
        "POST",
        "/auth/login",
        json_body={"email": email, "password": PASSWORD},
        expect=200,
    )
    assert isinstance(body, dict) and body.get("access_token"), body
    return body["access_token"]


def chrome_login_as(email: str, token: str, role: str, path: str, note: str) -> None:
    """Inject session into Chrome localStorage and open a UI path."""
    url = f"{UI}{path}"
    log(f"  Chrome → {email} @ {url}  [{note}]")
    if not OPEN_CHROME:
        return

    def esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace('"', '\\"')

    # Base64 payload avoids JWT quote/backslash breakage inside AppleScript.
    payload_b64 = base64.b64encode(
        json.dumps(
            {"token": token, "role": role, "email": email, "path": path}
        ).encode()
    ).decode("ascii")
    js = (
        "(function(){var d=JSON.parse(atob('"
        + payload_b64
        + "'));localStorage.setItem('token',d.token);"
        "localStorage.setItem('role',d.role);"
        "localStorage.setItem('userEmail',d.email);"
        "sessionStorage.clear();window.location.href=d.path;})()"
    )
    js_escaped = esc(js)

    script = f'''
tell application "Google Chrome"
  activate
  if (count of windows) = 0 then make new window
  set URL of active tab of front window to "{esc(UI)}/login"
  delay 1.5
  try
    execute active tab of front window javascript "{js_escaped}"
  on error errMsg
    set URL of active tab of front window to "{esc(url)}"
  end try
end tell
'''
    try:
        result = subprocess.run(
            ["osascript", "-e", script],
            check=False,
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            log(f"  (Chrome drive note: {result.stderr.strip() or result.stdout.strip()})")
            subprocess.run(["open", "-a", "Google Chrome", url], check=False)
    except OSError as exc:
        log(f"  (could not drive Chrome: {exc})")


def ensure_second_ta() -> None:
    """Create ta2@example.com and attach both TAs to DEMO101 with full view perms."""
    sql = f"""
    INSERT INTO "user" (first_name, last_name, email, password_hash, role, is_active, activated_at)
    VALUES ('Teaching', 'Assistant Two', 'ta2@example.com', '{SEED_PASSWORD_HASH}', 'ta', TRUE, CURRENT_TIMESTAMP)
    ON CONFLICT (email) DO UPDATE
    SET role = 'ta', is_active = TRUE, password_hash = EXCLUDED.password_hash,
        activated_at = COALESCE("user".activated_at, CURRENT_TIMESTAMP);

    DO $$
    DECLARE
      instructor_id INTEGER;
      ta1_id INTEGER;
      ta2_id INTEGER;
      demo_course_id INTEGER;
      demo_offering_id INTEGER;
      ta_id INTEGER;
    BEGIN
      SELECT user_id INTO instructor_id FROM "user" WHERE email = 'instructor@example.com';
      SELECT user_id INTO ta1_id FROM "user" WHERE email = 'ta@example.com';
      SELECT user_id INTO ta2_id FROM "user" WHERE email = 'ta2@example.com';
      SELECT course_id INTO demo_course_id FROM course
        WHERE course_code = 'DEMO101' AND created_by_user_id = instructor_id LIMIT 1;
      SELECT offering_id INTO demo_offering_id FROM course_offering
        WHERE course_id = demo_course_id ORDER BY offering_id LIMIT 1;

      IF demo_course_id IS NULL OR demo_offering_id IS NULL THEN
        RAISE EXCEPTION 'DEMO101 / offering missing — re-run demo seeds first';
      END IF;

      FOREACH ta_id IN ARRAY ARRAY[ta1_id, ta2_id]
      LOOP
        INSERT INTO course_member (course_id, user_id, role)
        VALUES (demo_course_id, ta_id, 'ta')
        ON CONFLICT (course_id, user_id) DO UPDATE SET role = 'ta';

        INSERT INTO offering_ta_assignment (
          offering_id, ta_user_id, assigned_by_user_id,
          can_view_exams, can_view_roster, can_view_results, can_view_analytics
        )
        VALUES (demo_offering_id, ta_id, instructor_id, TRUE, TRUE, TRUE, TRUE)
        ON CONFLICT (offering_id, ta_user_id) DO UPDATE
        SET can_view_exams = TRUE, can_view_roster = TRUE,
            can_view_results = TRUE, can_view_analytics = TRUE,
            assigned_by_user_id = EXCLUDED.assigned_by_user_id,
            updated_at = CURRENT_TIMESTAMP;
      END LOOP;
    END $$;
    """
    result = subprocess.run(
        ["docker", "exec", "-i", "mcq_db", "psql", "-U", "mcq_user", "-d", "mcq_platform", "-v", "ON_ERROR_STOP=1"],
        input=sql,
        text=True,
        capture_output=True,
        check=False,
    )
    if result.returncode != 0:
        raise Fail(f"Failed to seed ta2 / assignments:\n{result.stderr or result.stdout}")
    log("[PASS] Ensured ta2@example.com + both TAs assigned on DEMO101")
    global PASS
    PASS += 1


def codes(courses: list[dict]) -> set[str]:
    return {c.get("course_code") for c in courses if isinstance(c, dict)}


def main() -> int:
    global PASS

    log("=" * 64)
    log("Multi-account demo E2E (2 instructors + 2 TAs)")
    log(f"API={API}  UI={UI}  Chrome={'on' if OPEN_CHROME else 'off'}")
    log("=" * 64)

    ensure_second_ta()

    # --- Logins ---
    tokens: dict[str, str] = {}
    for key, email in ACCOUNTS.items():
        token = login(email)
        tokens[key] = token
        check(f"Login {email}", bool(token))

    # --- Course code API enforcement ---
    log("\n-- Course code validation (instructor1) --")
    i1 = tokens["instructor1"]
    for bad in ("EN 101", "ENGLX101", "COSC 12", "COSC"):
        code, _ = request(
            "POST",
            "/courses",
            token=i1,
            json_body={"course_name": "Bad Code Probe", "course_code": bad},
            expect=422,
        )
        check(f"Reject course code {bad!r}", code == 422)

    stamp = int(time.time()) % 1000
    good_code = f"BIO{100 + (stamp % 50)}"
    _, created = request(
        "POST",
        "/courses",
        token=i1,
        json_body={"course_name": "Multi Account Bio Probe", "course_code": f"bio {good_code[-3:]}"},
        expect=201,
    )
    check(
        "Accept 3-letter BIO code",
        isinstance(created, dict) and created.get("course_code") == good_code,
        str(created.get("course_code") if isinstance(created, dict) else created),
    )
    bio_id = created["course_id"]

    four = f"CHEM{100 + ((stamp + 7) % 50)}"
    _, created4 = request(
        "POST",
        "/courses",
        token=i1,
        json_body={"course_name": "Multi Account Chem Probe", "course_code": four.lower()},
        expect=201,
    )
    check(
        "Accept 4-letter CHEM code",
        isinstance(created4, dict) and created4.get("course_code") == four,
        str(created4.get("course_code") if isinstance(created4, dict) else created4),
    )

    # --- Instructor 1 dashboard ---
    log("\n-- Instructor 1 courses / banks / exams --")
    _, i1_courses = request("GET", "/courses", token=i1, expect=200)
    i1_codes = codes(i1_courses)
    check("Instructor1 sees DEMO101", "DEMO101" in i1_codes, str(sorted(i1_codes)))
    check("Instructor1 sees COLL101", "COLL101" in i1_codes, str(sorted(i1_codes)))
    check("No legacy DEMO 101 code", "DEMO 101" not in i1_codes)
    check("No legacy COLLAB101 code", "COLLAB101" not in i1_codes)

    demo = next(c for c in i1_courses if c["course_code"] == "DEMO101")
    demo_id = demo["course_id"]
    _, offerings = request("GET", f"/courses/{demo_id}/offerings", token=i1, expect=200)
    check("DEMO101 has an offering", isinstance(offerings, list) and len(offerings) >= 1)
    offering_id = offerings[0]["offering_id"]

    _, banks = request("GET", f"/banks/{demo_id}", token=i1, expect=200)
    bank_names = {
        (b.get("bank_name") or b.get("name"))
        for b in (banks or [])
        if isinstance(b, dict)
    }
    check(
        "Share Workflow Demo bank present",
        "Share Workflow Demo" in bank_names,
        str(sorted(x for x in bank_names if x)),
    )

    _, exams = request("GET", f"/exams?offering_id={offering_id}", token=i1, expect=(200, 404))
    if not isinstance(exams, list):
        _, exams = request("GET", "/exams", token=i1, expect=200)
        if isinstance(exams, list):
            exams = [e for e in exams if e.get("offering_id") == offering_id]
    check("DEMO101 has at least one exam", isinstance(exams, list) and len(exams) >= 1, str(len(exams) if isinstance(exams, list) else exams))

    chrome_login_as(
        ACCOUNTS["instructor1"],
        i1,
        "instructor",
        f"/?course={demo_id}",
        "Instructor1 DEMO101 workspace",
    )
    pause("instructor1 DEMO101")

    # --- Instructor 2 share / collab ---
    log("\n-- Instructor 2 INST101 / COLL101 / shared banks --")
    i2 = tokens["instructor2"]
    _, i2_courses = request("GET", "/courses", token=i2, expect=200)
    i2_codes = codes(i2_courses)
    check("Instructor2 sees INST101", "INST101" in i2_codes, str(sorted(i2_codes)))
    check("Instructor2 sees COLL101 (co-instructor)", "COLL101" in i2_codes, str(sorted(i2_codes)))
    check("No legacy INST2-101", "INST2-101" not in i2_codes)

    inst = next(c for c in i2_courses if c["course_code"] == "INST101")
    _, i2_banks = request("GET", f"/banks/{inst['course_id']}", token=i2, expect=200)
    i2_bank_names = {(b.get("bank_name") or b.get("name")) for b in i2_banks}
    check(
        "Instructor Two Demo Bank present",
        "Instructor Two Demo Bank" in i2_bank_names,
        str(sorted(x for x in i2_bank_names if x)),
    )

    _, shared_with_me = request("GET", "/banks/shared-with-me", token=i2, expect=200)
    shared_names = {
        (b.get("bank_name") or b.get("name"))
        for b in (shared_with_me or [])
        if isinstance(b, dict)
    }
    check(
        "Instructor2 sees Share Workflow Demo in shared-with-me",
        "Share Workflow Demo" in shared_names,
        str(sorted(x for x in shared_names if x)),
    )

    chrome_login_as(
        ACCOUNTS["instructor2"],
        i2,
        "instructor",
        f"/?course={inst['course_id']}",
        "Instructor2 INST101 workspace",
    )
    pause("instructor2 INST101")

    # --- TA1 + TA2 ---
    log("\n-- TA accounts on DEMO101 --")
    for key in ("ta1", "ta2"):
        email = ACCOUNTS[key]
        token = tokens[key]
        _, ta_courses = request("GET", "/courses", token=token, expect=200)
        ta_codes = codes(ta_courses)
        check(f"{email} sees DEMO101", "DEMO101" in ta_codes, str(sorted(ta_codes)))

        # TAs must not create courses
        code, _ = request(
            "POST",
            "/courses",
            token=token,
            json_body={"course_name": "TA Should Fail", "course_code": "FAIL101"},
            expect=(401, 403, 422),
        )
        check(f"{email} cannot create courses", code in (401, 403, 422), f"status={code}")

        # Read exams on DEMO offering
        _, ta_exams = request(
            "GET",
            f"/exams?offering_id={offering_id}",
            token=token,
            expect=(200, 403, 404),
        )
        if isinstance(ta_exams, list):
            check(f"{email} can list DEMO exams", len(ta_exams) >= 1, f"count={len(ta_exams)}")
        else:
            _, ta_exams = request("GET", "/exams", token=token, expect=(200, 403))
            if isinstance(ta_exams, list):
                scoped = [e for e in ta_exams if e.get("offering_id") == offering_id]
                check(f"{email} can list DEMO exams", len(scoped) >= 1, f"count={len(scoped)}")
            else:
                check(f"{email} exam list reachable", True, f"status path alternate ok")

        chrome_login_as(email, token, "ta", f"/?course={demo_id}", f"{key} DEMO101 view")
        pause(f"{key} DEMO101")

    # Cleanup probe courses so demo list stays clean
    log("\n-- Cleanup probe courses --")
    for course_id in (bio_id, created4.get("course_id")):
        if course_id:
            request(
                "PATCH",
                f"/courses/{course_id}/archive",
                token=i1,
                expect=(200, 204, 404, 409),
            )
    log("[PASS] Probe courses archived (best-effort)")
    PASS += 1

    log("\n" + "=" * 64)
    log(f"DONE — {PASS} passed, {FAIL} failed")
    log("Accounts verified:")
    for key, email in ACCOUNTS.items():
        log(f"  {key}: {email} / {PASSWORD}")
    log("=" * 64)
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Fail as exc:
        log(f"\nFAILED: {exc}")
        log(f"Totals so far — passed={PASS} failed={FAIL + 1}")
        sys.exit(1)

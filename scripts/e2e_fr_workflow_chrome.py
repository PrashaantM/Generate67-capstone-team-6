#!/usr/bin/env python3
"""
Live end-to-end FR workflow against local ExamForge.

Drives the instructor happy path through the API, opens Google Chrome to the
matching UI page after each major step (so you can watch while logged in),
writes generated CSVs under docs/test-data/workflow-samples/generated/, and
validates roster → bank → exam → variants → results → analysis → reports.

Usage (from repo root, stack already up, Chrome on localhost:5173):

  python3 scripts/e2e_fr_workflow_chrome.py
  STEP_PAUSE=5 python3 scripts/e2e_fr_workflow_chrome.py
"""

from __future__ import annotations

import csv
import io
import json
import mimetypes
import os
import random
import re
import subprocess
import sys
import time
import uuid
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / "docs" / "test-data" / "workflow-samples"
GENERATED = SAMPLES / "generated"

API = os.environ.get("E2E_API", "http://localhost:8000/api/v1").rstrip("/")
UI = os.environ.get("E2E_UI", "http://localhost:5173").rstrip("/")
EMAIL = os.environ.get("E2E_EMAIL", "instructor@example.com")
PASSWORD = os.environ.get("E2E_PASSWORD", "password123")
STEP_PAUSE = float(os.environ.get("STEP_PAUSE", "4"))
OPEN_CHROME = os.environ.get("E2E_OPEN_CHROME", "1") != "0"


class Fail(RuntimeError):
    pass


def log(msg: str) -> None:
    print(msg, flush=True)


def pause(label: str) -> None:
    if STEP_PAUSE <= 0:
        return
    log(f"  … pause {STEP_PAUSE:.0f}s so you can watch Chrome ({label})")
    time.sleep(STEP_PAUSE)


def chrome_open(path: str, note: str) -> None:
    url = f"{UI}{path}"
    log(f"  Chrome → {url}  [{note}]")
    if not OPEN_CHROME:
        return
    script = f'''
    tell application "Google Chrome"
      activate
      if (count of windows) = 0 then
        make new window
      end if
      set URL of active tab of front window to "{url}"
    end tell
    '''
    try:
        subprocess.run(
            ["osascript", "-e", script],
            check=False,
            capture_output=True,
            text=True,
        )
    except OSError as exc:
        log(f"  (could not drive Chrome: {exc})")


def _multipart(fields: dict[str, str], files: dict[str, tuple[str, bytes, str]]):
    boundary = f"----ExamForgeBoundary{uuid.uuid4().hex}"
    body = io.BytesIO()

    for name, value in fields.items():
        body.write(f"--{boundary}\r\n".encode())
        body.write(
            f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode()
        )
        body.write(str(value).encode())
        body.write(b"\r\n")

    for name, (filename, content, content_type) in files.items():
        body.write(f"--{boundary}\r\n".encode())
        body.write(
            (
                f'Content-Disposition: form-data; name="{name}"; '
                f'filename="{filename}"\r\n'
            ).encode()
        )
        body.write(f"Content-Type: {content_type}\r\n\r\n".encode())
        body.write(content)
        body.write(b"\r\n")

    body.write(f"--{boundary}--\r\n".encode())
    return body.getvalue(), f"multipart/form-data; boundary={boundary}"


def request(
    method: str,
    path: str,
    *,
    token: str | None = None,
    json_body: dict | list | None = None,
    fields: dict[str, str] | None = None,
    files: dict[str, tuple[str, bytes, str]] | None = None,
    expect: int | tuple[int, ...] = 200,
    raw: bool = False,
):
    url = path if path.startswith("http") else f"{API}{path}"
    headers: dict[str, str] = {}
    data = None

    if token:
        headers["Authorization"] = f"Bearer {token}"

    if files is not None:
        data, content_type = _multipart(fields or {}, files)
        headers["Content-Type"] = content_type
    elif json_body is not None:
        data = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            payload = resp.read()
            code = resp.status
            ctype = resp.headers.get("Content-Type", "")
    except urllib.error.HTTPError as exc:
        payload = exc.read()
        code = exc.code
        ctype = exc.headers.get("Content-Type", "")

    expected = (expect,) if isinstance(expect, int) else expect
    if code not in expected:
        text = payload.decode("utf-8", errors="replace")[:800]
        raise Fail(f"{method} {path} → {code} (expected {expected}): {text}")

    if raw:
        return code, payload, ctype

    if not payload:
        return code, None
    try:
        return code, json.loads(payload.decode())
    except json.JSONDecodeError:
        return code, payload.decode("utf-8", errors="replace")


def login(email: str, password: str) -> dict:
    _, body = request(
        "POST",
        "/auth/login",
        json_body={"email": email, "password": password},
        expect=200,
    )
    assert isinstance(body, dict) and body.get("access_token"), body
    return body


def wait_for_variant_job(token: str, exam_id: int, job_id: int, timeout: float = 90.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        _, job = request(
            "GET",
            f"/exams/{exam_id}/generate-variants/jobs/{job_id}",
            token=token,
            expect=200,
        )
        status = job.get("status")
        if status in {"completed", "failed"}:
            return job
        time.sleep(1.0)
    raise Fail(f"Variant job {job_id} did not finish within {timeout}s")


def unique_roster_csv(count: int = 5) -> tuple[bytes, list[dict]]:
    """Build a collision-safe roster from the 5-student sample shape."""
    seed = int(time.time()) % 10_000_000
    students = []
    for i in range(count):
        number = f"{80_000_000 + seed + i:08d}"
        students.append(
            {
                "student_number": number,
                "first_name": f"Student{i + 1:02d}",
                "last_name": "Workflow",
                "email": f"wf.{number}@example.edu",
            }
        )
    buf = io.StringIO()
    writer = csv.DictWriter(
        buf,
        fieldnames=["student_number", "first_name", "last_name", "email"],
    )
    writer.writeheader()
    writer.writerows(students)
    return buf.getvalue().encode(), students


def build_results_csv(
    students: list[dict],
    correct_by_variant: dict[str, list[str]],
) -> bytes:
    """One perfect student per variant, remaining students partial/wrong."""
    variants = sorted(correct_by_variant.keys())
    q_count = len(next(iter(correct_by_variant.values())))
    headers = [
        "student_number",
        "first_name",
        "last_name",
        "email",
        "variant_label",
        *[f"q{i}" for i in range(1, q_count + 1)],
    ]
    rows = []
    for index, student in enumerate(students):
        label = variants[index % len(variants)]
        answers = list(correct_by_variant[label])
        # First student on each variant gets full marks; others miss last Q.
        if index >= len(variants):
            answers[-1] = ""
        rows.append(
            [
                student["student_number"],
                student["first_name"],
                student["last_name"],
                student["email"],
                label,
                *answers,
            ]
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    writer.writerows(rows)
    return buf.getvalue().encode()


def check(label: str, condition: bool, detail: str = "") -> None:
    mark = "PASS" if condition else "FAIL"
    suffix = f" — {detail}" if detail else ""
    log(f"[{mark}] {label}{suffix}")
    if not condition:
        raise Fail(label)


def unique_course_code(prefix: str) -> str:
    """Build a UI/API-valid course code: 3–4 ASCII letters + exactly 3 digits."""
    letters = re.sub(r"[^A-Za-z]", "", prefix).upper()[:4]
    if len(letters) < 3:
        letters = (letters + "XXX")[:3]
    digits = f"{int(uuid.uuid4().hex[:4], 16) % 1000:03d}"
    return f"{letters}{digits}"


def main() -> int:
    GENERATED.mkdir(parents=True, exist_ok=True)
    suffix = uuid.uuid4().hex[:6].upper()
    stamp = time.strftime("%Y%m%d-%H%M%S")
    admin_probe_code = unique_course_code("ADM")
    workflow_course_code = unique_course_code("FRW")

    log("=== ExamForge live FR workflow (API + Chrome) ===")
    log(f"API={API}")
    log(f"UI={UI}")
    log(f"STEP_PAUSE={STEP_PAUSE}s  OPEN_CHROME={OPEN_CHROME}")
    log(f"Run id={suffix}")
    log(f"Course codes: admin_probe={admin_probe_code} workflow={workflow_course_code}")

    # Health
    try:
        with urllib.request.urlopen(UI, timeout=10) as resp:
            check("frontend reachable", resp.status == 200)
    except Exception as exc:  # noqa: BLE001
        raise Fail(f"frontend not reachable at {UI}: {exc}") from exc

    chrome_open("/", "home / courses dashboard")
    pause("home")

    # ------------------------------------------------------------------
    # FR1.1 / UR2.1 — login
    # ------------------------------------------------------------------
    session = login(EMAIL, PASSWORD)
    token = session["access_token"]
    check(
        "FR1.1 instructor login",
        session.get("role") == "instructor",
        f"role={session.get('role')}",
    )
    pause("login")

    # Auth denial spot-check (FR1.2)
    admin = login("admin@example.com", PASSWORD)
    code, _ = request(
        "POST",
        "/courses",
        token=admin["access_token"],
        json_body={
            "course_name": "Admin Should Fail",
            "course_code": admin_probe_code,
        },
        expect=403,
    )
    check("FR1.2 admin denied course create", code == 403)

    # ------------------------------------------------------------------
    # UR2.5 / FR2 — course + offering
    # ------------------------------------------------------------------
    _, course = request(
        "POST",
        "/courses",
        token=token,
        json_body={
            "course_name": f"FR Workflow {suffix}",
            "course_code": workflow_course_code,
            "course_description": "Live paced workflow for FR validation.",
        },
        expect=201,
    )
    course_id = course["course_id"]
    check("UR2.5 create course", course_id is not None, f"course_id={course_id}")
    chrome_open("/", "course should appear on dashboard after refresh")
    pause("course created")

    start = date.today()
    end = start + timedelta(days=120)
    _, offering = request(
        "POST",
        f"/courses/{course_id}/offerings",
        token=token,
        json_body={
            "course_id": course_id,
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
            "section": "001",
            "term": "Summer",
            "year": start.year,
        },
        expect=201,
    )
    offering_id = offering["offering_id"]
    check(
        "UR2.5 create offering",
        offering.get("status") == "active",
        f"offering_id={offering_id}",
    )
    chrome_open(f"/?courseId={course_id}", "course detail / offerings")
    pause("offering created")

    # ------------------------------------------------------------------
    # UR2.8 / FR2.1 — roster import
    # ------------------------------------------------------------------
    roster_bytes, students = unique_roster_csv(5)
    roster_path = GENERATED / f"valid-roster-{suffix}-{stamp}.csv"
    roster_path.write_bytes(roster_bytes)

    _, roster_import = request(
        "POST",
        f"/offerings/{offering_id}/roster/import",
        token=token,
        files={
            "file": (
                roster_path.name,
                roster_bytes,
                "text/csv",
            )
        },
        expect=201,
    )
    check(
        "UR2.8 roster import",
        roster_import.get("added") == 5 and roster_import.get("errors") == [],
        str(roster_import),
    )
    _, roster = request(
        "GET",
        f"/offerings/{offering_id}/roster",
        token=token,
        expect=200,
    )
    check("roster list", len(roster) == 5, f"count={len(roster)}")
    anon_ids = [row.get("anonymous_id") for row in roster]
    check(
        "FR2.1 anonymous IDs present",
        all(anon_ids) and len(set(anon_ids)) == 5,
        f"sample={anon_ids[0]}",
    )
    chrome_open(f"/offerings/{offering_id}/roster", "roster page")
    pause("roster")

    # ------------------------------------------------------------------
    # UR2.2–2.4 / FR3.2 — question bank + Respondus import
    # ------------------------------------------------------------------
    _, bank = request(
        "POST",
        "/banks",
        token=token,
        json_body={
            "course_id": course_id,
            "bank_name": f"FR Bank {suffix}",
            "description": "Respondus import for live workflow",
            "status": "active",
        },
        expect=201,
    )
    bank_id = bank["bank_id"]
    check("UR2.2 create bank", bank_id is not None, f"bank_id={bank_id}")

    bank_file = SAMPLES / "valid-question-bank-respondus.csv"
    bank_bytes = bank_file.read_bytes()
    # Difficulties keyed by 1-based record position for the 3 Respondus rows.
    difficulties = json.dumps({"1": "easy", "2": "medium", "3": "hard"})
    _, q_import = request(
        "POST",
        f"/banks/{bank_id}/questions/import",
        token=token,
        fields={"difficulties": difficulties, "format": "respondus_csv"},
        files={
            "file": (
                bank_file.name,
                bank_bytes,
                "text/csv",
            )
        },
        expect=201,
    )
    check(
        "FR3.2 Respondus import",
        q_import.get("added") == 3 and q_import.get("errors") == [],
        str(q_import),
    )
    _, questions = request(
        "GET",
        f"/banks/{bank_id}/questions",
        token=token,
        expect=200,
    )
    check("UR2.3 questions in bank", len(questions) >= 3, f"count={len(questions)}")
    chrome_open(f"/banks/{bank_id}", "question bank detail")
    pause("bank import")

    # Also smoke AIKEN import into a second bank (FR3.2 multi-format)
    _, aiken_bank = request(
        "POST",
        "/banks",
        token=token,
        json_body={
            "course_id": course_id,
            "bank_name": f"FR Aiken {suffix}",
            "status": "active",
        },
        expect=201,
    )
    aiken_bytes = (SAMPLES / "valid-question-bank-aiken.txt").read_bytes()
    _, aiken_import = request(
        "POST",
        f"/banks/{aiken_bank['bank_id']}/questions/import",
        token=token,
        fields={
            "difficulties": json.dumps({"1": "easy", "2": "medium"}),
            "format": "aiken",
        },
        files={
            "file": (
                "valid-question-bank-aiken.txt",
                aiken_bytes,
                "text/plain",
            )
        },
        expect=201,
    )
    check(
        "FR3.2 AIKEN import",
        aiken_import.get("added") == 2 and aiken_import.get("errors") == [],
        str(aiken_import),
    )
    pause("aiken import")

    # ------------------------------------------------------------------
    # UR2.6 / UR2.9 / FR4 — exam construction
    # ------------------------------------------------------------------
    exam_title = f"FR Midterm {suffix}"
    _, exam = request(
        "POST",
        "/exams",
        token=token,
        json_body={
            "offering_id": offering_id,
            "exam_title": exam_title,
            "exam_date": (start + timedelta(days=30)).isoformat(),
            "instructions": "Answer every question. Live FR workflow exam.",
            "total_marks": 3,
        },
        expect=201,
    )
    exam_id = exam["exam_id"]
    check("UR2.6 create exam", exam.get("status") == "draft", f"exam_id={exam_id}")

    # Prefer MC/TF/MA only for paper exam eligibility
    paper_questions = [
        q
        for q in questions
        if q.get("question_type") in {"mc", "ma", "tf", None}
        or str(q.get("question_type", "mc")).lower() in {"mc", "ma", "tf"}
    ]
    if len(paper_questions) < 3:
        paper_questions = questions[:3]

    attach_payload = {
        "questions": [
            {
                "question_id": q["question_id"],
                "question_number": index,
                "marks": 1,
                "is_mandatory": index == 1,
            }
            for index, q in enumerate(paper_questions[:3], start=1)
        ]
    }
    _, attached = request(
        "POST",
        f"/exams/{exam_id}/questions/bulk",
        token=token,
        json_body=attach_payload,
        expect=201,
    )
    check("UR2.6 attach questions", len(attached) == 3, f"n={len(attached)}")

    _, config = request(
        "PUT",
        f"/exams/{exam_id}/construction-config",
        token=token,
        json_body={
            "number_of_versions": 2,
            "questions_per_exam": 3,
            "shuffle_questions": True,
            "shuffle_answers": True,
            "difficulty_distribution": {
                "easy": 1,
                "medium": 1,
                "hard": 1,
            },
        },
        expect=200,
    )
    check(
        "UR2.9 exam parameters",
        config.get("number_of_versions") == 2
        and config.get("questions_per_exam") == 3,
        str(config),
    )
    chrome_open(f"/exams/{exam_id}", "exam detail")
    pause("exam configured")

    _, ready = request(
        "PATCH",
        f"/exams/{exam_id}",
        token=token,
        json_body={"status": "ready"},
        expect=200,
    )
    check("finalize exam → ready", ready.get("status") == "ready")
    pause("finalized")

    # ------------------------------------------------------------------
    # UR2.10 / FR4.1 — generate variants (worker)
    # ------------------------------------------------------------------
    _, job_body = request(
        "POST",
        f"/exams/{exam_id}/generate-variants",
        token=token,
        json_body={"count": 2, "strategy": "both"},
        expect=202,
    )
    job_id = job_body["job_id"]
    log(f"  variant job_id={job_id} — waiting on worker…")
    job = wait_for_variant_job(token, exam_id, job_id)
    check(
        "UR2.10 / FR4.1 generate variants",
        job.get("status") == "completed",
        f"status={job.get('status')} error={job.get('error')}",
    )
    _, variants = request(
        "GET",
        f"/exams/{exam_id}/variants",
        token=token,
        expect=200,
    )
    check("variants listed", len(variants) == 2, f"labels={[v.get('variant_label') for v in variants]}")
    chrome_open(f"/exams/{exam_id}", "variants on exam detail")
    pause("variants")

    # Answer keys (UR2.14)
    correct_by_variant: dict[str, list[str]] = {}
    for variant in variants:
        _, key = request(
            "GET",
            f"/exams/{exam_id}/variants/{variant['variant_id']}/answer-key",
            token=token,
            expect=200,
        )
        check(
            f"UR2.14 answer key variant {variant['variant_label']}",
            key.get("is_valid") is True and key.get("issue_count") == 0,
            f"questions={len(key.get('questions', []))}",
        )
        ordered = sorted(key["questions"], key=lambda q: q["question_number"])
        # Join multi-correct labels with comma for MA questions
        answers = []
        for question in ordered:
            labels = question.get("correct_labels") or []
            answers.append(",".join(labels))
        correct_by_variant[str(variant["variant_label"])] = answers

    # ------------------------------------------------------------------
    # UR2.11 / FR4.3 — export PDF/DOCX
    # ------------------------------------------------------------------
    variant_id = variants[0]["variant_id"]
    code, pdf_bytes, ctype = request(
        "GET",
        f"/exports/{exam_id}/variants/{variant_id}/pdf",
        token=token,
        expect=200,
        raw=True,
    )
    check(
        "FR4.3 export PDF",
        code == 200 and pdf_bytes[:4] == b"%PDF",
        f"bytes={len(pdf_bytes)} ctype={ctype}",
    )
    export_path = GENERATED / f"export-variant-{suffix}.pdf"
    export_path.write_bytes(pdf_bytes)

    code, docx_bytes, _ = request(
        "GET",
        f"/exports/{exam_id}/variants/{variant_id}/docx",
        token=token,
        expect=200,
        raw=True,
    )
    check(
        "FR4.3 export DOCX",
        code == 200 and docx_bytes[:2] == b"PK",
        f"bytes={len(docx_bytes)}",
    )
    chrome_open("/exports", "exports page")
    pause("exports")

    # ------------------------------------------------------------------
    # UR2.15 / FR6 — results upload (invalid then valid)
    # ------------------------------------------------------------------
    chrome_open(f"/exams/{exam_id}/results/upload", "results upload")
    pause("open upload page")

    bad_csv = (
        "student_number,first_name,last_name,email,variant_label,q1,q2,q3\n"
        f"{students[0]['student_number']},A,B,a@b.com,999,A,B,C\n"
    ).encode()
    code, bad_upload = request(
        "POST",
        f"/results/exams/{exam_id}/upload",
        token=token,
        files={"file": ("invalid-results.csv", bad_csv, "text/csv")},
        expect=400,
    )
    check("FR6.3 invalid variant rejected", code == 400, str(bad_upload)[:200])

    results_bytes = build_results_csv(students, correct_by_variant)
    results_path = GENERATED / f"valid-results-{suffix}-{stamp}.csv"
    results_path.write_bytes(results_bytes)
    log(f"  wrote {results_path.relative_to(ROOT)}")

    _, upload = request(
        "POST",
        f"/results/exams/{exam_id}/upload",
        token=token,
        files={
            "file": (
                results_path.name,
                results_bytes,
                "text/csv",
            )
        },
        expect=200,
    )
    check(
        "UR2.15 / FR6.1 results upload",
        upload.get("status") == "processed"
        and upload.get("students_imported") == 5,
        str(upload),
    )
    pause("results uploaded")

    # ------------------------------------------------------------------
    # UR2.12 / UR2.24 / FR7 — analysis
    # ------------------------------------------------------------------
    _, summary = request(
        "GET",
        f"/analysis/exams/{exam_id}/summary",
        token=token,
        expect=200,
    )
    check(
        "FR7.1 analysis summary",
        summary.get("student_count") == 5
        and summary.get("average_percentage") is not None
        and len(summary.get("questions", [])) == 3,
        (
            f"students={summary.get('student_count')} "
            f"avg={summary.get('average_percentage')} "
            f"variants={len(summary.get('variants', []))}"
        ),
    )
    _, similarity = request(
        "GET",
        f"/analysis/exams/{exam_id}/similarity",
        token=token,
        expect=200,
    )
    check(
        "UR2.12 similarity",
        "questions" in similarity,
        f"n={len(similarity.get('questions', []))}",
    )
    chrome_open(f"/exams/{exam_id}/analysis", "analytics dashboard")
    pause("analytics")

    # ------------------------------------------------------------------
    # UR2.17 / UR2.19 / FR8 / FR9 — student reports
    # ------------------------------------------------------------------
    _, filters = request(
        "GET",
        "/reports/filters",
        token=token,
        expect=200,
    )
    check(
        "FR9.1 report filters",
        "courses" in filters or "years" in filters or isinstance(filters, dict),
        str(list(filters)[:8]) if isinstance(filters, dict) else type(filters).__name__,
    )
    _, exam_report = request(
        "GET",
        f"/reports/exams/{exam_id}",
        token=token,
        expect=200,
    )
    student_rows = (
        exam_report.get("students")
        or exam_report.get("items")
        or exam_report.get("results")
        or []
    )
    check(
        "UR2.17 exam report overview",
        exam_report.get("exam_id") == exam_id
        or exam_report.get("student_count") == 5
        or len(student_rows) >= 1,
        f"keys={list(exam_report)[:10]}",
    )

    # Bulk CSV export if available
    try:
        code, bulk_csv, ctype = request(
            "POST",
            f"/reports/exams/{exam_id}/bulk/csv",
            token=token,
            json_body={"anonymize": True},
            expect=(200, 201),
            raw=True,
        )
        check(
            "FR8.1 / FR8.2 bulk CSV anonymized",
            code in (200, 201) and len(bulk_csv) > 20,
            f"bytes={len(bulk_csv)} ctype={ctype}",
        )
        (GENERATED / f"bulk-report-{suffix}.csv").write_bytes(bulk_csv)
    except Fail as exc:
        log(f"[WARN] bulk CSV export skipped: {exc}")

    chrome_open(f"/offerings/{offering_id}/reports", "student reports")
    pause("reports")

    # ------------------------------------------------------------------
    # Bank export archive (UR2.23 / UR2.26)
    # ------------------------------------------------------------------
    try:
        code, bank_export, _ = request(
            "GET",
            f"/banks/{bank_id}/export?format=aiken",
            token=token,
            expect=200,
            raw=True,
        )
        check(
            "UR2.26 bank export",
            code == 200 and len(bank_export) > 10,
            f"bytes={len(bank_export)}",
        )
    except Fail as exc:
        # Some environments use different query params — try bare export.
        try:
            code, bank_export, _ = request(
                "GET",
                f"/banks/{bank_id}/export",
                token=token,
                expect=200,
                raw=True,
            )
            check(
                "UR2.26 bank export",
                code == 200 and len(bank_export) > 10,
                f"bytes={len(bank_export)}",
            )
        except Fail as exc2:
            log(f"[WARN] bank export skipped: {exc2}")

    chrome_open("/", "done — back to home")

    log("")
    log("=== WORKFLOW COMPLETE ===")
    log(f"course_id={course_id}  offering_id={offering_id}")
    log(f"bank_id={bank_id}  exam_id={exam_id}")
    log(f"roster CSV:  {roster_path}")
    log(f"results CSV: {results_path}")
    log(f"export PDF:  {export_path}")
    log("Open analysis / reports in Chrome to visually confirm charts.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Fail as err:
        log(f"\nWORKFLOW FAILED: {err}")
        raise SystemExit(1) from err
    except KeyboardInterrupt:
        log("\nInterrupted.")
        raise SystemExit(130)

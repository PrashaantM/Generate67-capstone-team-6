"""Student PII retention primitives for FR12.1 application-level controls."""

from typing import Any

from app.services.audit_log import write_audit_log_strict
from app.services.student_identity import is_canonical_anonymous_id


PII_FIELDS = ("student_number", "first_name", "last_name", "email")
RETAINED_DATA = (
    "student_id",
    "anonymous_id",
    "offering_roster",
    "variant_assignments",
    "exam_results",
    "question_responses",
    "analytics_history",
)


class StudentRetentionNotFoundError(LookupError):
    """Requested canonical student identity does not exist."""


class StudentRetentionIneligibleError(ValueError):
    """Retention gate does not currently permit a student PII scrub."""


class OfferingRetentionNotFoundError(LookupError):
    """Requested course offering does not exist."""


class OfferingRetentionIneligibleError(ValueError):
    """Retention gate does not currently permit offering-level PII scrub."""


def _present(value: Any) -> bool:
    return value is not None and str(value).strip() != ""


def _row_dict(row: Any) -> dict[str, Any]:
    return dict(row) if row is not None else {}


def fields_present(student: dict[str, Any]) -> list[str]:
    return [field for field in PII_FIELDS if _present(student.get(field))]


async def _load_student(db, anonymous_id: str, *, for_update: bool = False):
    lock = " FOR UPDATE" if for_update else ""
    return await db.fetchrow(
        f"""
        SELECT
            student_id,
            anonymous_id,
            student_number,
            first_name,
            last_name,
            email,
            pii_scrubbed_at,
            pii_scrubbed_by
        FROM student
        WHERE anonymous_id = $1{lock}
        """,
        anonymous_id,
    )


async def _load_offering_statuses(
    db,
    student_id: int,
    *,
    for_update: bool = False,
):
    lock = " FOR UPDATE OF o" if for_update else ""
    return await db.fetch(
        f"""
        SELECT
            o.offering_id,
            c.course_code,
            o.term,
            o.year,
            o.section,
            o.end_date,
            CASE
                WHEN o.end_date IS NULL THEN NULL
                ELSE (o.end_date + INTERVAL '12 months')::date
            END AS eligible_on,
            (
                o.end_date IS NOT NULL
                AND CURRENT_DATE >= (o.end_date + INTERVAL '12 months')::date
            ) AS eligible
        FROM offering_roster r
        JOIN course_offering o ON o.offering_id = r.offering_id
        JOIN course c ON c.course_id = o.course_id
        WHERE r.student_id = $1
        ORDER BY o.offering_id{lock}
        """,
        student_id,
    )


async def _load_offering(db, offering_id: int, *, for_update: bool = False):
    lock = " FOR UPDATE OF o" if for_update else ""
    return await db.fetchrow(
        f"""
        SELECT
            o.offering_id,
            c.course_code,
            o.term,
            o.year,
            o.section,
            o.end_date,
            CASE
                WHEN o.end_date IS NULL THEN NULL
                ELSE (o.end_date + INTERVAL '12 months')::date
            END AS eligible_on,
            (
                o.end_date IS NOT NULL
                AND CURRENT_DATE >= (o.end_date + INTERVAL '12 months')::date
            ) AS eligible
        FROM course_offering o
        JOIN course c ON c.course_id = o.course_id
        WHERE o.offering_id = $1{lock}
        """,
        offering_id,
    )


async def _load_offering_students(
    db,
    offering_id: int,
    *,
    for_update: bool = False,
):
    lock = " FOR UPDATE OF s" if for_update else ""
    return await db.fetch(
        f"""
        SELECT
            s.student_id,
            s.anonymous_id,
            s.student_number,
            s.first_name,
            s.last_name,
            s.email,
            s.pii_scrubbed_at,
            s.pii_scrubbed_by
        FROM offering_roster r
        JOIN student s ON s.student_id = r.student_id
        WHERE r.offering_id = $1
        ORDER BY s.student_id{lock}
        """,
        offering_id,
    )


def _offering_payload(row: Any) -> dict[str, Any]:
    item = _row_dict(row)
    eligible = bool(item.get("eligible"))
    if item.get("end_date") is None:
        reason = "Offering has no end date, so retention eligibility cannot be established."
    elif eligible:
        reason = "Retention window has elapsed."
    else:
        reason = "Offering is still inside the 12-calendar-month retention window."

    return {
        "offering_id": int(item["offering_id"]),
        "course_code": str(item["course_code"]),
        "term": str(item["term"]),
        "year": int(item["year"]),
        "section": str(item["section"]),
        "end_date": item.get("end_date"),
        "eligible_on": item.get("eligible_on"),
        "eligible": eligible,
        "reason": reason,
    }


def build_student_preview(
    student_row: Any,
    offering_rows: list[Any],
) -> dict[str, Any]:
    student = _row_dict(student_row)
    anonymous_id = student.get("anonymous_id")

    if not is_canonical_anonymous_id(anonymous_id):
        raise StudentRetentionIneligibleError(
            "Student does not have a canonical anonymous identity."
        )

    offerings = [_offering_payload(row) for row in offering_rows]
    already_scrubbed = student.get("pii_scrubbed_at") is not None
    present = fields_present(student)

    if already_scrubbed:
        eligible = True
        reason = "Student PII has already been scrubbed."
    elif not offerings:
        eligible = False
        reason = (
            "No linked offering history is available to establish retention eligibility."
        )
    elif any(not item["eligible"] for item in offerings):
        eligible = False
        reason = (
            "At least one linked offering is undated or still inside the "
            "12-calendar-month retention window."
        )
    else:
        eligible = True
        reason = "All linked offerings are outside the retention window."

    return {
        "student_id": int(student["student_id"]),
        "anonymous_id": str(anonymous_id),
        "eligible": eligible,
        "already_scrubbed": already_scrubbed,
        "pii_scrubbed_at": student.get("pii_scrubbed_at"),
        "fields_to_remove": [] if already_scrubbed else present,
        "retained_data": list(RETAINED_DATA),
        "reason": reason,
        "offerings": offerings,
    }


def _ineligible_student_status(student_row: Any, reason: str) -> dict[str, Any]:
    student = _row_dict(student_row)
    raw_anonymous_id = student.get("anonymous_id")
    safe_anonymous_id = (
        str(raw_anonymous_id)
        if is_canonical_anonymous_id(raw_anonymous_id)
        else "INVALID-ANONYMOUS-ID"
    )
    return {
        "student_id": int(student["student_id"]),
        "anonymous_id": safe_anonymous_id,
        "eligible": False,
        "already_scrubbed": student.get("pii_scrubbed_at") is not None,
        "pii_scrubbed_at": student.get("pii_scrubbed_at"),
        "fields_to_remove": fields_present(student),
        "retained_data": list(RETAINED_DATA),
        "reason": reason,
        "offerings": [],
    }


async def _preview_loaded_student(
    db,
    student_row: Any,
    *,
    for_update: bool = False,
) -> dict[str, Any]:
    student = _row_dict(student_row)
    try:
        offering_rows = await _load_offering_statuses(
            db,
            int(student["student_id"]),
            for_update=for_update,
        )
        return build_student_preview(student, list(offering_rows))
    except StudentRetentionIneligibleError as exc:
        return _ineligible_student_status(student, str(exc))


async def preview_student_retention(db, anonymous_id: str) -> dict[str, Any]:
    student = await _load_student(db, anonymous_id)
    if student is None:
        raise StudentRetentionNotFoundError("Student not found.")

    preview = await _preview_loaded_student(db, student)
    if not is_canonical_anonymous_id(preview["anonymous_id"]):
        raise StudentRetentionIneligibleError(preview["reason"])
    return preview


def _command_count(command_status: str | None) -> int:
    if not command_status:
        return 0
    try:
        return int(str(command_status).rsplit(" ", 1)[-1])
    except (TypeError, ValueError):
        return 0


async def _scrub_locked_student(
    db,
    *,
    student_row: Any,
    actor_user_id: int,
) -> dict[str, Any]:
    """Perform one already-authorized PII scrub inside the caller transaction."""

    student = _row_dict(student_row)
    student_id = int(student["student_id"])
    canonical_id = str(student["anonymous_id"])

    if not is_canonical_anonymous_id(canonical_id):
        raise StudentRetentionIneligibleError(
            "Student does not have a canonical anonymous identity."
        )

    audit_status = await db.execute(
        """
        UPDATE audit_log
        SET target_label = $2
        WHERE target_type = 'student'
          AND target_id = $1
          AND target_label IS DISTINCT FROM $2
        """,
        student_id,
        canonical_id,
    )
    audit_labels_redacted = _command_count(audit_status)

    upload_status = await db.execute(
        """
        UPDATE result_upload ru
        SET file_name = 'results-upload-' || ru.upload_id::text || '.csv'
        WHERE ru.upload_id IN (
            SELECT DISTINCT ser.upload_id
            FROM student_exam_result ser
            WHERE ser.student_id = $1
        )
          AND ru.file_name IS DISTINCT FROM (
            'results-upload-' || ru.upload_id::text || '.csv'
          )
        """,
        student_id,
    )
    upload_filenames_normalized = _command_count(upload_status)

    updated = await db.fetchrow(
        """
        UPDATE student
        SET student_number = NULL,
            first_name = NULL,
            last_name = NULL,
            email = NULL,
            pii_scrubbed_at = CURRENT_TIMESTAMP,
            pii_scrubbed_by = $2
        WHERE student_id = $1
          AND pii_scrubbed_at IS NULL
        RETURNING student_id, anonymous_id, pii_scrubbed_at
        """,
        student_id,
        actor_user_id,
    )

    if updated is None:
        raise RuntimeError("Student PII scrub did not update a row.")

    await write_audit_log_strict(
        db,
        action="admin.retention.student_pii_scrub",
        success=True,
        actor_user_id=actor_user_id,
        target_type="student",
        target_id=student_id,
        target_label=canonical_id,
        details=(
            "fields_removed=student_number,first_name,last_name,email;"
            "academic_history=retained"
        ),
    )

    return {
        "student_id": int(updated["student_id"]),
        "anonymous_id": str(updated["anonymous_id"]),
        "pii_scrubbed_at": updated["pii_scrubbed_at"],
        "audit_labels_redacted": audit_labels_redacted,
        "upload_filenames_normalized": upload_filenames_normalized,
    }


async def execute_student_retention(
    db,
    *,
    anonymous_id: str,
    actor_user_id: int,
) -> dict[str, Any]:
    """Scrub direct student PII while retaining academic/history relationships."""

    async with db.transaction():
        student = await _load_student(db, anonymous_id, for_update=True)
        if student is None:
            raise StudentRetentionNotFoundError("Student not found.")

        offering_rows = await _load_offering_statuses(
            db,
            int(student["student_id"]),
            for_update=True,
        )
        preview = build_student_preview(student, list(offering_rows))

        if preview["already_scrubbed"]:
            return {
                "student_id": preview["student_id"],
                "anonymous_id": preview["anonymous_id"],
                "scrubbed": False,
                "already_scrubbed": True,
                "pii_scrubbed_at": preview["pii_scrubbed_at"],
                "audit_labels_redacted": 0,
                "upload_filenames_normalized": 0,
                "message": "Student PII was already scrubbed; no mutation was needed.",
            }

        if not preview["eligible"]:
            raise StudentRetentionIneligibleError(preview["reason"])

        result = await _scrub_locked_student(
            db,
            student_row=student,
            actor_user_id=actor_user_id,
        )
        return {
            **result,
            "scrubbed": True,
            "already_scrubbed": False,
            "message": (
                "Direct student PII was scrubbed; canonical identity and "
                "academic/history relationships were retained."
            ),
        }


def build_offering_preview(
    offering_row: Any,
    student_previews: list[dict[str, Any]],
) -> dict[str, Any]:
    offering = _offering_payload(offering_row)

    students = [
        {
            "anonymous_id": preview["anonymous_id"],
            "eligible": bool(preview["eligible"]),
            "already_scrubbed": bool(preview["already_scrubbed"]),
            "fields_to_remove": list(preview["fields_to_remove"]),
            "reason": preview["reason"],
        }
        for preview in student_previews
    ]

    eligible_count = sum(
        1
        for preview in student_previews
        if preview["eligible"] and not preview["already_scrubbed"]
    )
    already_count = sum(
        1 for preview in student_previews if preview["already_scrubbed"]
    )
    skipped_count = len(student_previews) - eligible_count - already_count

    return {
        **offering,
        "students_total": len(student_previews),
        "students_eligible": eligible_count,
        "students_already_scrubbed": already_count,
        "students_skipped": skipped_count,
        "students": students,
    }


async def preview_offering_retention(
    db,
    offering_id: int,
) -> dict[str, Any]:
    offering = await _load_offering(db, offering_id)
    if offering is None:
        raise OfferingRetentionNotFoundError("Offering not found.")

    students = await _load_offering_students(db, offering_id)
    student_previews = [
        await _preview_loaded_student(db, student)
        for student in students
    ]
    return build_offering_preview(offering, student_previews)


async def execute_offering_retention(
    db,
    *,
    offering_id: int,
    actor_user_id: int,
) -> dict[str, Any]:
    """Atomically scrub every currently eligible student on an old offering."""

    async with db.transaction():
        offering = await _load_offering(db, offering_id, for_update=True)
        if offering is None:
            raise OfferingRetentionNotFoundError("Offering not found.")

        offering_status = _offering_payload(offering)
        if not offering_status["eligible"]:
            raise OfferingRetentionIneligibleError(offering_status["reason"])

        students = await _load_offering_students(
            db,
            offering_id,
            for_update=True,
        )

        total = len(students)
        scrubbed = 0
        already_scrubbed = 0
        skipped = 0
        audit_labels_redacted = 0
        upload_filenames_normalized = 0

        for student in students:
            preview = await _preview_loaded_student(
                db,
                student,
                for_update=True,
            )

            if preview["already_scrubbed"]:
                already_scrubbed += 1
                continue

            if not preview["eligible"]:
                skipped += 1
                continue

            result = await _scrub_locked_student(
                db,
                student_row=student,
                actor_user_id=actor_user_id,
            )
            scrubbed += 1
            audit_labels_redacted += result["audit_labels_redacted"]
            upload_filenames_normalized += result["upload_filenames_normalized"]

        await write_audit_log_strict(
            db,
            action="admin.retention.offering_pii_scrub",
            success=True,
            actor_user_id=actor_user_id,
            target_type="course_offering",
            target_id=offering_id,
            target_label=f"offering:{offering_id}",
            details=(
                f"students_total={total};students_scrubbed={scrubbed};"
                f"students_already_scrubbed={already_scrubbed};"
                f"students_skipped={skipped}"
            ),
        )

        return {
            "offering_id": offering_id,
            "students_total": total,
            "students_scrubbed": scrubbed,
            "students_already_scrubbed": already_scrubbed,
            "students_skipped": skipped,
            "audit_labels_redacted": audit_labels_redacted,
            "upload_filenames_normalized": upload_filenames_normalized,
            "message": (
                f"Scrubbed {scrubbed} eligible student(s); "
                f"kept {already_scrubbed} already-scrubbed record(s); "
                f"skipped {skipped} student(s) still inside a retention window."
            ),
        }


async def retention_overview(db) -> dict[str, int]:
    row = await db.fetchrow(
        """
        SELECT
            (SELECT COUNT(*) FROM student) AS students_total,
            (
                SELECT COUNT(*)
                FROM student s
                WHERE NULLIF(BTRIM(COALESCE(s.student_number, '')), '') IS NOT NULL
                   OR NULLIF(BTRIM(COALESCE(s.first_name, '')), '') IS NOT NULL
                   OR NULLIF(BTRIM(COALESCE(s.last_name, '')), '') IS NOT NULL
                   OR NULLIF(BTRIM(COALESCE(s.email, '')), '') IS NOT NULL
            ) AS students_with_pii,
            (
                SELECT COUNT(*)
                FROM student s
                WHERE s.pii_scrubbed_at IS NOT NULL
            ) AS students_scrubbed,
            (
                SELECT COUNT(*)
                FROM student s
                WHERE s.pii_scrubbed_at IS NULL
                  AND (
                    NULLIF(BTRIM(COALESCE(s.student_number, '')), '') IS NOT NULL
                    OR NULLIF(BTRIM(COALESCE(s.first_name, '')), '') IS NOT NULL
                    OR NULLIF(BTRIM(COALESCE(s.last_name, '')), '') IS NOT NULL
                    OR NULLIF(BTRIM(COALESCE(s.email, '')), '') IS NOT NULL
                  )
                  AND EXISTS (
                    SELECT 1
                    FROM offering_roster r
                    WHERE r.student_id = s.student_id
                  )
                  AND NOT EXISTS (
                    SELECT 1
                    FROM offering_roster r
                    JOIN course_offering o ON o.offering_id = r.offering_id
                    WHERE r.student_id = s.student_id
                      AND (
                        o.end_date IS NULL
                        OR CURRENT_DATE < (
                            o.end_date + INTERVAL '12 months'
                        )::date
                      )
                  )
            ) AS students_currently_eligible,
            (
                SELECT COUNT(*)
                FROM course_offering
            ) AS offerings_total,
            (
                SELECT COUNT(*)
                FROM course_offering o
                WHERE o.end_date IS NOT NULL
                  AND CURRENT_DATE >= (
                    o.end_date + INTERVAL '12 months'
                  )::date
            ) AS offerings_currently_eligible
        """
    )
    return {key: int(value or 0) for key, value in dict(row).items()}

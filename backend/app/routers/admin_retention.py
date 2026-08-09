"""
Admin endpoints for student PII scrub and offering retention (FR12.2).

Mounted at /api/v1/admin/retention/* so /admin/privacy stays the legal notice.
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth_utils import require_admin
from app.database import get_db
from app.schemas.admin_retention import (
    AnonymizeStudentRequest,
    AnonymizeStudentResponse,
    RetentionInventory,
    RetentionOverviewResponse,
    RetentionPolicyInfo,
    ScrubOfferingRequest,
    ScrubOfferingResponse,
)
from app.services.audit_log import write_audit_log
from app.services.student_pii_retention import offering_past_retention_window


router = APIRouter(prefix="/admin/retention", tags=["admin-retention"])


@router.get("/overview", response_model=RetentionOverviewResponse)
async def get_retention_overview(
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Inventory of student PII and offerings past the default retention window."""
    row = await db.fetchrow(
        """
        SELECT
            (SELECT COUNT(*) FROM student) AS students_total,
            (
                SELECT COUNT(*)
                FROM student
                WHERE (first_name IS NOT NULL AND BTRIM(first_name) <> '')
                   OR (last_name IS NOT NULL AND BTRIM(last_name) <> '')
            ) AS students_with_name,
            (
                SELECT COUNT(*)
                FROM student
                WHERE email IS NOT NULL AND BTRIM(email) <> ''
            ) AS students_with_email,
            (
                SELECT COUNT(*)
                FROM course_offering
                WHERE end_date IS NOT NULL
                  AND end_date < (CURRENT_DATE - INTERVAL '12 months')
            ) AS offerings_eligible_for_scrub,
            (
                SELECT COUNT(DISTINCT s.student_id)
                FROM offering_roster r
                JOIN student s ON s.student_id = r.student_id
                JOIN course_offering o ON o.offering_id = r.offering_id
                WHERE o.end_date IS NOT NULL
                  AND o.end_date < (CURRENT_DATE - INTERVAL '12 months')
                  AND (
                    (s.first_name IS NOT NULL AND BTRIM(s.first_name) <> '')
                    OR (s.last_name IS NOT NULL AND BTRIM(s.last_name) <> '')
                    OR (s.email IS NOT NULL AND BTRIM(s.email) <> '')
                  )
            ) AS students_with_pii_on_eligible_offerings
        """
    )
    return RetentionOverviewResponse(
        policy=RetentionPolicyInfo(),
        inventory=RetentionInventory(**dict(row)),
    )


@router.post("/anonymize-student", response_model=AnonymizeStudentResponse)
async def anonymize_student_pii(
    payload: AnonymizeStudentRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Clear student name/email; keep student_number and anonymous_id."""
    student_number = (payload.student_number or "").strip()
    email = (payload.email or "").strip().lower()
    if not student_number and not email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide student_number or email.",
        )

    if student_number:
        row = await db.fetchrow(
            """
            SELECT student_id, student_number, anonymous_id
            FROM student
            WHERE student_number = $1
            """,
            student_number,
        )
    else:
        row = await db.fetchrow(
            """
            SELECT student_id, student_number, anonymous_id
            FROM student
            WHERE LOWER(COALESCE(email, '')) = $1
            """,
            email,
        )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not found.",
        )

    result = await db.execute(
        """
        UPDATE student
        SET first_name = NULL,
            last_name = NULL,
            email = NULL
        WHERE student_id = $1
        """,
        row["student_id"],
    )
    rows_updated = int(str(result).split()[-1]) if result else 0

    await write_audit_log(
        db,
        action="admin.retention.anonymize_student",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="student",
        target_id=row["student_id"],
        target_label=row["student_number"],
        details=f"rows={rows_updated}",
    )
    return AnonymizeStudentResponse(
        student_id=row["student_id"],
        student_number=row["student_number"],
        anonymous_id=row["anonymous_id"],
        rows_updated=rows_updated,
    )


@router.post("/scrub-offering", response_model=ScrubOfferingResponse)
async def scrub_offering_student_pii(
    payload: ScrubOfferingRequest,
    current_user: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """
    Clear name/email for students on an offering past the retention window.

    Skips students still enrolled on any offering that is inside the window
    (or has no end_date). Use dry_run to preview; force to scrub early.
    """
    offering = await db.fetchrow(
        """
        SELECT offering_id, end_date, section, term, year
        FROM course_offering
        WHERE offering_id = $1
        """,
        payload.offering_id,
    )
    if offering is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Offering not found.",
        )

    eligible = offering_past_retention_window(
        offering["end_date"],
        retention_months=payload.retention_months,
    )
    if not eligible and not payload.force:
        return ScrubOfferingResponse(
            offering_id=offering["offering_id"],
            end_date=offering["end_date"],
            eligible=False,
            students_considered=0,
            students_scrubbed=0,
            students_skipped_active_elsewhere=0,
            dry_run=payload.dry_run,
            message=(
                "Offering is still inside the retention window "
                f"({payload.retention_months} months). Pass force=true to scrub anyway."
            ),
        )

    candidates = await db.fetch(
        """
        SELECT s.student_id, s.student_number, s.first_name, s.last_name, s.email
        FROM offering_roster r
        JOIN student s ON s.student_id = r.student_id
        WHERE r.offering_id = $1
          AND (
            (s.first_name IS NOT NULL AND BTRIM(s.first_name) <> '')
            OR (s.last_name IS NOT NULL AND BTRIM(s.last_name) <> '')
            OR (s.email IS NOT NULL AND BTRIM(s.email) <> '')
          )
        """,
        payload.offering_id,
    )

    to_scrub: list[int] = []
    skipped = 0
    for student in candidates:
        still_active = await db.fetchval(
            """
            SELECT EXISTS (
                SELECT 1
                FROM offering_roster r2
                JOIN course_offering o2 ON o2.offering_id = r2.offering_id
                WHERE r2.student_id = $1
                  AND r2.offering_id <> $2
                  AND (
                    o2.end_date IS NULL
                    OR o2.end_date >= (CURRENT_DATE - ($3::text || ' months')::interval)
                  )
            )
            """,
            student["student_id"],
            payload.offering_id,
            str(payload.retention_months),
        )
        if still_active:
            skipped += 1
        else:
            to_scrub.append(student["student_id"])

    scrubbed = 0
    if to_scrub and not payload.dry_run:
        result = await db.execute(
            """
            UPDATE student
            SET first_name = NULL,
                last_name = NULL,
                email = NULL
            WHERE student_id = ANY($1::int[])
            """,
            to_scrub,
        )
        scrubbed = int(str(result).split()[-1]) if result else 0
    elif to_scrub and payload.dry_run:
        scrubbed = len(to_scrub)

    await write_audit_log(
        db,
        action="admin.retention.scrub_offering",
        success=True,
        actor_user_id=int(current_user["sub"]),
        target_type="offering",
        target_id=offering["offering_id"],
        target_label=(
            f"{offering['section']} {offering['term']} {offering['year']}"
        ),
        details=(
            f"dry_run={payload.dry_run};force={payload.force};"
            f"months={payload.retention_months};"
            f"considered={len(candidates)};scrubbed={scrubbed};skipped={skipped}"
        ),
    )

    if payload.dry_run:
        message = (
            f"Dry run: would scrub {scrubbed} student(s); "
            f"skipped {skipped} still on a recent offering."
        )
    elif scrubbed:
        message = (
            f"Cleared name/email for {scrubbed} student(s); "
            f"skipped {skipped} still on a recent offering."
        )
    else:
        message = "No student PII left to scrub on this offering."

    return ScrubOfferingResponse(
        offering_id=offering["offering_id"],
        end_date=offering["end_date"],
        eligible=True,
        students_considered=len(candidates),
        students_scrubbed=scrubbed,
        students_skipped_active_elsewhere=skipped,
        dry_run=payload.dry_run,
        message=message,
    )

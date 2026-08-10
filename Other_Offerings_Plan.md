"Other Offerings" exam bucketing + report-filter bug fix
Context
Today the "Exams" tab in CoursesDashboard.jsx shows every exam for a course in one flat list (courseExams), regardless of which course offering/section it belongs to — list_exams is filtered only by course_id. There's no visual distinction between an exam in the offering you're currently working in vs. an exam left over in an archived offering, or one that belongs to a sibling section taught by a different co-instructor.
This change:

Splits the Exams column into "this offering's exams" (existing grid, unchanged) and a new bottom "Other Offerings" section with three sub-groups: exams from archived offerings, exams from other active sections, and exams from other sections that are themselves archived.
Lets those other-offering exams still be opened, duplicated as a fresh draft into your currently selected offering, and (for the exam's own archive lifecycle) archived/unarchived from the exam details page — except archived exams from a section you don't own, which become read-only w.r.t. archive state.
Fixes a bug where changing the Course/Year/Offering filter inside the embedded Student Reports tab silently moves the dashboard's main offering selector (used by Roster/Create Exam) out from under the user.
Key schema fact driving the design: course_offering has no per-section "instructor" column — course access is granted at the whole-course level (course.created_by_user_id + course_member). Per user decision, "instructor name" on a card is the creator of that exam (exam.created_by_user_id → user.first_name/last_name), and the "cannot archive/unarchive" restriction for another section's already-archived exam is enforced as a real creator-based permission check, not just a hidden button.

Backend changes (backend/app/routers/exams.py, backend/app/schemas/exams.py)
1. ExamListItemResponse + list_exams query — add the fields needed to bucket/label other-offering cards:

Schema: add offering_section: str, offering_term: str, offering_year: int, created_by_first_name: str, created_by_last_name: str.
SQL in list_exams (exams.py:486-547): select co.section AS offering_section, co.term AS offering_term, co.year AS offering_year from the existing course_offering co join, and join "user" u ON u.user_id = e.created_by_user_id to select u.first_name AS created_by_first_name, u.last_name AS created_by_last_name.
2. Duplicate into a target offering — ExamDuplicateRequest (schemas/exams.py:38-52): add target_offering_id: Optional[int] = Field(default=None, gt=0).

In duplicate_exam (exams.py:1148-1449): after _ensure_exam_course_is_active(source), resolve effective_offering_id = source["offering_id"]; if payload.target_offering_id is set and differs from the source's offering, call await _require_owned_offering(db, payload.target_offering_id, user_id, require_active=True) (existing helper, exams.py:157-206) and set effective_offering_id to it. Use effective_offering_id everywhere source["offering_id"] is currently used for the new row (the INSERT's offering_id, and _generate_duplicate_title(db, effective_offering_id, ...) for both the initial title and the retry-loop regeneration) so uniqueness is checked against the target offering's existing titles, not the source's.
3. Relax + tighten unarchive_exam (exams.py:948-1022): replace the current unconditional _ensure_exam_course_is_active(existing_exam) call with:

if existing_exam["course_status"] == "archived":
    raise HTTPException(status.HTTP_409_CONFLICT, "Archived courses cannot be modified")
if existing_exam["offering_status"] == "active" and existing_exam["created_by_user_id"] != user_id:
    raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the instructor who archived this exam can unarchive it")
This lifts the old offering-archived block (an exam in an archived offering can now be unarchived by any course-access user, matching the "archived offering" bucket's unrestricted behavior) while adding the new rule that blocks unarchiving someone else's already-archived exam in a still-active offering (the "other section, archived by another instructor" bucket). Note update_exam's archiving transition (exams.py:752-754) already skips this check entirely, so the forward archive direction needs no change.

Frontend changes
4. New component frontend/src/components/dashboard/OtherOfferingsSection.jsx (+ .module.css), rendered by CoursesDashboard.jsx directly below the existing CourseExamCards in the "Exams" tab (~line 1823-1833), only when it has exams to show.
Props: exams (pre-filtered to "not this offering"), currentOffering, onOpenExam, onDuplicated.
Bucketing per exam (uses the new offering_status, offering_section/term/year, created_by_*, status, created_by_user_id fields):

Archived Offerings: offering_status === 'archived'. Label via existing formatOfferingLabel() util (frontend/src/utils/offering.js) — reuse rather than reinventing the "Term Year · Section N" format.
Other Sections: offering_status === 'active' && status !== 'archived'. Shows Section {offering_section} + {created_by_first_name} {created_by_last_name}.
Other Sections (Archived): offering_status === 'active' && status === 'archived'. Same label plus an "Archived" badge (reuse StatusBadge or a small pill like CourseExamCards's overridePill).
Each row is a thin card: one line (title + the bucket-specific meta inline, e.g. Midterm 1 · Section 002 · Jordan Lee), clickable to call onOpenExam(exam) (same handler prop shape as CourseExamCards), plus a small "Duplicate" IconButton. New CSS should follow CourseExamCards.module.css's .card/.cardMain pattern but with reduced vertical padding/font-size so it renders as a single compact row instead of the 3-row card.
Duplicate action: mirrors the existing Keep/Discard-Variants confirmation already implemented twice (ExamDetailPage.jsx:872-901, ExamListView.jsx duplicate handlers) — same modal copy/behavior, third mirrored instance here per the codebase's existing "entry points can't drift" convention. Calls duplicateExam(examId, { keep_variants, target_offering_id: currentOffering.offering_id }) (client.js's duplicateExam already forwards arbitrary body fields, no client.js change needed) and on success navigates to /exams/${newExamId} with state: { freshlyCreated: true, duplicated: true }, matching ExamDetailPage's existing pattern.
5. CoursesDashboard.jsx Exams tab wiring (~line 1804-1834): split courseExams into:

const currentOfferingExams = currentOffering
  ? courseExams.filter(e => String(e.offering_id) === String(currentOffering.offering_id))
  : courseExams
const otherOfferingExams = currentOffering
  ? courseExams.filter(e => String(e.offering_id) !== String(currentOffering.offering_id))
  : []
Pass currentOfferingExams to the existing CourseExamCards (unchanged otherwise) and render <OtherOfferingsSection exams={otherOfferingExams} .../> beneath it when non-empty. Leave the Analytics tab's CourseExamCards (analyticsExams) untouched — the spec scopes this to the Exams column only.
6. ExamDetailPage.jsx — replace the always-shown Archive button (lines 947-963) with a status-conditional Archive/Unarchive pair:

Destructure user from useAuth() (currently only role is destructured, line 73).
If exam.status !== 'archived': show existing Archive button/handleArchiveExam unchanged.
If exam.status === 'archived': show an Unarchive IconButton (icon already exists: ICONS.unarchive) calling a new handleUnarchiveExam() that mirrors ExamListView.jsx's handleUnarchive (calls unarchiveExam(examId), needs adding to the api/client import list, updates local exam state and shows a success message). Disable it with a tooltip when:exam.course_status === 'archived' → "Course is archived — unarchive the course first" (matches ExamListView's existing copy)
else exam.offering_status === 'active' && Number(exam.created_by_user_id) !== Number(user?.user_id) → "Only the instructor who archived this exam can unarchive it" This mirrors the new backend rule client-side; the backend 403 is the real enforcement, this is just for a good disabled/tooltip UX instead of a raw error toast.
7. Report-filter bug fix (CoursesDashboard.jsx) — root cause: handleReportContextChange (lines 731-755) calls setSelectedOfferingId(offeringId) for the same-course case, and selectedOfferingId is the single piece of state that also drives currentOffering (used by the sidebar offering selector, Roster tab, and Create Exam). Changing the embedded Student Reports filter therefore silently relocates the "actual" offering everywhere else on the page.
Fix: decouple report-view offering selection from the main one.

Add const [reportOfferingId, setReportOfferingId] = useState(null).
Add const reportOffering = offerings.find(o => String(o.offering_id) === String(reportOfferingId)) || currentOffering (falls back to the main selection by default, and still allows an explicitly-picked archived offering per the existing "historical terms remain valid reporting cohorts" comment at line 456-459).
In handleReportContextChange's same-course branch (line 737-741): replace setSelectedOfferingId(offeringId) with setReportOfferingId(offeringId). Leave the cross-course branch (742-755) as-is — switching courses via the report filter is a real context switch, not "just a filter", so it's fine (and unavoidable) for the sidebar to initialize to that course's requested offering; additionally reset setReportOfferingId(null) there so a stale pointer doesn't leak into the new course.
Also reset setReportOfferingId(null) in selectCourse() (line 721-729) for the same reason.
Update the Reports-tab render (lines 1757-1767) to key off reportOffering instead of currentOffering for both the presence guard and the offeringId prop passed to StudentReportsPage.
Files touched
backend/app/schemas/exams.py
backend/app/routers/exams.py
frontend/src/pages/CoursesDashboard.jsx
frontend/src/pages/ExamDetailPage.jsx
frontend/src/components/dashboard/OtherOfferingsSection.jsx (new)
frontend/src/components/dashboard/OtherOfferingsSection.module.css (new)
Verification
Backend: extend backend/tests/ (unit/integration) coverage for list_exams new fields, duplicate_exam with target_offering_id (including cross-offering title-collision retry), and unarchive_exam's new course-archived/creator-mismatch rules (403 vs 409 vs success cases).
Frontend: add/extend Vitest specs (frontend/src/tests/) for OtherOfferingsSection bucketing logic (archived offering / other-active-section / other-archived-section) and for ExamDetailPage's Archive/Unarchive gating by creator + offering status, following the existing CSS-module-class-lookup + within() conventions used in CourseExamCards.test.jsx.
Manual: run the app (/run), archive an offering with exams and confirm they move to "Other Offerings → Archived Offerings"; create a second section with an exam, confirm it shows under "Other Sections" with the creator's name; archive that other-section exam and confirm it moves to the read-only "Other Sections (Archived)" group with Unarchive disabled on its detail page; duplicate an other-offering exam and confirm the new draft lands in the currently selected offering; change the Student Reports course/offering filter and confirm the sidebar's own offering selector and Roster/Create Exam context stay put.

# Instructor Course Workflow Fixes

## Context

Several gaps exist in the instructor course workflow: there's no direct path from a course to its question banks, back-navigation from the "New Exam" page loses the selected course, the Course Details section has no way to view a course's assigned question banks, and an instructor can mark a draft exam "Ongoing" or "Graded" via a cosmetic status override that isn't gated on the exam actually being finalized. This document describes the five fixes so they can be implemented as a checklist. It reuses existing patterns/functions already established in the codebase rather than introducing new ones.

Stack: React (Vite) SPA, `react-router-dom` v6. No global "selected course" store — the selected course is carried as the `?course=<id>` query param on the root route (`/`), read via `useSearchParams` in `CoursesDashboard.jsx`. The established back-navigation convention used everywhere else in the app (`ExamDetailPage.jsx:745`, `ExamListView.jsx:612`, `QuestionBanks.jsx:354`, `OfferingRoster.jsx:394`, etc.) is a `Breadcrumbs`/link back to `` `/?course=${courseId}` ``. `NewExamPage.jsx` is the one outlier that doesn't follow this.

---

## 1. "Assign Question Bank" button next to "Create Exam"

**File:** `frontend/src/pages/CoursesDashboard.jsx` (`examsViewHeader`, ~line 997-1010)

Add a second button beside the existing `Create Exam` button (line 1000-1002) that navigates to the already-existing course-scoped Question Banks page:

```jsx
<button type="button" className={styles.assignBankBtn} onClick={() => navigate(`/courses/${selectedCourseId}/banks`)}>
  Assign Question Bank
</button>
```

Route already exists: `/courses/:courseId/banks` → `QuestionBanks.jsx` (`App.jsx:114`). Add a matching style class in `CoursesDashboard.module.css` (reuse/mirror `createExamBtn`'s styling, don't invent a new visual style).

## 2. Back navigation from Question Banks page

`QuestionBanks.jsx:344-359` builds its `Breadcrumbs` back-link as `` `/?course=${courseId}` ``, but that crumb was only included in the array when `selectedOffering` had already resolved from an `offeringId` search param — which the new Assign Question Bank button (item 1) doesn't pass. Browser-testing the button surfaced this: the crumb silently disappeared and back-navigation fell through to the generic Courses list instead of the originating course.

**Fix (implemented):** always include the course-scoped crumb, using the offering label when known and falling back to the label `Course Details` (matching the existing fallback label in `Layout.jsx:113`) when it isn't:

```jsx
{
  label: selectedOffering
    ? `${selectedOffering.term} ${selectedOffering.year} · Section ${selectedOffering.section}`
    : 'Course Details',
  to: `/?course=${courseId}`,
}
```

## 3. Fix back navigation from New Exam page

**Files:** `frontend/src/pages/CoursesDashboard.jsx` (`handleCreateExam`, line 596-606), `frontend/src/pages/NewExamPage.jsx`

Currently `handleCreateExam` passes only `offeringId`/`offeringLabel` via `location.state`, and `NewExamPage.jsx` hardcodes its breadcrumb and Cancel button to `/exams` (`ExamListView.jsx`, "Manage Exams" heading) instead of back to the course.

- In `handleCreateExam` (`CoursesDashboard.jsx:596-606`), add `courseId: selectedCourseId` to the `location.state` payload alongside the existing `offeringId`/`offeringLabel`.
- In `NewExamPage.jsx`, read `const courseId = location.state?.courseId`, then follow the same breadcrumb convention used in `ExamDetailPage.jsx:742-748`:

```jsx
<Breadcrumbs items={[
  { label: 'Exams', to: '/exams' },
  { label: offeringLabel || 'Course', to: courseId ? `/?course=${courseId}` : '/exams' },
  { label: 'New Exam' },
]} />
```

- Update the Cancel handler (`NewExamPage.jsx:99`) from `onCancel={() => navigate('/exams')}` to `onCancel={() => navigate(courseId ? `/?course=${courseId}` : '/exams')}`.
- Leave the existing `if (!offeringId) return <Navigate to="/exams" replace />` guard (line 28-30) as-is — that's an unrelated edge case (page loaded without router state) not part of this request.

## 4. "Question Banks" button + panel in Course Details

**File:** `frontend/src/pages/CoursesDashboard.jsx` (tab buttons at line 773-801, content switch at line 933-1010)

- Add a new tab button labeled `Question Banks` **to the left of** `Student Roster` in the `viewTabs` block (before line 774), following the exact same pattern as the existing three buttons (`disabled={!selectedCourseId}`, `aria-pressed`, `onClick={() => setActiveView('banks')}`).
- Add a new branch in the content switch, positioned before the `activeView === 'roster'` branch (~line 947), following the `embedded` prop convention used by `OfferingRoster`/`StudentReportsPage`:

```jsx
: activeView === 'banks' ? (
  <CourseQuestionBanksPanel embedded courseId={selectedCourseId} offeringId={currentOffering?.offering_id} />
)
```

- Create `frontend/src/components/dashboard/CourseQuestionBanksPanel.jsx` (new, small component — do **not** try to lift `BankTable`/`BankTableRow` out of `QuestionBanksOverview.jsx`; they're tightly coupled to that page's local selection/assignment state). Reuse existing data-fetch functions from `frontend/src/api/question_bank.js`:
  - `fetchQuestionBanks(courseId)` — all banks for the course, and/or
  - `fetchOfferingBanks(offeringId)` — banks assigned to the current offering (mirrors how Roster/Reports are offering-scoped)
- Render a simple table matching the column set used in `QuestionBanksOverview.jsx`'s `BankTable` (Name, Questions, Status, Actions), styled to fit the second/bottom section the way `OfferingRoster`/`StudentReportsPage` do. Row click or an "Open" action navigates to the bank detail route (`/banks/:bankId`, same route `QuestionBanks.jsx` cards link to).

## 5. Require finalization before "Ongoing"/"Graded"

Note: "Ongoing"/"Graded" are **not** real exam statuses — they're a purely cosmetic, instructor-only, client-side override stored in `localStorage` (`CourseExamCards.jsx:19-21`, `EXAM_OVERRIDES_STORAGE_KEY` in `CoursesDashboard.jsx:32`), toggled via "Mark Ongoing"/"Mark Graded" buttons. They're currently togglable regardless of the exam's real `status`, including `draft`. (The real backend exam-status lifecycle already fully guards against a draft exam becoming `completed` directly — see `backend/app/routers/exams.py:382-390` — so this fix is frontend-only, on the override toggle.)

**Files:** `frontend/src/components/dashboard/CourseExamCards.jsx`, `frontend/src/pages/CoursesDashboard.jsx`

- In `CourseExamCards.jsx`, change the two toggle button `onClick` handlers (lines 102, 110) to pass the whole `exam` object instead of just `exam.exam_id`, so the caller can check status:

```jsx
onClick={() => onToggleOverride(exam, 'ongoing')}
...
onClick={() => onToggleOverride(exam, 'graded')}
```

- In `CoursesDashboard.jsx`, update `handleToggleExamOverride` (line 608-615) to accept the exam object and reject the toggle when the exam hasn't been finalized yet, reusing the app's global toast pattern (`useNotify` from `frontend/src/context/NotificationContext.jsx`, already used this way in `QuestionBankDetailPage.jsx:399`):

```jsx
function handleToggleExamOverride(exam, key) {
  if (exam.status === 'draft') {
    notify.error('Finalize this exam before marking it Ongoing or Graded.')
    return
  }
  setExamOverrides((current) => {
    const existing = current[exam.exam_id] || {}
    const next = { ...current, [exam.exam_id]: { ...existing, [key]: !existing[key] } }
    saveExamOverrides(next)
    return next
  })
}
```

- Add `import { useNotify } from '../context/NotificationContext'` and `const notify = useNotify()` near the top of the `CoursesDashboard` component.

---

## Verification

1. Frontend dev server: `cd frontend && npm run dev`, log in as an instructor, select/create a course.
2. **Item 1/2:** Confirm "Assign Question Bank" appears next to "Create Exam"; click it → lands on `/courses/:id/banks`; click its back breadcrumb → returns to `/` with the same course selected.
3. **Item 3:** Click "Create Exam" → New Exam page; click breadcrumb and Cancel separately → both return to the courses page with the same course selected (not `/exams`/"Manage Exams").
4. **Item 4:** Click new "Question Banks" tab in Course Details → verify it shows the course's assigned banks in table form in the bottom panel, same as Roster/Reports/Analytics do.
5. **Item 5:** On a `draft` exam card, click "Mark Ongoing" or "Mark Graded" → verify a toast error appears ("Finalize this exam before marking it Ongoing or Graded.") and the override does *not* toggle. Finalize the exam, retry → toggle succeeds normally.
6. Run existing frontend tests if present (`npm test` in `frontend/`) to check for regressions in `CoursesDashboard`, `NewExamPage`, `CourseExamCards`.

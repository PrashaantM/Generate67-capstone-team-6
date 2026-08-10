## Date Range (8/4 - 8/9)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(Au4-Aug9).png)

| Date | Est. Hours | Basis |
|---|---|---|
| Tue 8/4 | ~10.98 | Course/QB back-nav fixes in the early morning, continuing through late-morning PR reviews, then an evening block (roughly 5:30–10pm) covering theme work and design-token cleanup |
| Wed 8/5 | ~6.26 | Afternoon-into-night block (roughly 2pm–11:40pm) covering theme tokenization/contrast fixes and the Question Form/Respondus feedback-points feature (PR#625) |
| Thu 8/6 | ~20 | Overnight-into-morning block (12:20–9:20am) covering the admin overview/audit PRs and password-reset hardening, plus an evening block (3–7pm) on the offering→course-scoped question-bank backend refactor and the start of the exam-workflow redesign |
| Fri 8/7 | ~6.68 | Afternoon-into-night block (12pm–11:50pm) covering the performance/hardening sweep (worker fixes, CSV caps, N+1/pagination, ESLint+CI lint gate) and PR#647 |
| Sat 8/8 | ~10.22 | Full-day block covering the exam-page redesign, the large "Instructions editing" batch and Generate67 rebrand, the Exports page redesign, and PR#662/#667/#670 |
| Sun 8/9 | ~22 | Overnight-into-morning block covering the codebase-health audit (PR#682) and worker production scalability (PR#683), plus afternoon/evening work on PR#680/#688/#671, manual-test fixes, and the Course Offering dropdown/Other Offerings work |
| **Total** | **~76.14** | Sum of daily work blocks; a lower bound that excludes any unlogged offline work (manual testing, review reading, meetings) |

### Current Tasks (Provide sufficient detail)
  * Course Details / Question Bank Navigation Fixes (early 8/4)
    * Added an "Assign Question Bank" button and fixed New Exam back navigation, added a Question Banks tab to Course Details, required exam finalization before the Ongoing/Graded override can be toggled, and fixed Question Banks back-navigation when no offering is present in the URL. Simplified back navigation to a single Course Details breadcrumb and fixed stale exam state after finalize. Made Ongoing/Graded mutually exclusive, added Mark Complete, drag reorder with a reorder animation, and wired Mark Complete to the real exam-completion backend. Added a UBCO academic calendar algorithm to auto-populate course offering term dates (winter/summer term 1 & 2). Fixed back navigation from Question Banks (now returns to Course Details, not Courses) and from the "view all exams" link on Course Details.

  * Dark/Grey Theme System (8/4–8/5, polish into 8/8–8/9)
    * Added initial dark and grey themes, then spent significant time on follow-up correctness passes: verified and fixed error message contrast, wrapped `Layout` tests in `ThemeProvider` after merging the themes branch, fixed dead `var()` fallbacks (`--text-muted` never resolved; `--green` fallback was dead code), and de-duplicated ~325 duplicate color literals across `ExamAnalysisPage`/`AnalysisCharts`/`ExamAutoGenerationPanel`/`ExamVariantPanel`'s un-migrated Tailwind-style palette into a dedicated `--legacy-*` token set (root-only, so those pages stay pixel-identical across themes). Routed remaining exact-match color stragglers through design tokens, extracted duplicated account-status logic into a shared util, and rendered collaborator/course/offering action errors in red instead of grey. Fixed a further three dead `var()` fallbacks found in a final sweep, then fixed theme radiogroup keyboard behavior, finished tokenizing the remaining hardcoded/duplicate CSS colors, documented the design-token system to prevent regressions, and fixed `--on-color` contrast in dark/grey themes. Later added themes to the login page (8/8) and fixed a Manage Exams filter dropdown that was illegible in dark/grey themes (8/9).

  * Question Form / Respondus Feedback Points (PR#625, 8/5)
    * Restored TF-aware `optionFeedback` state that had been lost during a dev rebase, rejected non-finite Points values in Respondus CSV import, removed misleading Points helper text and added an up-front warning when a question is exam-locked, tightened the `QuestionForm` layout to remove wasted grey space beside the preview card, reworked to an even 3-column create-question layout where per-option feedback replaces general feedback (with scroll-to-first-error on failed save), and widened the Create/Edit Question layout with resizable column dividers.

  * Admin Overview, Audit Filters, and Compact Course Dashboard (PR#643, #644, #635, 8/6)
    * Connected admin Tabs to their panel with arrow-key navigation for a11y, dropped Overview header shortcuts and hardened stat rendering, removed a dead CSS rule, and added test coverage for audit-write behavior across the stats routine/retry/failure paths. Fixed hardcoded/duplicated logic in the admin audit filters and aligned deactivate buttons on TA account actions. Refactored the course dashboard into a more compact layout (PR#635).

  * Password Reset Security Hardening (PR#646, 8/6)
    * Hardened Forgot Password link handling against email/history exposure, added test coverage for cross-account OTP substitution, OTP lifecycle, and the CSRF model, and documented the conclusion of the password-reset link security review.

  * Question Banks Decoupled from Offerings — Course-Scoped Pools (8/6, backend refactor)
    * Made exam question pools course-scoped instead of offering-scoped: dropped the `offering_question_bank` table via migration, removed the `offering_banks` router/schema and stripped offering assignment from question bank endpoints on the backend, removed the offering-bank API functions and per-offering assignment UI on the frontend, dropped `offeringId` prop threading from create/import forms, always show the question bank dropdown scoped by course, added exam back-navigation, and removed the now-redundant "Manage Question Banks" page. Updated backend and frontend tests to match.

  * Exam Workflow Redesign (8/6–8/8)
    * Consolidated draft top actions to Save/Cancel, then renamed to Save & Exit/Delete Draft & Exit; made draft question edits autosave, removing the separate Save Draft button; moved Finalize into the header row and added Duplicate/Archive/status actions; showed marks before adding a question and dropped removal banners; defaulted the Create New Exam picker to a placeholder and widened its popover; moved the question form's Save/Cancel to the top-right; reworked the Exam Variants section for finalized exams and matched its header on completed/analytics exams; made Export Exam download inline instead of navigating away. Extracted a copy-to-course modal and bulk-actions toolbar with a CSV row cap, finished converting remaining onClick-navigate patterns to real Links for a11y, and routed variant generation through the worker instead of running it inline, batching variant persistence writes and adding a coverage-delta CI gate.

  * Variant Generation Worker Fixes and Performance/Hardening Sweep (8/7, merged as PR#647 alongside teammate work)
    * Fixed the worker container not having the backend mounted (variant jobs weren't actually running), added a poll timeout and unmount cancellation to variant generation, capped results/roster CSV upload size with batched insert loops, committed initial coverage baselines so the CI coverage-delta gate actually runs, batched `duplicate_question_bank` inserts, exploited `SKIP LOCKED` for concurrent variant-generation draining, offloaded synchronous PDF/DOCX rendering to a threadpool, cached exam summary statistics instead of recomputing live, fixed a shadowed import-limit constant, aligned the backend name-validation regex with the frontend on leading underscores, added opt-in pagination and batched an N+1 in `list_questions`, deduplicated a triplicated exam-ownership check, added an ESLint config and wired a lint step into CI, and strengthened rejection-path test assertions to check error detail rather than just status code.

  * Exam/Question Bank Page Polish, Instructions Editing, and Exports Redesign (8/8)
    * Cleaned up exam pages and removed unwanted leftover text from question banks/exams, updated test suites for an exam-status merge and a Login button rename, and fixed exam page workflow issues. Landed a large "Instructions editing" batch: `ExamFrontPage` gained an inline-editable mode used on the Front Page modal and both variant Preview/Answer Key modals; "Mandatory" removed from the Finalize preview; "View Front Page" on drafts now renders the full exam instead of just the cover sheet; question borders made invisible across all preview surfaces; the "Finalizing is permanent" warning turned red; variant preview/answer-key instructions now edit inline on the page; answer-key correct-answer colors fixed to light-mode hex values so they stay readable in dark/grey themes; the label dropdown always renders with a "No labels" fallback; Export & Upload pages consolidated onto one shared CSS module with explainer prose stripped; a dead "Remove Analytics" button and its code/tests removed; a FAQ added to the profile popup's Help & Onboarding; and a full Generate67 rebrand (title, favicon, logos) replacing "Capstone" branding. Also implemented themes on the login page and a full Exports page redesign (new `ExamSelectDropdown` and `ExportVariantList` components, reworked `useExamExport` hook), plus backend work on rich-text service and export/variant schemas ("all but import page complete").

  * Codebase Health Audit (PR#682, 8/9)
    * Logged filename and error on migration failure, derived test `SCHEMA_FILES` from the actual `infrastructure/database/init/` listing instead of a hardcoded list, imported the validated JWT secret instead of duplicating an unvalidated copy, addressed the two substantive `ruff` findings in `app/`, batched the per-course offerings fetch on the Exports page, deleted unreferenced frontend components, shrank oversized brand assets and removed unreferenced duplicates, removed two trivial ESLint warnings, code-split routes and deferred `html2canvas`/`jsPDF`/`mammoth`, memoized derived values in `AnalysisCharts`/`QuestionBanksOverview`/`QuestionBankDetailPage`, and added a regression test that directly reproduces a schema-reapplication idempotency bug class rather than just re-asserting today's literal values. Also fixed a CI seed issue (demo exam status must be `finalized` at init time) and cleared remaining test warnings.

  * Worker Production Scalability (PR#683, 8/9)
    * Added a job lease-and-retry migration and reworked `worker/worker_app/main.py` and `tasks.py` plus `docker-compose.yml` for production scalability, backed by a written scalability plan document.

  * Grading Fill-in-the-Blank (PR#680, 8/9, with Kohei) — merged.

  * Manual Test Fixes and Polish (8/9)
    * Fixed backend test warnings, fixed manual tests A–G (Test G now throws an error on live edit), removed the course detail info icon, aligned the course details archive icon to the standard pattern, and cleaned up a doc tied to a completed bug fix.

  * Course Offering Dropdown and Other Offerings (8/9, evening)
    * Converted the course offering selector on `CoursesDashboard` to a dropdown (new `offering.js` util, updated tests), made several follow-up UI/function fixes, updated `.env.example` for the god-admin role, and did further work on an "Other Offerings" dashboard section (`OtherOfferingsSection` component and tests), including a planning doc that was later removed once superseded by the implementation. Added a planning doc for exam auto-generation/manual-generation parameter templates.

  * Code Reviews and Team Collaboration
    * Reviewed and merged teammate log PRs (#605 Gabriel, #600 Kohei, #599 Khushi, #611 Ishaan) and feature PRs (#589 collaborator history, #594 import questions in QB, #597 show history in QB, #602 testing branch, #613 TA role limited access, #615 simplified exam page, #647 export QB PDF/DOCX, #662 licence names footer link, #667 analysis fix, #670 warn on duplicate, #688 MIT license footer link).

### Progress Update (since 8/4/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Course Details / Question Bank navigation fixes and UBCO calendar term auto-population</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Dark/grey theme system: rollout, design-token de-duplication, contrast/a11y fixes</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Question Form / Respondus feedback points redesign (PR#625)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Admin overview/audit filters, compact course dashboard (PR#643, #644, #635)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Password reset security hardening (PR#646)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Question banks decoupled from offerings — course-scoped pools (backend refactor)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam workflow redesign — draft actions, autosave, header actions, worker-routed variant generation</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Variant generation worker fix and performance/hardening sweep (PR#647)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam/QB page polish, Instructions editing batch, Generate67 rebrand, Exports page redesign</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Codebase health audit (PR#682)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Worker production scalability (PR#683)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Grading fill-in-the-blank (PR#680, with Kohei)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Manual test fixes A-G and course details icon/pattern cleanup</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Course offering dropdown and Other Offerings dashboard section</td>
        <td>In progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Merged and reviewed teammate PRs (#605, #600, #599, #611, #589, #594, #597, #602, #613, #615, #647, #662, #667, #670, #688)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review

This was the highest-volume cycle to date, spanning six days across a dozen-plus merged PRs. The cycle opened with course-details/question-bank navigation fixes and a UBCO academic-calendar algorithm to auto-populate offering term dates, then moved into a substantial dark/grey theme rollout that consumed most of 8/4–8/5: beyond the initial theme addition, most of the time went into a correctness pass finding and fixing dead `var()` fallbacks, de-duplicating roughly 325 repeated color literals into a legacy token set, contrast fixes, and documenting the token system to prevent regressions. In parallel, the Question Form/Respondus feedback-points feature (PR#625) reworked question feedback to be per-option instead of general.

8/6 opened a run of smaller admin/security PRs (admin overview shell, audit filters, compact course dashboard, password-reset hardening with new OTP/CSRF test coverage) before a significant backend refactor decoupling question banks from course offerings entirely — question pools are now course-scoped, with the `offering_question_bank` table dropped and the offering-assignment UI removed. This fed directly into an exam-workflow redesign spanning 8/6–8/8 that consolidated draft actions, added autosave, and routed variant generation through the worker instead of running it inline.

8/7 was a dedicated performance and hardening sweep: fixing a worker container misconfiguration that meant variant jobs weren't actually executing, adding CSV upload caps and batched inserts across results/roster/question-bank duplication, exploiting `SKIP LOCKED` for concurrent variant draining, offloading PDF/DOCX rendering to a threadpool, caching exam summary statistics, closing an N+1 in question listing, and wiring ESLint into CI. 8/8 landed a large UI polish batch (inline-editable exam instructions, invisible preview borders, dark/grey-safe answer-key colors, a full Generate67 rebrand) and a ground-up Exports page redesign.

8/9 closed the cycle with a formal codebase-health audit (PR#682) covering migration logging, JWT secret duplication, bundle size via code-splitting/memoization, and a regression test for a schema-reapplication idempotency bug class, alongside a worker production-scalability pass (job lease-and-retry, PR#683) and a grading fill-in-the-blank feature merged with Kohei (PR#680). The day closed with manual test fixes (A–G) and the start of a Course Offering dropdown / Other Offerings dashboard section, still in progress. Throughout the cycle, fifteen teammate PRs were reviewed and merged, including four weekly logs and several feature/fix branches from Kohei, Thanmay30, natsofek, and khushikishan.

### Next Cycle Goals

  * Finish and merge the Course Offering dropdown / Other Offerings dashboard section.
  * Finish the Exports page redesign's import-page work (called out as the one incomplete piece as of 8/8).
  * Continue working through the shared bug fix backlog based on priority.
  * Continue code reviews and support teammates finishing their in-flight work.
  * Monitor the worker production-scalability changes (job lease/retry, `SKIP LOCKED` draining) under real load and follow up on any issues.



  <br><br>

## Date Range (7/31 - 8/3)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(July31-Aug3).png)

| Date | Est. Hours | Basis |
|---|---|---|
| Fri 7/31 | ~0.85 | Team meeting 8:00–8:50am; log write-up immediately after |
| Sat 8/1 | 0 | No logged work for this date |
| Sun 8/2 | ~8.5 | Nav/dashboard redesign + onboarding-feature planning 4:00–7:30pm; implementation session 10:30pm–3:30am, continuing into the early hours of 8/3 |
| Mon 8/3 | ~1 | Tail of the 8/2 overnight session already counted above; route fixes just ahead of the 8:00–9:00pm team meeting (~1 hr) |
| **Total** | **~10.35** | Rough lower bound; excludes unlogged time (review, testing) |

### Current Tasks (Provide sufficient detail)
  * Instructor Dashboard Redesign — Self-Review Fix Batch (current branch)
    * Breadcrumbs restored to real `<Link>` elements: `Breadcrumbs.jsx` and `Layout.jsx` had been rendering `<button onClick={navigate}>`, which silently broke cmd/ctrl-click, middle-click, "open in new tab," and native link a11y semantics. Swapped both back to `<Link>` (UI unchanged — CSS modules got `text-decoration: none`, plus `display: block` in Layout's, to keep the button look pixel-identical), updated ~10 test assertions from `role: 'button'` to `role: 'link'`, and reworked `QuestionBankDetailPage.test.jsx`'s click+mockNavigate assertions to check `href` directly since a real `Link` doesn't call the mocked `useNavigate`.
    * Top bar reorder in `Layout.jsx`/`Layout.module.css`: Courses, hamburger menu, profile, and Log out are now grouped on the right in that order (removed the old center nav, kept an `aria-label="Primary"` landmark around Courses for a11y). Dropped the leading "+" from the "Create Exam" label in `CoursesDashboard.jsx`.
    * Added a resizable split to `CoursesDashboard.jsx`: a drag handle between the course list and workspace, persisted to localStorage and clamped 240–560px, with a reset button (⟲, appears only when customized) and double-click-to-reset on the handle.
    * Added a "Back to Exams" button that appears above the workspace content whenever Student Roster/Reports/Analytics is active, returning to the default exams view.
    * Redesigned the shared `Breadcrumbs` component (outlined bar, buttons instead of plain links/text) and migrated the ~8 pages with hand-rolled duplicate breadcrumb markup (`QuestionBankDetailPage`, `QuestionBanks`, `OfferingRoster`, `StudentReportPage`, `StudentReportsPage`, `ExamAnalysisPage`, `LabelManagementPage`) onto it, so they now share one implementation with `ExamDetailPage`/`NewExamPage`. Applied the same outlined-button treatment to `Layout.jsx`'s own sidebar breadcrumb trail.
    * Restored `QuestionForm`'s addOption/removeOption controls, the "+ Add option" button, the trash-icon column (with Tooltip), and the 26-option ceiling — a self-review catch that these had regressed. `removeOption` now refuses indices below `MIN_OPTION_SLOTS` (5) so A–E stay fixed while F+ remain freely addable/removable; restored the CSS grid's 4th column.
    * Fixed a token-exposure and cross-tab "remember me" bug found in self-review: deleted `getExportUrl()` from `api/client.js` (dead code that put the bearer token in a query string — the real download path already uses a blob fetch with the Authorization header) and its test. Fixed `AuthContext.jsx`, where `login()`/`logout()` unconditionally cleared both storages, so any tab logging in or out wiped out a different tab's remembered (localStorage) session. Each `AuthProvider` instance now tracks which storage its own session lives in (`storageTypeRef`) and only touches that one; `readStored()` now checks sessionStorage before localStorage so a tab with its own session is never hijacked by another tab's later remembered login on refresh. Added 3 regression tests covering the cross-tab scenarios.
    * Added autocomplete attributes to the login form fields in `LoginPage.jsx`.
    * Route fixes from requested changes: added `/courses` and `/courses/:courseId` redirect routes in `App.jsx` (`RedirectToCourseDashboard`) so old bookmarks/links to the now-folded-in standalone Courses pages still land on the Courses Dashboard at `/` (with `?course=<id>` preserved). Updated `QuestionBanksOverview.jsx`'s "create a course" link to navigate to `/` instead of the removed `/courses` route. Added a `location.state.openCreate` handler in `CoursesDashboard.jsx` so pages that link in to prompt course creation (e.g. "Copy to My Course" when the instructor owns no courses) can trigger the create modal via nav state, clearing it after consuming so back/refresh doesn't reopen it. Added routing test coverage.
    * Removed a `UI_REDESIGN_SPEC.md` planning doc and its accompanying screenshot that had been accidentally committed.

  * Onboarding Feature Planning
    * Spent part of the 8/2 afternoon session planning a future onboarding feature and workflow alongside the navigation/dashboard redesign work — no code landed yet, groundwork only.

  * Team Meetings
    * Attended a team meeting on 7/31 (8:00–8:50am) and a team meeting on 8/3 (8:00–9:00pm).

### Progress Update (since 7/31/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Instructor dashboard redesign — self-review fix batch: breadcrumb Link restoration, top bar reorder, resizable split, back-to-exams button, QuestionForm regression fix, cross-tab auth/token-exposure fix, route redirects (current branch)</td>
        <td>In progress</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Onboarding feature and workflow planning</td>
        <td>In progress</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Team meetings (7/31, 8/3)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This short cycle continued the in-progress instructor dashboard redesign carried over from 7/30, spent almost entirely on a self-review fix batch rather than new feature surface. The most significant catch was that breadcrumb/back-navigation links across the app had regressed from real `<Link>` elements to `<button onClick={navigate}>`, silently breaking cmd/ctrl-click, middle-click, and native link accessibility — reverted across `Breadcrumbs.jsx`, `Layout.jsx`, and the ~8 pages that had hand-rolled breadcrumb markup, which were also consolidated onto the shared `Breadcrumbs` component in the process. A second self-review catch found `QuestionForm`'s add/remove-option controls had regressed and needed restoring with a floor on removable indices. A third found a real bug: cross-tab "remember me" was broken because `login()`/`logout()` cleared both localStorage and sessionStorage unconditionally, and a dead `getExportUrl()` helper was leaking the bearer token into a query string. The cycle also picked up top-bar reordering, a resizable course-list/workspace split, a "Back to Exams" affordance, login autocomplete, and route-redirect fixes for the old standalone Courses pages following review feedback. Time was also spent planning a future onboarding feature and workflow alongside the 8/2 redesign session, and attending team meetings on 7/31 and 8/3. Saturday shows no logged activity, and most of the cycle's implementation time landed in a single overnight session spanning 8/2 into 8/3.

### Next Cycle Goals

  * Finish and merge the instructor dashboard redesign (default view, remaining polish).
  * Pick up the postponed preset user-feedback items from PR#528's follow-up.
  * Continue working through the shared bug fix backlog based on priority.
  * Continue code reviews and support teammates finishing their in-flight work.
  * Go through all testing report findings and finish fixes needed.



  <br><br>

## Date Range (7/24 - 7/30)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(July24-July30).png)


| Date | Est. Hours | Basis |
|---|---|---|
| Fri 7/24 | ~6.5 | Work blocks 2:28–4:00am, 8:55–11:34am, 3:24–4:22pm |
| Sat 7/25 | ~5 | Brief work around 11:56am, then a review/merge/coding block 5:03–8:43pm |
| Sun 7/26 | ~9.5 | Two long sessions: 12:25–5:22am and 7:29–11:51pm |
| Mon 7/27 | ~7 | Work blocks 12:35am, 1:42–2:42am, 10:51am–1:52pm, plus PR review/merge work at 4:41pm, 8:13pm, and 11:27pm |
| Tue 7/28 | ~2.5 | Single tight session 12:19–2:20am |
| Wed 7/29 | 0 | No logged work for this date |
| Thu 7/30 | ~3 (uncertain) | Logged work spans only 3:30–5:14am, but the scope of what landed around 4:26am implies more unlogged time beforehand |
| **Total** | **~34** | Rough lower bound; excludes unlogged time (review, testing, meetings) |

### Current Tasks (Provide sufficient detail)
  * Exam Parameters and Presets, Full Implementation (PR#528)
    * Implemented the parameters and presets backend and frontend, added multiselect for questions in the draft, and restricted row-order dragging to the grip icon only.
    * Ran a self-review pass and fixed eight issues in a single fix batch: a sort-toggle/drag corruption (drag now disabled while "Excluded/mandatory on top" is active), a group-drag direction bug (reorder now anchors on the group's leading index), a bulk-remove partial-failure desync (switched to `Promise.allSettled`), a subtler-than-expected stale `distributionBaselineRef` bug in `updateDifficulty`'s delta calc, a `get_pool_capacity` docstring overclaim, inconsistent distribution validation (consolidated into one shared rule across four validators), N+1 inserts in `apply_reconciliation` (batched into a single unnest-based INSERT), and O(N²) selection in `ReincludeQuestionsModal` (switched to a Set). Reverted and then re-applied this fix after a follow-up issue, then landed a parameters fix and a CI test fix before declaring Exam Parameters fully functional and closing out remaining preset fixes (with some user-feedback items explicitly postponed to a follow-up PR).
    * Fixed an auto-generation race condition (`exam_auto_generation.py`): the non-mandatory existence check now runs inside `auto_generate_exam_questions`'s own transaction after locking the exam row (`SELECT ... FOR UPDATE`), so a concurrent double-click serializes on the lock instead of both requests reading "no existing questions" and each attaching a full set. Added `ExistingNonMandatoryQuestionsError`, removed the now-redundant router pre-check, and updated tests that relied on the old racy design.

  * Question Labels System and Question Bank Redesign, split into three PRs (PR#550, PR#551, PR#552)
    * Backend (PR#550): added the question labels system, then worked through several review rounds — scoped `label_ids` to the question's own course on create/update, closed cross-course label leakage and archived-course/replacement gaps, restored the legacy topic/tag contract, fixed the access model, added missing init SQL, passed `label_ids` explicitly in direct `list_questions()` calls, fixed a stale tuple unpack in a cp1252 test, and made label history course-aware with bank-scoped label routes.
    * Frontend (PR#551): added the question labels UI plus shared tooltip/notification infrastructure, then wired it into `QuestionBankDetailPage` with a dedicated "Manage Labels" entry point.
    * Question Bank redesign for scale (PR#552): reworked all Question Bank pages to handle large-scale usage — added a table view, richer metadata display, a search function, multiselect, an adjusted label workflow, and platform-wide color coding for question difficulty (green/orange/red). Added hover tooltips that appear after an 800ms delay and persist while hovering. Consolidated the question-edit workflow onto a single page (UI reorganization only, no backend or functional changes) and added inline label creation from the add-label control.

  * Exam Draft Page Redesign (PR#565)
    * Redesigned the parameters screen, then refined it based on self-review. Redesigned the "Select your questions" section, refined the exam draft page's lower section, and aligned the top section. Added info icons with on-hover explanations and color-coded action buttons.

  * Instructor Dashboard Redesign — Default View (in progress, current branch)
    * Login screen: added a "Remember me" checkbox and a password visibility (eye/eye-off) toggle. `AuthContext.login()` now takes a `rememberMe` flag that switches between `localStorage` (persists across restarts) and `sessionStorage` (the prior default, per-tab behavior) — no auth call logic was touched.
    * Built `CourseExamCards` as the new default dashboard view: renders a course's exams (from the existing `fetchExams()`/`getCoursePerformance()` APIs, filtered client-side) as cards with date, question/variant counts, average score, and a status badge. Instructors can toggle "Ongoing" (pins to top) and "Graded" (badge) — cosmetic, `localStorage`-only, never touches the backend. Embedded the existing `OfferingRoster` and `StudentReportsPage` components unmodified in logic (added optional `offeringId`/`courseId`/`embedded` props, hid the redundant breadcrumb) and replaced the roster's "+" toggle with always-visible Add Student / Import CSV / Export buttons (Export is a new client-side CSV download).
    * Fixed navigation across the app: every breadcrumb/back-link that pointed at the old CourseDetail/Courses pages (`ExamDetailPage`, `OfferingRoster`, `StudentReportsPage`, `StudentReportPage`, `ExamAnalysisPage`, `QuestionBanks`, `QuestionBankDetailPage`, `LabelManagementPage`, `ExamListView`, plus `Layout.jsx`'s shared fallback breadcrumb) now targets `/` and `/?course=<id>`. Verified live that opening an exam and clicking its offering breadcrumb lands back on the dashboard with the right course selected.

  * Code Reviews and Team Collaboration
    * Reviewed and merged PR#530 (khushikishan, team log), PR#533 (Thanmay30, course collaboration/anonymized roster — review feedback addressed before merge), PR#545 (Kohei, question bank sharing — contributed a requested-changes fix directly on the branch), PR#547 and PR#548 (Thanmay30, admin audit log viewer and expanded audit log coverage), PR#562 (khushikishan, analytics/frontend cleanup), and PR#566 (natsofek/Kohei, question bank UI fixes).

### Progress Update (since 7/24/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Exam parameters and presets, full implementation plus self-review bug batch (PR#528)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Auto-generate exam questions race condition fix</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Question labels system, backend (PR#550)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Question labels UI and shared tooltip/notification infra (PR#551)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Question bank redesign for scale (PR#552)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam draft page redesign — parameters and question selection (PR#565)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Instructor dashboard redesign — default view, login remember-me, navigation fixes</td>
        <td>In progress</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Merged and reviewed teammate PRs (#530, #533, #545, #547, #548, #562, #566)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle opened with finishing the Exam Parameters and Presets feature (PR#528), which grew into a substantial self-review pass fixing eight distinct correctness/performance issues (drag corruption, a group-drag direction bug, a bulk-remove desync, a subtle stale-ref bug, validation inconsistency, and two performance fixes), plus a separate race-condition fix in exam auto-generation.

The bulk of the cycle went into a three-PR arc rebuilding the question bank experience: a backend question labels system (PR#550) that went through several review-driven correctness fixes around course scoping and access control, a frontend labels UI with shared tooltip/notification infrastructure (PR#551), and a full question bank redesign for scale (PR#552) adding table view, search, multiselect, and platform-wide difficulty color coding. This was followed by a redesign of the exam draft page's parameters and question-selection sections (PR#565).

The cycle closed with the start of an instructor dashboard redesign — a new card-based default view, login remember-me/password-visibility additions, and a sweep fixing navigation/breadcrumbs across the app that still pointed at the old Course Detail pages — which is still in progress on the current branch. Time was also spent reviewing and merging six teammate PRs across audit logging, course collaboration, and question bank UI fixes. No work was logged on 7/29.

### Next Cycle Goals

  * Finish and merge the instructor dashboard redesign (default view, login changes, navigation fixes).
  * Pick up the postponed preset user-feedback items from PR#528's follow-up.
  * Continue working through the shared bug fix backlog based on priority.
  * Continue code reviews and support teammates finishing their in-flight work.
  * Go through all testing report findings and finish fixes needed.



  <br><br>

## Date Range (7/21 - 7/23)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(July21-July23).pdf)

### Current Tasks (Provide sufficient detail)
  * Exam Details Redesign — Finish and Merge (PR#479)
    * Closed out the Exam Details/Manage Exams redesign carried over from the prior cycle: fixed a duplicate-exam bug where navigating back to the exams tab didn't auto-save the copy, fixed a failing CI test, and made requested-change fixes around duplicate handling and the duplicate-title character limit. Fixed `handleRemoveQuestion` discarding other unsaved question edits, with test coverage, and merged PR#479.

  * Exam Details Review Follow-up (PR#494)
    * Opened an immediate follow-up branch to close out review feedback on the newly merged redesign: split the oversized `ExamDetailPage.jsx` into sub-components, made Total Marks fully autosaved (removing a field that could silently clobber synced values), fixed a stale question-bank leak, a drop-direction indicator bug, and selection reconciliation, restored the conditional mount for `FinalizeExamModal`, and reset transient UI state across exam navigation. Added select-all/range-select when adding questions from a bank, and whole-row drag activation with a drop-position preview.

  * Exam Parameters Redesign and Lifecycle Cleanup (PR#497)
    * Replaced the difficulty-distribution number inputs with +/- steppers, split "Edit Parameters" into its own button, and replaced the preset `<select>` with a "Load Preset" dropdown offering inline Apply/Delete; redesigned the edit form into a balanced 2x2 quadrant layout and removed the now-redundant preset list.
    * Removed "ongoing" from the exam lifecycle entirely (now draft → finalized → completed → analytics_available → archived) and added a gate rejecting finalized→completed transitions with zero variants. Fixed MiniCalendar silently rolling over invalid dates (e.g. Feb 30 → Mar 2) and capped the year dropdown instead of building ~8000 entries.
    * Added migration 0004 to fall back exams that reached "completed" with zero variants under the older workflow, and made code-review fixes for Clear All CSS specificity, a migration variant-invariant gap, audit-log dedup, and a redundant date-bounds check.

  * Exam Table Bulk Actions and Export/Migration Fixes (PR#498)
    * Added click-and-drag row range selection, Ctrl/Cmd-click and Shift-click multi-select, and a right-click context menu (new reusable `ContextMenu` component) to bulk-archive, bulk-unarchive, or bulk-delete exams, plus a selection toolbar for keyboard/touch users.
    * Fixed exported PDF/DOCX version codes showing the raw `variant_label` instead of the UI's sequential V2/V3 label, added a de-dup step to the exam-title unique index migration so it no longer crashes on databases with existing duplicates, and added the missing active-course/offering check to `unarchive_exam`.
    * Addressed review findings from a second pass: preserved the Shift-click anchor across the preceding mousedown, validated offering status (not just course status) for unarchive, wrapped `delete_exam`'s check-then-delete in a single locked transaction, and guarded bulk actions against reentrancy. Added unit/concurrency/UI regression tests for all four.

  * Exam Finalization Exclusion Bug Fix (PR#514, with natsofek)
    * Fixed a core bug where excluding a question permanently blocked exam finalization: `renumberQuestions()` now numbers included questions 1..N contiguously and pushes excluded questions after them instead of numbering by raw position, mirrored on the backend with a new `_renumber_with_exclusions_last()` helper so auto-generation maintains the same invariant. Updated the corresponding test and made requested changes.

### Progress Update (since 7/21/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Exam Details and Manage Exams redesign, finished and merged (PR#479)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam Details review follow-up: component split, autosave, drag/select fixes (PR#494)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam Parameters redesign and lifecycle cleanup (PR#497)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam table bulk actions, export label fix, migration fixes (PR#498)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam finalization exclusion/renumbering bug fix (PR#514)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review

This cycle finished what the prior cycle carried over: the Exam Details and Manage Exams redesign (PR#479) merged on the 21st, closing out the unified metadata/question-builder page, exam parameter reworks, and archived-exam handling. Review feedback on that redesign was addressed immediately in a follow-up PR (PR#494) that split the oversized detail-page component and fixed several autosave, drag/drop, and selection bugs surfaced in review.

The rest of the cycle went into two further follow-up PRs: a parameters/lifecycle pass (PR#497) that redesigned the difficulty-stepper and preset UI, removed the "ongoing" status from the exam lifecycle, and added a zero-variant completion gate and calendar validation fix; and a bulk-actions pass (PR#498) that added multi-select and a context menu to the exams table, fixed export version labeling, and closed out several review findings including a delete-exam race condition. The cycle closed with a core-bug fix, done alongside natsofek, for a case where excluding a question from an exam permanently blocked finalization.

### Next Cycle Goals

  * Continue working through the shared bug fix backlog based on priority.
  * Continue code reviews and support teammates finishing their in-flight work.
  * Pick up the next set of features/fixes toward the final feature list agreed on in team meetings.



  <br><br>

## Date Range (7/17 - 7/20)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(July17-July20).png)

### Current Tasks (Provide sufficient detail)
  * Course Offering Question Banks Integration (PR#460)
    * Connected question banks and exams to course offerings, closing out the offering-navigation work carried over as in-progress from the prior cycle.

  * Course Offering Filters and Roster Cleanup (PR#466)
    * Simplified the student roster header actions on the Course Details page and moved the import-student button onto the same row as add-student for a more consistent toolbar. Excluded archived question banks from eligibility checks, fixed the preview-path and auto-generation-path eligibility logic, and added integration/regression test coverage for bank assign, unassign, and archive flows.
    * Fixed the Docker setup guide and init-script apply command to use real database credentials instead of placeholder values.

  * CSV Import for Questions and Students (PR#470)
    * Added CSV import preview for both question banks and student rosters, then standardized the CSV import controls (shared parsing, validation, and preview UI) across both flows with shared test coverage.
    * Redesigned the Student Roster page layout and widened the results-CSV upload panel to reduce side-scrolling.

  * Exam Details and Manage Exams Redesign (in progress)
    * Unified exam metadata and the question builder into a single Exam Details page, and reworked the exam parameters UI with clickable exam-count displays and improved difficulty-distribution editing.
    * Iterated on a richer Manage Exams table with icon actions and a results_uploaded status column; reverted it after review to keep the page consistent with the rest of the redesign, then re-applied the underlying fixes on top.
    * Reworked archived-exam visibility (hidden until the "Archived" filter is explicitly selected) and archived actions (unarchive-only, no duplicate), adding a previous_status column and a working POST /exams/{id}/unarchive endpoint. Fixed the create-exam and duplicate-exam workflows, exam status workflow across frontend/backend/database, calendar display, and duplicate numbering.
    * Manually tested user and functional requirements against the redesign, fixing correctness bugs and regressions found in review; all 774 backend and 662 frontend tests were passing as of the 19th.

  * Code Reviews and Team Collaboration
    * Reviewed and merged the variant-generation-metadata fix (PR#459) and the manual-exam-ID results-upload removal (PR#465) after approval, and merged Gabriel's weekly log update (PR#463).
    * Continued collaborating with Kohei on review feedback for the exam workflow and CSV import work.

### Progress Update (since 7/17/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Course offering question banks integration (PR#460)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Course offering filters, roster cleanup, Docker doc fixes (PR#466)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Revisit FR's and UR's and manually test the full workflow highlighting completion, incomplete requirements, and errors </td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>CSV import preview and shared import controls (PR#470)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam Details and Manage Exams redesign</td>
        <td>In progress</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Merged approved teammate PRs (#459, #465, #463)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle closed out the course-offering work carried over from the prior cycle: question banks and exams are now connected to course offerings (PR#460), and the filters/roster cleanup pass (PR#466) shipped alongside a Docker setup guide fix. CSV import preview for both question banks and student rosters was added and unified behind shared import controls (PR#470), along with a Student Roster page redesign.

The bulk of the cycle went into the Exam Details and Manage Exams redesign: unifying exam metadata and the question builder into one page, reworking exam parameters and archived-exam handling, and fixing the create/duplicate exam workflows end to end across frontend, backend, and database. A richer Manage Exams table was tried, reverted after review, and rebuilt with the underlying fixes retained. Manual testing against the user and functional requirements surfaced and resolved a number of correctness bugs and regressions, with the full backend and frontend test suites passing by the end of the cycle.

Time was also spent reviewing and merging approved teammate PRs and continuing to work with Kohei on review feedback.

### Next Cycle Goals

  * Finish and merge the Exam Details and Manage Exams redesign. This PR in particular will be an exception requiring multiple reviewers and testing, as it is a very large PR. However, it was agreed during team meetings this cycle that it will be okay to push a large PR reworking the exams features in one large PR due to the lack of time.
  * Continue working through the shared bug fix backlog based on priority.
  * Continue code reviews and support teammates finishing their in-flight work.
  * Re-review all UR's and FR's after recent findings have been addressed by the end of the week.
  * Setting the goal for the final feature list to be implemented before the next testing happens.



  <br><br>

## Date Range (7/14 - 7/16)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(July14-July16).png)

### Current Tasks (Provide sufficient detail)
  * Instructor Workspace Redesign, split into reviewable PRs (#426, #427, #428, #429, #431, #432, #433, #434, #435, #436, #437)
    * Split the full instructor-workspace redesign into focused branches to keep PRs reviewable: shared UI kit and design tokens (PR#436), sidebar/top-nav rework with a Capstone rebrand (PR#426), dashboard and summary-card redesign (PR#427), courses/course detail/offering redesign (PR#428), exam list/detail restyle and export-panel wiring (PR#429), results upload restyle with CSV preview validation (PR#431), question banks list/detail restyle (PR#432), admin instructor accounts restyle (PR#433, PR#437), auth/session hardening and login page styling (PR#434), and a backend refactor of roster enrollment, variant labels, admin stats, and the OTP service (PR#435).

  * Fix/UI workflow 2 (PR#440)
    * Reworked course cards, the Question Banks overview page, and Export Exam filters plus a download-all action. Addressed a review finding from Kohei where dragging to reorder while a filter was active saved an order containing only the visible banks, silently dropping the rest and corrupting the sibling page's ordering through the same storage key.

  * Course Offering Question Banks navigation and Course Detail redesign (in progress)
    * Added a Question Banks nav item scoped to the selected offering so authorized users can open or create banks without losing offering context, with archived banks excluded, an empty state, and navigation tests.
    * Redesigned Course Detail: merged header row, delete-student and archive-bank actions, and consistent plus-icon affordances; removed the dead add-student/add-exam buttons and the course description field; added archive/unarchive to the global Question Banks page.
    * Fixed two navigation bugs: clicking through from a Course Details page no longer skips past Course Details straight back to the Courses list, and opening a bank from a course's Question Banks page now produces the correct two-level breadcrumb. Renamed "Detail" to "Details" in breadcrumb labels for consistency.

  * Code Reviews and Team Collaboration
    * Worked with Kohei to resolve review findings on the frontend-foundation (PR#436) and Fix/UI workflow 2 (PR#440) PRs.
    * Participated in the post-peer-testing team meeting: agreed to a merge freeze ahead of demo days (branches merged by noon the day before each event) and helped fold the July 14th peer testing feedback into the shared 51-item bug fix backlog.

### Progress Update (since 7/14/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Shared UI kit and design tokens (PR#436)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Sidebar/top-nav redesign and Capstone rebrand (PR#426)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Dashboard and summary card redesign (PR#427)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Courses, course detail, and offering redesign (PR#428)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Exam list/detail restyle and export panel wiring (PR#429)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Results upload restyle with CSV preview validation (PR#431)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Question banks list/detail restyle (PR#432)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Admin instructor accounts restyle (PR#433, PR#437)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Auth/session hardening and login page styling (PR#434)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Backend refactor: roster enrollment, variant labels, admin stats, OTP service (PR#435)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Fix/UI workflow 2: course cards, Question Banks overview, export filters (PR#440)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Course offering Question Banks nav and Course Detail redesign</td>
        <td>In progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Team meeting: Post peer testing</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review

This cycle was spent turning the instructor-workspace redesign into a set of small, independently reviewable PRs rather than one large branch: shared design tokens and UI kit first, then sidebar/nav, dashboard, courses, exams/exports, question banks, results upload, and admin accounts on top of it. All eleven split PRs plus the follow-up Fix/UI workflow 2 PR were merged, with review feedback from Kohei addressed on the frontend foundation and UI workflow PRs, including a drag-to-reorder bug that could silently drop question banks and corrupt a sibling page's saved order.

Peer testing on the 14th exposed that a UI change merged right before the event had broken parts of the system for testers, which led to the team-wide merge-freeze rule for demo days. Work carried into the course offering Question Banks navigation and Course Detail redesign is still in progress and did not land before the cycle ended.

### Next Cycle Goals

  * Finish and merge the course offering Question Banks navigation and Course Detail redesign.
  * Pick up items from the shared 51-item bug fix backlog based on priority and dependencies.
  * Continue code reviews and support teammates finishing their split-PR work.



  <br><br>

## Date Range (7/10 - 7/13)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(July10-July13).png)

### Current Tasks (Provide sufficient detail)
  * Outbound Email Delivery Service (PR#405, Issue#373)
    * Added an outbound email delivery service with a console backend for dev/CI and an SMTP backend for production, selected via EMAIL_BACKEND, so the upcoming OTP and account-activation emails have a real delivery path in production without hitting a live SMTP server during tests.

  * Password Reset via OTP (PR#406, PR#407, Issue#374, Issue#408)
    * Replaced the link-based password reset flow with a 6-digit OTP: added OTP expiry config, reworked the forgot-password page for the new verification flow, and fixed schema and concurrency issues found in review. Addressed a review finding where a failed "Resend code" only surfaced its error on the email-entry step, while the Resend link actually lives on the code-entry step, giving no visible feedback on failure there.

  * Account Activation for Admin-Created Instructors (PR#414, PR#415, Issue#409)
    * Added email-based account activation for admin-created instructors, reusing the OTP system, and replaced the old reset-password page with a dedicated activation page. Added test coverage for confirm_account_activation and the account_activation_token path through verify_and_lock_otp, which had only been exercised indirectly via the password-reset path.

  * Admin-Managed Instructor Accounts (PR#416, Issue#411)
    * Admins can now create instructor accounts without setting a password; the instructor activates via an emailed code instead. Wrapped the new user and activation-token writes in a transaction per review feedback, so an SMTP failure can no longer leave a half-created account behind.

  * Session Handling / Multiple Logins Fix (PR#417)
    * Fixed a bug allowing multiple concurrent logins by switching the auth session, including the stored user key, from localStorage to sessionStorage.

  * Sidebar Profile Popup (PR#418, Issue#413)
    * Added an account info popup to the sidebar profile. Addressed a review finding where the sidebar avatar's initials and the adjacent email text didn't correspond to the same identity fields; both now show the instructor's name.

  * Code Reviews and Team Collaboration
    * Merged several completed teammate PRs after review approval (refactors #380-#386, parametric exam generation #390/#392/#393, archived-courses read-only #387, upload-history fix #381).
    * Participated in the pre-peer-testing PR review session and the follow-up meeting to decide which bugs to pick up next.

### Progress Update (since 7/10/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Outbound email delivery service, console/SMTP backends (PR#405)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Password reset OTP flow, backend and UI (PR#406, PR#407)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Account activation for admin-created instructors (PR#414, PR#415)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Admin-managed instructor accounts (PR#416)</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Session handling / multiple logins fix (PR#417)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Sidebar profile popup (PR#418)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Merged approved teammate PRs (#380-387, #390-393)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Team meetings: pre-peer-testing PR review and next-bugs sync</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle built out the authentication hardening arc end to end ahead of peer testing: outbound email delivery, OTP-based password reset, account activation for admin-created instructors, admin-managed instructor accounts, a session-storage fix for the multiple-logins bug, and the sidebar profile popup. Each PR went through review with Kohei and had the resulting feedback addressed, including a transaction-safety fix on account creation and added test coverage on the activation OTP path.

Time was also spent merging approved teammate PRs and attending the team's pre-peer-testing review session, where the group split into a PR-review track and a peer-testing-prep track.

### Next Cycle Goals

  * Kick off the instructor-workspace redesign, split into small reviewable PRs (foundation/design tokens, nav, dashboard, courses, exams/exports, question banks, results upload, admin accounts).
  * Continue addressing review feedback and merging approved teammate PRs.
  * Prepare for peer testing on the 14th.



  <br><br>

## Date Range (7/7 - 7/9)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(July7-July9).png)

### Current Tasks (Provide sufficient detail)
  * MVP Bug Fixes and Stabilization
    * Completed bug fixes across all implemented MVP features, including authentication, dashboards, question banks, exams, results, exports, and course management. Resolved functional issues to improve feature reliability, consistency, and overall application stability in preparation for the MVP release.

  * Manual Application Testing
    * Performed comprehensive manual testing of the application by validating end-to-end workflows for both instructor and administrator roles. Verified functionality across all major features and identified bugs, UI inconsistencies, and edge cases that required attention.

  * Bug Tracking and Prioritization
    * Documented all identified bugs and issues discovered during testing. Categorized them by feature area and severity to create a structured plan for resolving critical issues first, followed by usability and minor enhancements.

  * Code Reviews and Team Collaboration
    * Reviewed teammate pull requests and provided feedback to maintain code quality and consistency across the project.
    * Participated in team meetings to discuss testing results, coordinate bug-fixing efforts, and align priorities for completing the MVP.

## Date Range (6/26 - 7/6)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(June26-July6).png)

### Current Tasks (Provide sufficient detail)
  * Basic Dashboards Feature Implementation
    * Completed implementation of the Basic Dashboards feature based on defined user and functional requirements. Developed dashboard functionality to provide instructors with a clear starting point for managing courses, question banks, exams, and exports while ensuring role-appropriate navigation.
    * Implemented dashboard structure optimized for desktop usage with clear workflow entry points and appropriate empty states. Ensured administrator views provide centralized access to user management and system access functions while preventing instructor accounts from accessing admin-only options.

  * Export Functionality Feature Implementation
    * Completed implementation of exam export functionality supporting print-ready DOCX and PDF generation. The feature allows instructors to export generated exam variants and separate answer keys.
    * Ensured exported documents include required information such as course name, exam title, version labels, instructions, questions, and answer options. Verified that answer keys remain synchronized with generated exam variants.

  * Authentication and Role Management Feature Implementation
    * Completed implementation of authentication and role-based access control functionality. Added secure login workflows for administrators and instructors with separate permissions based on user roles.
    * Implemented backend protection for restricted routes and ensured unauthorized users cannot access protected pages or API endpoints. Followed secure password storage practices using hashing.

  * Code Reviews and Team Collaboration
    * Reviewed teammate pull requests and provided feedback to maintain code quality, consistency, and adherence to project standards.
    * Participated in team meetings and synchronization discussions to coordinate feature progress, resolve issues, and align development efforts with milestone deadlines.

### Progress Update (since 6/26/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Basic Dashboards feature implementation with instructor and administrator workflows</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Export functionality for exam DOCX/PDF generation and answer key exports</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Authentication and role-based access control implementation</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Code reviews and pull request feedback</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Team meetings and development synchronization</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle focused on completing major Feature Set #1 functionality, including Basic Dashboards, Export Functionality, and Authentication & Roles.

The Basic Dashboards feature was completed to provide instructors and administrators with role-specific entry points into the application. The dashboard supports instructor workflows for managing courses, question banks, exams, and exports while providing administrators with centralized user and system access management.

Export functionality was implemented to allow instructors to generate print-ready exam documents and answer keys. The implementation supports DOCX and PDF exports with version labeling and ensures generated answer keys correspond correctly with exam variants.

Authentication and role management functionality was completed to establish secure access control throughout the application. User authentication, password security, protected routes, and role-based permissions were implemented to ensure instructors and administrators have appropriate access levels.

Additional time was spent reviewing teammate pull requests, participating in meetings, and ensuring completed features aligned with project requirements and milestone objectives.

### Next Cycle Goals

  * Refactor existing code to improve maintainability, organization, and consistency across features
  * Address remaining bugs and improve feature stability
  * Continue development and preparation for Milestone 3 deliverables
  * Complete additional code reviews and support team integration efforts




  <br><br>

## Date Range (6/12 - 6/15)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(June12-June15).png)

### Current Tasks (Provide sufficient detail)
  * Database Architecture and Design Pattern Documentation
    * Collaborated on finalizing the database architecture using PostgreSQL with parameterized SQL (SQLAlchemy) and a repository/DAO pattern for managing database access. This approach ensures protection against SQL injection while keeping the database layer organized and maintainable.
  * Feature Decomposition and Issue Creation
    * Created sub-issues derived from main feature assignments based on allocated work and user requirements. Each sub-issue was configured with Milestone, Assignee, Kanban board status, and detailed Description. Sub-issues follow the naming convention "Feature [number]: [description]" and correspond to individual PRs with a 500-line code limit per PR.
  * Admin Feature Code Review and Bug Fixes
    * Self-reviewed the admin feature for instructor management and made bug fixes. Reviewed code changes from teammates and provided feedback on open pull requests.
  * Repository Maintenance
    * Fixed a bug where a .env file was accidentally pushed to the dev branch. Safely removed the file in a separate branch to prevent credentials from being exposed.

### Progress Update (since 6/12/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Database architecture decisions — PostgreSQL, SQLAlchemy, repository/DAO pattern</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Feature decomposition and sub-issue creation with milestones and assignments</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Admin instructor management feature self-review and bug fixes</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Teammate code reviews and feedback</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Remove .env from dev branch and prevent future commits</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle focused on establishing the technical foundation and organizing Feature Set #1 work into manageable, trackable units with clear ownership and milestone deadlines.

Database architecture decisions were finalized with PostgreSQL, SQLAlchemy ORM, and a repository/DAO pattern to ensure secure, maintainable data access. This approach protects against SQL injection while providing a clean separation of concerns.

Feature work was decomposed into sub-issues with clear ownership, milestones aligned to M1 (June 19), M2 (June 23), and M3 (June 30) deadlines. Each sub-issue corresponds to a single pull request limited to 500 lines of code for maintainability and reviewability.

The admin instructor management feature was reviewed and refined ahead of the Proof of Life demo. A critical bug where .env was accidentally committed to dev was safely remediated to prevent credential exposure.

### Next Cycle Goals

  * Begin implementation of assigned Feature Set #1 work following the established sub-issue and PR structure
  * Ensure all PR submissions include a review of another open pull request from a teammate
  * Meet feature milestone deadlines to keep development on critical path
  * Participate in knowledge check activities and ongoing team synchronization


<br><br>

## Date Range (6/9 - 6/11)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(June9-June11).png)

### Current Tasks (Provide sufficient detail)
  * Fix Login UI Role Selector Bug
    * Removed the separate Instructor and Admin login buttons from the UI. The role selector was misleading because credentials worked regardless of which button was clicked. Login now uses a single form and relies entirely on the role returned in the JWT from the backend.
  * Admin Instructor Account Management Feature
    * Implemented the admin-side feature to create and manage instructor accounts after login. Built the instructor accounts dashboard UI, account creation form with field validation, and wired up the frontend to the backend API endpoints for listing, creating, editing, deactivating, and deleting instructor accounts.
  * Test Coverage for Login UI Fix and Admin Feature
    * Wrote tests covering the updated single-form login flow, admin instructor account creation, and account management operations to validate the changes ahead of the Proof of Life demo.
  * Peer Code Review
    * Reviewed and approved teammate pull requests ahead of the demo deadline, including changes requested on backend PRs.

### Progress Update (since 6/9/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Fix login UI — remove separate Instructor/Admin role selector</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Admin instructor account management feature (frontend + backend integration)</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Test suite for login fix and admin instructor management</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Teammate PR reviews</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle focused on resolving the final login UI issues and implementing the admin instructor account management feature ahead of the Proof of Life demo.

The login role selector was removed from the frontend after identifying that credentials worked regardless of which role button was clicked. The UI now presents a single login form and the backend JWT determines the user's role on successful authentication.

The admin instructor accounts feature was built end to end, giving administrators the ability to list, create, edit, deactivate, and delete instructor accounts directly from the dashboard. This feature was identified as a required capability during the June 11th team meeting.

Test coverage was added for both changes to validate correct behaviour before the demo. Teammate pull requests were reviewed and approved to unblock remaining merges.

### Next Cycle Goals

  * Attend Proof of Life demo and present completed authentication and admin features
  * Participate in post-demo team meeting to create roadmap, milestones, and critical path for Feature Set #1
  * Divide Feature Set #1 tasks equally among all six team members with clearly scoped ownership



<br><br>

## Date Range (6/5 - 6/8)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(June5-June8).png)

### Current Tasks (Provide sufficient detail)
  * Frontend Authentication and API Integration (Task #60)
    * Implemented the full frontend authentication flow including AuthContext for global auth state, protected route setup to guard instructor and admin pages, an API client for communicating with the backend login endpoint, localStorage session handling to persist login state across page refreshes, and automatic logout behavior on session expiry or unauthorized responses.
  * Frontend Routing Setup
    * Set up React Router with role-based routing so that admin and instructor users are directed to their respective dashboards on login and cannot access routes outside their role.
  * Test Coverage for Frontend Authentication
    * Wrote tests covering the login flow, AuthContext behaviour, and protected route enforcement to validate the frontend authentication implementation.
  * Peer Code Review
    * Reviewed pull requests from teammates during the early part of the cycle, provided feedback, and approved changes for merging.

### Progress Update (since 6/5/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#60 — Frontend authentication and API integration</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Frontend routing and protected route setup</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Frontend authentication test suite</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Teammate PR reviews</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle focused on completing the frontend side of Feature 1 as part of the Phase 1 Proof of Life goal agreed in the June 7th team meeting.

The full frontend authentication flow was implemented, including AuthContext, protected routes, an API client, localStorage session handling, and automatic logout. These pieces connect the React frontend to the real backend login endpoint built by Khushi and enforce role-based access at the routing level.

React Router was configured with role-aware routing so that admin and instructor users are directed to their respective dashboards on login and blocked from accessing routes outside their role.

Test coverage was added for the authentication flow and protected routes. Teammate PR reviews were completed to support parallel work across the team.

### Next Cycle Goals

  * Fix login UI so users do not select separate Instructor/Admin login buttons
    * The role selector is misleading since credentials work regardless of which button is clicked. Remove it and rely on the JWT role from the backend.
  * Implement admin instructor account management feature
    * Admins need the ability to create instructor accounts after login for the Proof of Life demo.
  * Complete PR reviews ahead of demo deadline



<br><br>



## Date Range (6/2 - 6/4)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(June2-June4).png)

### Current Tasks (Provide sufficient detail)
  * Update Documentation Logs and Naming Standards
    * Updated document log information to reflect feedback and recommendations provided during the team meeting. Created and refined individual log labels, team log labels, and a consistent naming convention to improve project organization and traceability.
  * Align Use Case Diagram, Prototype, and ER Diagram
    * Reviewed and matched the Use Case Diagram workflows and prototype mockups against the ER Diagram to ensure consistency between system requirements, user interactions, and database design. Identified discrepancies and updated artifacts as needed.
  * Backlog Cleanup and Duplicate Resolution
    * Audited the project backlog to identify duplicate tasks, stories, and entries. Removed redundant items and reorganized backlog content to improve clarity and maintain an accurate project backlog.
  * Docker Infrastructure Setup
    * Assisted with Docker infrastructure setup, including environment configuration, containerization planning, and preparation of supporting documentation for future development and deployment workflows.

### Progress Update (since 6/1/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Documentation Log Updates and Naming Standard Creation</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Use Case, Prototype, and ER Diagram Alignment</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Backlog Duplicate Identification and Cleanup</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Docker Infrastructure Setup</td>
        <td>Complete</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review

This cycle focused on improving project organization, design consistency, and development infrastructure.

Documentation logs were updated based on feedback received during team meetings, and a standardized naming convention was established for both individual and team logs to improve project traceability.

Significant effort was spent ensuring consistency between the Use Case Diagram, prototype mockups, and ER Diagram. These reviews helped align system requirements, user workflows, and database design before implementation activities begin.

The project backlog was audited to identify and remove duplicate tasks and stories, resulting in a cleaner and more manageable planning process.

Initial Docker infrastructure setup was also completed to support future development, testing, and deployment workflows. Supporting configuration and documentation were prepared to establish a foundation for upcoming implementation work.

### Next Cycle Goals

  * Break large Docker pull request into smaller focused pull requests
    * Separate Docker Compose configuration, backend API setup, database configuration, and documentation updates into manageable and reviewable changes.
  * Complete Design Demonstration Video
    * Finalize and record the design walkthrough video showcasing project architecture, diagrams, prototype functionality, and key design decisions.
  * Feature Brainstorming and Planning
    * Collaborate with team members to identify, evaluate, and prioritize upcoming features. Refine requirements and prepare implementation plans for future development cycles.



<br><br>



## Date Range (5/30 - 6/1)

### Timesheet
Clockify report

![alt text](prashaant_clockify_(May30-June1).png)

### Current Tasks (Provide sufficient detail)
  * Finalize and Review Design Diagrams
    * Participated in team review sessions to evaluate and finalize the UML, Use Case, ER, DFD Level 0 & 1, prototype, and system architecture diagrams. Ensured consistency across all design artifacts.
  * Refine Use Case Diagram and Prototype
    * Modified the Use Case Diagram and prototype using Figma and Mermaid. Incorporated team feedback and prepared documents for final approval.
  * Planning and Documentation Activities
    * Attended planning meetings to discuss upcoming deliverables, design document progress, and task assignments. Reviewed team documentation and implemented feedback on design architecture documents.

### Progress Update (since 5/30/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Week 2 Planning Meeting</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Use Case Diagram and Prototype Refinement</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Design Diagram Review Meeting</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review and Feedback Implementation for Design Documents</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle focused on refining and finalizing the project's design artifacts. 

Significant progress was made through collaborative review sessions where the UML, Use Case, ER, DFD, prototype, and architecture diagrams were evaluated and improved. 

Feedback received from team members was incorporated into the Use Case Diagram and supporting documentation. 

Collaboration using tools such as Figma and Mermaid streamlined the design process and improved overall diagram quality. 

Some work required waiting for additional team input before final approval, but the major design deliverables were successfully completed and reviewed.

### Next Cycle Goals

  * Complete any remaining updates to design architecture documentation
  * Create system testing workflows using GitHub Actions
  * Begin dashboard development and implementation tasks
  * Maintain project logs and supporting documentation



<br><br>



## Date Range: (5/24 - 5/29)

### Timesheet
Clockify report
![alt text](prashaant_clockify_(May24-May29).png)

### Current Tasks
  * Complete and finalize Use Case Diagram
    * Finalize all actors, use cases, and relationships for the Exam Generation and Analysis System. Ensure diagram is reviewed and approved by team members.
  * Complete and finalize Mockups (Prototype)
    * Finalize UI mockups/prototypes for the system. Ensure screens cover core workflows and are ready for team review.

### Progress Update (since 5/27/2026)
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong>
        </td>
        <td><strong>STATUS</strong>
        </td>
        <td><strong>SIZE</strong>
        </td>
    </tr>
    <tr>
        <td>Use Case Diagram and Prototype
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Video Presentation and Script Creation
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Video Presentation
        </td>
        <td>In Progress
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Team Log Creation - Week 1
        </td>
        <td>Complete
        </td>
        <td>XS
        </td>
    </tr>
</table>

### Cycle Goal Review

Primary focus this cycle was the Use Case Diagram and Prototype work, which took the bulk of tracked time. 

Video presentation and script creation also had meaningful progress. 

Team log was completed. 

The DFD and diagram work is progressing but still needs team review before it can be finalized.

### Next Cycle Goals (What are you going to accomplish during the next cycle)
  * Complete and finalize Use Case Diagram
  * Complete and finalize Mockups (Prototype)
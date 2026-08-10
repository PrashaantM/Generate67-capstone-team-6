## 8/9

### Timesheet
Clockify report
![alt text](thanmay-15-clockify.png)
- Total hours this cycle: 12:23:37

Daily breakdown (Clockify):
  * Sun Aug 9: 12:23:37 (last features and video / report / last-minute PR reviews)

### Current Tasks (Provide sufficient detail)

  * Feat / Fix (open): demo seed data, course codes (3–4 letters), and multi-account demo flows (PR#690)
      * Open on `dev`. Normalized DEMO101 / INST101 / COLL101 seed course codes, made the results demo seed idempotent, seeded DEMO101 TA membership and offering view permissions, and added a SQL helper to strip non-demo courses from local DBs. Enforced the shared 3–4 letter ASCII course-code rule on backend create/update schemas and the Courses dashboard helper, with unit/API/vitest coverage (including unicode lookalike rejection). Added multi-account Chrome demo workflow helpers for two instructors / two TAs and the instructor FR live e2e path. Hardened share-demo cleanup so duplicate INST/COLL offerings migrate onto the keeper (roster/TA/exams survive) instead of deleting exam-bearing rows. **29 commits** on the PR tip today, including:
        * `21f491b` Normalize DEMO101 seed course code and make results demo idempotent
        * `616daef` / `323852a` / `802d78c` Shared normalizer + schema enforce + tests
        * `539cc65` / `1be053b` / `55f981f` Frontend course-code helper + dashboard wiring + tests
        * `4a6724d` / `b14f58c` Multi-account Chrome demo + FR workflow helpers
        * `99e8634` / `63de392` / `9c0f310` / `0eac4c7` / `9ab656b` Preserve exams/offerings/roster when resolving legacy demo duplicates

  * Docs / deliverable: final video and report work (Aug 9)
      * Recorded and refined the last-feature / video block logged in Clockify (`last featuree and vd…`). Continued report write-up and evidence packaging for end-of-term deliverables alongside the live demo seed work.

  * Review: course offering rules (PR#698)
      * Local Docker checkout of `course-offering-rules`. Ran focused backend (185) + frontend (180) suites; re-verified unarchive/duplicate/list cases (36 passed). Manual API matrix: same-course duplicate into `target_offering_id` passes; sibling unarchive on active offering returns **403**; archived-offering unarchive allowed. Found and documented a **cross-course duplicate hole** (still **201** when the instructor can access another course’s offering) and the PR-text vs auto-select mismatch (`pickCurrentOffering`). Posted in-depth review comments requesting the same-course guard + product clarification before approve. Helped walk the DEMO 101 e2e offering UI path on `:5173`.

  * Review: manual grading FIB / SA (PR#700)
      * Local verification of `feat/681/manual-grading-fib-sa`: focused suite **115 passed** (7 skipped). Confirmed TA `can_grade` denial (404), cloze blank grading, regrade history, and `manual_grading_value_ignored` upload warnings. Seeded a Manual Grading demo exam and Downloads test pack for UI smoke. Posted review: feature quality is strong, but merge is blocked until migrations are renumbered onto current `dev` (collision with privacy/legal `0030`/`0031` and duplicate `0029`).

  * Review follow-up / merge support: legal notice and related end-game PRs
      * Continued last-minute review and local stack verification around merged legal-notice work (#673) and related final-week PRs so demo + grading + offering paths stayed testable on Docker.

  * Individual logs: Week 15 follow-through
      * Confirmed Week 15 (`8/4 – 8/7`) log + `thanmay-14-clockify.png` landed on `logs` via PR#657. Added this Aug 9 entry with Clockify evidence `thanmay-15-clockify.png`.

### Progress Update (since 8/9)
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
        <td>Feat/Fix: Demo seed + 3–4 letter course codes + multi-account demos (PR #690)
        </td>
        <td>In Review (open on dev)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Final video + report work (Aug 9)
        </td>
        <td>Completed / In Progress (report polish)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: Course offering rules (PR #698)
        </td>
        <td>Completed (request changes: cross-course duplicate + default select)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: Manual grading FIB/SA (PR #700)
        </td>
        <td>Completed (request changes: migration renumber/rebase)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Docs: Aug 9 individual log + Clockify evidence
        </td>
        <td>Completed (this entry)
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

Aug 9 was a long final-week block (12:23:37) mixing deliverables and merge-gate reviews. What went well: pushing a large, reviewable demo-seed / course-code / multi-account demo PR (#690) with regressions for offering migration; catching real merge blockers on #698 (cross-course duplicate) and #700 (migration number clash with privacy/legal on `dev`) before they landed; and keeping Clockify evidence tied to the video/report work. Local Docker verification (focused pytest/vitest + API matrix + seeded Manual Grading demo) kept review comments evidence-based rather than speculative.

What was harder: stack thrash while hopping between #698 and #700 checkouts (roster/demo data needed re-seed), and #700 still cannot merge until migrations are renumbered. Report and video time competed with last-minute PR review depth, so reviews prioritized denial paths, persistency, and merge safety over a full approve.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

  * Land or finish review follow-ups on PR #690 (demo seed / course codes / multi-account demos)
  * Re-check #698 after same-course `target_offering_id` guard + default-select clarification
  * Re-check #700 after rebase/renumber onto latest `dev`
  * Finish remaining report polish and keep individual logs current on `logs-thanmay` → `logs`

---

## 8/4 - 8/7

### Timesheet
Clockify report
![alt text](thanmay-14-clockify.png)
- Total hours this cycle: 13:36:55

Daily breakdown (Clockify):
  * Tue Aug 4: 04:59:13 (last set of features and merge follow ups)
  * Wed Aug 5: 00:00:00
  * Thu Aug 6: 03:36:42 (end to end admin auth work and reviews)
  * Fri Aug 7: 05:01:00 (video presentation, knowledge assessment prep, and open PR reviews)

### Current Tasks (Provide sufficient detail)

  * Feat: lettered short answer and cloze Add option UI (FR3.5 / PR#587)
      * Landed on `dev` Aug 4 after #570 merged. Kept the lettered A to E short answer and cloze slots with Add option / Add blank so those types match the new question form shell.

  * Feat: paginate admin audit logs past 200 rows (FR1.4 / PR#588)
      * Merged Aug 4. Backend list now returns `offset` and `total`, and the Audit Logs page has Prev / Next so admins can walk past the old 200 row cap. Followed up on Ishaan’s non blocking note by resetting page position when the custom action filter changes.

  * Feat: collaborator history on Courses Dashboard (UR2.20 / PR#589)
      * Merged Aug 4. Instructors can open History on the Courses Dashboard and see past collaborator membership, not only the live roster.

  * Docs: Week 14 individual log (PR#598)
      * Merged into `logs` with Clockify evidence `thanmay-13-clockify.png` for Jul 31 to Aug 3.

  * Chore: adopt MIT license (PR#642)
      * Small license cleanup merged Aug 6 so the repo LICENSE matches the team decision.

  * Fix: admin Overview shell, hide Courses, live usage stats (PR#643)
      * Merge 1/2 of the admin polish. Overview is the admin home, Courses is hidden for admins, and usage stats pull from live audit data instead of placeholders.

  * Fix: Audit Logs filters by email, result, and time (PR#644)
      * Merge 2/2 of the admin polish. Added actor email, success or failure, and time window filters, plus a recent logins shortcut from Overview. Addressed Natasha and Prashaant review notes: URL filter handoff, stress test cleanup by actor email, Create admin preset restored, and a `pg_trgm` index for leading wildcard email search.

  * Fix: password reset email opens confirm step (PR#646)
      * Reset emails now open the confirm step with `email` and `step=reset` only. OTP never goes in the URL. Answered Prashaant’s security review with URL strip on mount, Referrer-Policy, and cross account OTP tests, then merged.

  * Review: TA role limited access (PR#613)
      * Requested changes on migration collisions, answer key exposure through reports and exports, weak analytics gating, and tests that encoded over permissive behavior. Some paths were fixed before merge; the reports and exports answer key gap stayed open.

  * Review: Respondus store feedback points (PR#625)
      * Requested changes including Points Infinity crashing CSV import, schema numbering, and points equals zero form alignment. Reapproved after Kohei added the finite check and CSV round trip.

  * Review: Courses dashboard header and course code validation (PR#635)
      * Flagged that the new AAAA 000 course code rule lives only in the React form while the backend still accepts any non blank code up to 50 chars. Approved as non blocking for the final week UI path, with the API gap noted.

  * Review: student report labels and export previews (PR#645)
      * Approved Ishaan’s label backed student reports, embedded Courses workflow, and export preview modal. Left a non blocking note that the JSON key still says topics while the UI says labels.

  * Review: exam draft workflow and variant V0 (PR#615, PR#596)
      * Reviewed Natasha’s draft workflow alignment and the V0 or V1 numbering fix. Kept reviews tied to the current `dev` head and focused local suites.

  * Review: open end of week PRs (PR#650, #654, #655, #647, #656)
      * Aug 7 Docker pass. Approved #650 course scoped banks and #654 exam clarity. Requested changes on #655 (migration 0015 collision, missing blank page test), #647 (respondus plus pdf returns CSV labeled as PDF), and #656 (worker cannot import backend services so generation enqueues and never runs).

  * Knowledge Assessment 2 prep and video presentation (Aug 7)
      * Prepared architecture, PR #588 and review #635 stories, and recorded or finalized the video presentation block logged against Clockify.

### Progress Update (since 8/4)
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
        <td>Feat: Lettered short answer and cloze UI (FR3.5, PR #587)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feat: Audit log pagination (FR1.4, PR #588)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feat: Collaborator history on dashboard (UR2.20, PR #589)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Fix: Admin Overview shell (PR #643)
        </td>
        <td>Completed (Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Fix: Audit Logs filters email result time (PR #644)
        </td>
        <td>Completed (Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Fix: Password reset confirm step (PR #646)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Chore: MIT license (PR #642)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Docs: Week 14 individual log (PR #598)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: TA role limited access (PR #613)
        </td>
        <td>Completed (Changes requested)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: Respondus feedback points (PR #625)
        </td>
        <td>Completed (Approved after fixes)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Courses dashboard course code (PR #635)
        </td>
        <td>Completed (Approved with API gap noted)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Student report labels (PR #645)
        </td>
        <td>Completed (Approved)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Open PRs #650 #654 #655 #647 #656
        </td>
        <td>Completed
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Knowledge Assessment 2 prep and video presentation
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle closed the Week 14 open PRs and pushed a concentrated admin and auth block. What went well was getting #587, #588, and #589 onto `dev` once #570 landed, then shipping the admin Overview plus Audit Logs filter pair (#643 / #644) and the password reset confirm step (#646) with real review loops instead of rubber stamps. The #644 trigram index and #646 cross account OTP tests are the parts I am happiest about because they turned review comments into permanent guards.

What was harder was end of week review volume and merge pressure. On #613 I still think the reports and exports answer key path for TAs needed to stay blocked, and on #656 I had to reproduce a silent worker ImportError in Docker before the scalability story looked finished. Clockify for this cycle is attached as `thanmay-14-clockify.png` (13:36:55). Next work is keeping the open review blockers honest, adding the Clockify image into this log PR tonight if it is not already in the branch, and staying current on the stacked bank and exam clarity merges.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

  * Re-review #655, #647, and #656 after the requested fixes land
  * Keep #650 and #654 moving so the bank offering removal and exam clarity stack can merge cleanly
  * Add Clockify evidence `thanmay-14-clockify.png` to this log entry if it is still outstanding
  * Stay current on individual logs each cycle with renamed Clockify screenshots

---

## 7/31 - 8/3

### Timesheet
Clockify report
![alt text](thanmay-13-clockify.png)
- Total hours this cycle: 10:25:04

Daily breakdown (Clockify):
  * Fri Jul 31: 02:46:12 (meeting and finishing open follow ups)
  * Sat Aug 1: 00:00:00
  * Sun Aug 2: 03:43:52 (missing FR individual work)
  * Mon Aug 3: 03:55:00 (video and testing review)

### Current Tasks (Provide sufficient detail)

  * Review: Prashaant workspace views and question editor (PR#570)
      * Jul 31 first pass. Flagged that QuestionBanksOverview still called navigate to `/courses` after those pages were removed, and that old `/courses` and `/courses/:courseId` bookmarks had no redirect onto the new Courses Dashboard at `/`. Requested changes so the shell redesign would not leave dead links.

  * Review: Ishaan cohort score distribution chart (PR#579)
      * Approved the chart readability fix for the analysis cohort view and left notes so the follow up stayed tied to issue #576.

  * Review: teammate Week 13 logs
      * Reviewed and approved Ishaan (#575), Kohei (#577), and the team log (#582) updates targeting `logs`.

  * Team meeting and finishing (Jul 31)
      * Wrapped freeze week follow ups, cleared the open log reviews, and aligned that the next individual push should close the missing FR items from the testing sheet once the new dashboard direction was clearer.

  * Feat: lettered short answer and cloze Add option UI (FR3.5 / PR#587)
      * Built on Prashaant’s #570 question form shell so short answer and cloze use lettered A to E style slots with Add option / Add blank, closer to how MC is edited in the new UI. Also carried the `/courses` redirect and create course modal state so banks overview does not strand instructors when they need a course first. Opened against `dev` with an explicit depends on #570 note for reviewers.

  * Feat: paginate admin audit logs past 200 rows (FR1.4 / PR#588)
      * Closed the peer testing gap where the admin audit viewer stopped at the first page of events. Backend list now exposes `offset` and `total`, and the UI gets Prev / Next paging so admins can walk the full history. Opened against `dev` as a sibling of the other missing FR partials.

  * Feat: collaborator history on Courses Dashboard (UR2.20 / PR#589)
      * Added `GET /courses/{id}/members/history` and a History toggle on the new Courses Dashboard so instructors can see past collaborator membership, not only the live roster. Opened against `dev` with the same #570 dependency callout.

  * Review: Prashaant workspace views and question editor follow up (PR#570)
      * Aug 3 retested after the route fix commit. Confirmed `/courses` redirects to `/`, `/courses/:courseId` lands on `/?course=<id>`, create course from banks overview uses `/` with `openCreate`, and focused frontend tests (223) passed. Approved #570 as the base shell for #587 / #588 / #589.

  * Review: Kohei exam usage / history question (PR#584)
      * Approved after checking the #571 follow up against the focused backend and frontend suites (9 backend + 53 frontend tests in the review notes).

  * Review: Ishaan cohort chart reaffirm (PR#579)
      * Reaffirmed the earlier approval on Aug 3 so the readability fix stayed unblocked while other analysis work continued.

  * Local stack testing of new UI plus missing FR partials (Aug 3)
      * Combined #570 with #587 / #588 / #589 on a local test branch, ran focused QuestionForm, routing, dashboard, and audit API tests, and checked that Exam usage coverage plus short answer / cloze bank storage still behave under the new dashboard shell. Spent the rest of the block on video and testing review against the peer testing leftovers sheet.

### Progress Update (since 7/31)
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
        <td>Review: Workspace views / question editor (PR #570)
        </td>
        <td>Completed (Approved)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Feat: Lettered short answer and cloze UI (FR3.5, PR #587)
        </td>
        <td>In Progress (Open PR)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feat: Audit log pagination (FR1.4, PR #588)
        </td>
        <td>In Progress (Open PR)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feat: Collaborator history on dashboard (UR2.20, PR #589)
        </td>
        <td>In Progress (Open PR)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Exam usage / history question (PR #584)
        </td>
        <td>Completed (Approved)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Cohort chart readability (PR #579)
        </td>
        <td>Completed (Approved)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Week 13 teammate / team logs
        </td>
        <td>Completed (Approved)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Local stack testing (new UI + missing FR partials)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Team meeting and finishing (Jul 31)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle was short (Fri through Mon) and focused on the leftovers that were still open after the peer testing freeze. What went well was turning three concrete sheet gaps into reviewable PRs (#587 lettered short answer and cloze, #588 audit paging, #589 collaborator history) that sit on Prashaant’s Courses Dashboard instead of fighting the old Courses pages. The #570 review loop stayed useful too: the Jul 31 pass caught real dead navigation, and the Aug 3 pass could approve once redirects, openCreate, and the routing tests were in.

What was harder was the dependency story. Diffs on #587 to #589 look large until #570 merges, so the PR writeups had to spell out checkout order clearly for teammates. Clockify for this cycle is attached (`thanmay-13-clockify.png`, 10:25:04). Next work is waiting on #570 to land so those partials can rebase cleanly onto `dev`, plus keeping reviews moving and finishing any remaining video / testing polish from the Aug 3 pass.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

  * Rebase and shrink #587 / #588 / #589 after #570 merges into `dev`
  * Smoke test Courses Dashboard plus lettered short answer / cloze and collaborator history end to end in Docker
  * Keep teammate reviews moving on analysis and exam usage follow ups
  * Keep individual logs current each cycle with renamed Clockify evidence

---

## 7/24 - 7/30

### Timesheet
Clockify report
![alt text](thanmay-12-clockify.png)
- Total hours this cycle: 20:02:10

Daily breakdown (Clockify):
  * Fri Jul 24: 04:29:00 (meeting with Scott and the team)
  * Sat Jul 25: 00:00:00
  * Sun Jul 26: 04:10:43 (code review and PR bug fixes)
  * Mon Jul 27: 04:40:27 (freezing `dev` and finishing open features)
  * Tue Jul 28: 03:00:00 (meeting after peer testing)
  * Wed Jul 29: 00:00:00
  * Thu Jul 30: 03:42:00 (missing requirements follow up and UI refresh prep)

### Current Tasks (Provide sufficient detail)

  * Feat: Exam coverage frequency on question banks (FR3.1 / Issue#503, PR#556)
      * Completed and merged into `dev` (2026-07-28). Live `exam_coverage_count` on bank questions now counts only non archived exams where the question is not excluded (`is_excluded = FALSE`). Moved “Used in N exam(s)” into its own Exam usage column instead of nesting it under Status, after Kohei’s review notes. Added integration coverage for exclude/detach/archive behavior and a smoke script for Docker verification before merge.

  * Feat: Short answer and cloze question types (FR3.5 / Issue#512 #517, PR#557)
      * Completed and merged into `dev` (2026-07-28). Instructors can create and edit short answer and cloze questions in the bank, including accepted answers and optional cloze blank keys. Paper and OMR paths stay option based. Addressed Ishaan’s review follow ups: synced with latest `dev` after the coverage Actions alignment, and made `QuestionUpdate` reject an explicit null `question_type` with a controlled 422. Focused backend and frontend tests passed under Docker before merge.

  * Review: OMR results import validation (PR#559)
      * Reviewed Nate’s OMR validation work. Flagged that the `processing_error` path dropped the aggregated `validation_summary`, then retested after the fix and approved. Merged into `dev`.

  * Review: Frontend input text validation and export icons (PR#561)
      * Reviewed Nate’s display name validation and clearer export versus upload icons. Caught duplicate tests against the 24 character limits, retested after the fix, and approved. Merged into `dev`.

  * Review: Frontend Analysis (PR#562)
      * Reviewed Khushi’s Analysis UI (Overview, Scores, Questions, Variants, Similarity). Did a strict first pass on PDF race, modal accessibility, Remove Results tests, and a stale Analysis test file, then approved so the peer testing freeze could land the analysis frontend on `dev`. Merged into `dev`.

  * Requirements gap check and peer testing freeze (Jul 27 focus)
      * Compared Project #2 / charter requirements against latest `dev` and open PRs so the team knew what still blocked full system testing. Helped prioritize landing #556, #557, #559, #561, and #562 before the freeze. Brought local Docker up on latest `dev`, confirmed migrations through short answer and cloze, and smoke tested login plus the core instructor path for peer testing.

  * Missing requirements and UI refresh prep (Jul 30)
      * Walked remaining product and HCI gaps after the freeze merges. Drafted Figma and Cursor UI refresh briefs under `docs/frontend/` so a near same redesign can improve polish without rewriting workflows or backend contracts. Checked Prashaant’s open navigation and workspace PRs (#569 / #570) to see overlap with question form and bank pages without changing those branches yet.

  * Team meetings
      * Jul 24 meeting with Scott and the team on freeze readiness and remaining Feature Set work.
      * Jul 28 meeting after peer testing to capture what still failed, what merged cleanly, and what to pick up next.

### Progress Update (since 7/24)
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
        <td>Feat: Exam coverage frequency (FR3.1, PR #556)
        </td>
        <td>Completed (Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Feat: Short answer and cloze (FR3.5, PR #557)
        </td>
        <td>Completed (Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: OMR results validation (PR #559)
        </td>
        <td>Completed (Approved, Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Name validation and export icons (PR #561)
        </td>
        <td>Completed (Approved, Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Frontend Analysis (PR #562)
        </td>
        <td>Completed (Approved, Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Requirements gap check and peer testing freeze prep
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Missing requirements follow up and UI refresh briefs
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Team meetings (Scott / post testing)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle was the peer testing freeze week. What went well was landing both of my open feature PRs (#556 coverage and #557 short answer and cloze) and clearing the high priority teammate reviews so analysis, OMR validation, and name validation also reached `dev` in time. Review comments stayed concrete (exclude from coverage count, own Exam usage column, null question type 422, dropped validation summary on OMR errors), which made re review and merge faster once authors pushed fixes.

What was harder was the volume of concurrent merges around Jul 27 and 28. Keeping local Docker on latest `dev`, retesting after each review round, and still leaving time for the Scott meeting and the post testing debrief took planning. Clockify for this cycle is attached (`thanmay-12-clockify.png`, 20:02:10). The remaining work is less about core FR gaps on `dev` and more about polish, missing UX detail, and reviewing the new Courses Dashboard navigation PRs without breaking question bank behavior.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

  * Review Prashaant’s Login and Navigation (#569) and workspace views / question editor (#570) against the current bank and question form behavior
  * Keep short answer, cloze, and Exam usage coverage intact through any frontend shell redesign
  * Turn the Figma UI refresh brief into concrete visual polish on existing React pages without rewriting API wiring
  * Continue teammate reviews for `dev` and help close any peer testing defects that came out of the Jul 28 meeting

---

## 7/21 - 7/24

### Timesheet
Clockify report
![alt text](thanmay-11-clockify.png)
- Total hours this cycle: 10:38:00

### Current Tasks (Provide sufficient detail)

  * Feat: God-admin invites, Mailpit local email, stronger passwords (PR#511)
      * Open / in review on `dev`. Implemented platform god-admin via `GOD_ADMIN_EMAIL` (not a new DB role) so ownership can be handed off by env change. God admin can invite other admins (`POST/GET /admin/admins`, resend activation); invited admins activate through the existing OTP flow and then manage instructors. Extended password reset and activation to cover admin accounts. Strengthened new-password rules (≥8 chars, letter + number) on backend and frontend. Added Mailpit under the Compose `dev` profile for local SMTP catcher testing (UI loopback-only, SMTP not published to the host). Wrote local testing docs in `docs/design/auth-email-local-testing.md`. Seed login for local god admin remains `admin@example.com` / `password123` when explicitly configured.

  * Review follow-up on PR#511 (junkiesy REQUEST CHANGES, two rounds)
      * Round 1 fixes: removed `dev_otp` from password-reset API/UI so known and unknown emails get identical public responses; required explicit `GOD_ADMIN_EMAIL` outside development/testing and validated the configured user is an activated active admin at startup; made Mailpit optional (`--profile dev`), stopped publishing SMTP `1025`, and required real SMTP outside development; forced invited admins active and made activation email copy role-aware; removed ExamForge branding from auth pages/email copy; added Admin Accounts frontend tests. Round 2 fix: removed the Compose-level `${GOD_ADMIN_EMAIL:-admin@example.com}` fallback so a blank/missing value fails closed in production-style startups, plus a compose regression test. Also treated CI `ENVIRONMENT=testing` as non-production so backend CI lifespan validation would not fail. Rebased onto latest `origin/dev` (0 behind) and pushed; focused Docker auth tests and Admin Accounts / ForgotPassword vitest suites passed.

  * Fix: Results Import Validation Summary (Issue#482, PR#483)
      * Completed (merged 2026-07-22). Landed structured `validation_summary` on results CSV upload (accepted/rejected counts, warnings/errors, per-issue list), incomplete-scan warnings without blocking valid imports (FR6.3), and structured failure detail. Addressed prior review notes (error codes at raise sites, transactional rejected counts, UI accepted-line behavior) before merge into `dev`. Closes #482. UR2.15 / FR6.1–FR6.3.

  * Review: Exam completion availability and question exclusions (PR#514)
      * Approved. Verified Exam Complete gating on variant availability, soft exclusions through draft updates / finalization totals / variant generation / list counts, ownership and draft guards, and renumber helpers after excluding a middle question. Focused backend + frontend suites passed under Docker.

  * Review: Analysis backend (PR#515, Issue#513)
      * Requested changes twice, then approved. First pass: score-distribution buckets dropped fractional percentages (e.g. 49.5) and analytics aggregated every result upload (re-upload double counts). Second pass: summary/item/course scoped to latest processed upload and buckets fixed, but similarity still filtered old responses in `WHERE` after `LEFT JOIN`s and could drop variant questions. After the join-condition fix, approved with a nit to remove a duplicate stacked `@router.get` on similarity. Docker analysis tests passed (47–48).

  * Review: AIKEN question bank import (PR#509)
      * Requested changes for bank-name uniqueness TOCTOU (pre-parse check only), then re-reviewed and approved after uniqueness was revalidated under the course row lock with a regression test. Confirmed prior junkiesy items (stale preview, locks, atomic stats, size/count limits) remained fixed. Focused import tests passed (30).

  * Review: Blackboard import + mandatory difficulty (PR#516)
      * Requested changes because `QuestionUpdate` still allowed `difficulty: null` after the NOT NULL migration (PATCH could 500 instead of 422). Re-reviewed and approved after the null guard + unit test landed. Blackboard MC/MA/TF parsing, content-based format detection, blank-line errors, and bulk difficulty UX matched the PR description. Focused pytest/vitest suites passed; CI green.

  * Review: Khushi individual logs Week 10 (PR#518)
      * Approved. Confirmed July 21–23 writeup matched analysis backend work (#513 / #515) with Clockify evidence; noted issue #488 still marked In Progress despite being halted.

  * Team coordination / Feature Set 2 wrap-up
      * Kept PR #511 isolated from local QB sharing work. Coordinated review order across import (#509/#516), analysis (#515), exam completion (#514), and auth (#511). Verified CI after rebases and review follow-ups so merge candidates stayed green.

### Progress Update (since 7/21)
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
        <td>Feat: God-admin + Mailpit auth (PR #511)
        </td>
        <td>In Review (open on dev)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review follow-ups / rebase for PR #511
        </td>
        <td>Completed (pushed)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Fix: Results import validation summary (Issue #482, PR #483)
        </td>
        <td>Completed (Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: Exam completion / exclusions (PR #514)
        </td>
        <td>Completed (Approved)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Analysis backend (PR #515)
        </td>
        <td>Completed (Approved after fixes)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: AIKEN import (PR #509)
        </td>
        <td>Completed (Approved after fixes)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Blackboard import + difficulty (PR #516)
        </td>
        <td>Completed (Approved after fixes)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Khushi Week 10 logs (PR #518)
        </td>
        <td>Completed (Approved)
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle centered on auth/onboarding for admins (PR #511) and high-volume teammate review while Feature Set 2 closed. What went well: landing #483 into `dev`, getting through two rounds of security review on #511 (especially removing `dev_otp` and the Compose seed fail-open), and catching real correctness bugs in analysis buckets/upload scope and import uniqueness/difficulty null handling before merge. Reviews were evidence-based (Docker focused suites + reading the exact join/schema paths), which made re-reviews faster once authors pushed fixes.

What was harder: #511 overlapped with other large Feature Set 2 merges, so staying rebase-clean on latest `dev` and keeping CI green after the `ENVIRONMENT=testing` lifespan change mattered as much as the feature code. Local QB sharing/interop remains unpushed by design so reviewable PRs stay small. Clockify for this cycle is attached (`thanmay-11-clockify.png`, 10:38:00).

### Next Cycle Goals (What are you going to accomplish during the next cycle)

  * Land PR #511 after final approval (confirm Compose blank `GOD_ADMIN_EMAIL` fail-closed behavior in production-style config)
  * Split and open reviewable PRs from local question-bank sharing / import-export / archive / templates work
  * Continue teammate PR reviews (2 approvals for `dev`) and support Peer Testing event prep / regression passes on auth + results + exam completion paths

---

## 7/10 - 7/20

### Timesheet
Clockify report
![alt text](thanmay-10-clockify.png)
- Total hours this cycle: 31:30:22

### Current Tasks (Provide sufficient detail)

  * Feat: Add finalize exam action on exam detail page (Issue / PR#399)
      * Completed (merged). Added a finalize action on the exam detail UI so instructors can move an exam out of draft without calling the API manually. This unblocked the Feature 13 flow (variant generation + student assignment) that previously stalled when exams stayed in draft after peer testing. Merged into `dev`. Feature 13 / UR2.10 path.

  * Refactor: Feature 5 roster enrollment service + removal guards (PR#395, PR#398)
      * Completed (merged). Extracted shared roster enrollment service logic and blocked roster removals when assignments or results already exist, so Feature 5 roster edits stay safe against Feature 13 assignment / results data. Parent Feature 5 cleanup after MVP.

  * Refactor: Feature 13 shared error helper + unify V2/V3 variant labels (PR#396, PR#397)
      * Completed (merged). Centralized backend error messaging across Feature 13 panels and unified variant label display so V2/V3 panels stay consistent with numeric / generation-aware labels used by results CSV. Reduces duplicate error-handling code and label drift across variant UI.

  * Fix: Display Variant Generation Metadata (Issue#458, PR#459)
      * Completed (merged). Extended `GET /exams/{id}/variants` to return `generation_id`, `strategy`, and `generation_count` from `variant_generation_session`, and updated `ExamVariantPanel` to show Status, Strategy, and batch size beside each generated variant (V1 row unchanged). Backend + frontend tests added. Closes #458. Charter: Display Variant Generation Metadata.

  * Fix: Add Correct-Answer Labels to Question Forms (Issue#468, PR#469)
      * Completed (merged). Question create/edit forms now show a live correct-answer summary (`Correct answer: none selected` / `B` / multi-correct `A, C`), a Correct column header, highlighted selected rows, and the same summary on the preview step. Shared helper keeps single- and multi-correct letter labels consistent. Closes #468. Question-bank UX polish for instructors.

  * Fix: Add Results Import Validation Summary (Issue#482, PR#483)
      * In review (open). Implemented charter Issue 13 / UR2.15 / FR6.1–FR6.3: results CSV upload returns a structured `validation_summary` (accepted/rejected counts, warnings/errors, per-issue list). Incomplete answer cells warn as `incomplete_scan` without blocking an otherwise valid import; failures return structured detail instead of a bare string. Results Upload UI renders the summary on success and failure; backend 43 + frontend 20 focused tests passed in Docker. Branch: `fix/482/results-import-validation-summary`. Awaiting teammate reviews / merge into `dev`.

  * Fix: Add Exam Workflow Tabs on Exam Detail (Issue#454, PR#455)
      * Parked / closed PR. Started exam-detail workflow tabs, then closed the PR after the larger Exam Details redesign (PR#479) landed in review — continuing tabs on top of the old layout would conflict. Issue #454 remains open until #479 merges and the tab work can be rebased onto the redesigned page.

  * Local Question Bank sharing / interop validation (UR2.21, UR2.23, UR2.25–UR2.27, FR3.x)
      * Built and manually tested locally on branch `feature/qb-sharing-interop-local` (not pushed yet): multi-format import (CSV / AIKEN / Blackboard / Respondus), bank export CSV+AIKEN, share/copy/readonly original, course archive ZIP, exam templates CRUD, offering ↔ bank assignment, and exam builder pull from assigned banks. Created a COSC 699 course for end-to-end manual testing and added automated tests (backend bank access/sharing/archive/templates/import + frontend BankSharingPanel / ExamTemplatesPage). Keeping this local until the team agrees on PR split size before push.

  * Review: Redesign Exam Details unify metadata + builder (PR#479)
      * Requested changes. Pulled `redesign/exam-details-page` and ran focused tests locally (backend exams/presets/results **86 passed**; frontend ExamDetail/list/parameters/routing **107 passed**; CI green). Flagged three blockers: draft can skip finalize into ongoing/completed; results upload not gated to `completed` server-side; Save & Continue Later drops `draftDirty` question edits. Also noted PR size vs ≤500-line guideline. Waiting on author fixes before approve.

  * Review: Connected question banks and exams to course offering (PR#466)
      * Approved. Checked offering-scoped bank/exam filtering against the course-offering workspace model so exam builder only sees banks assigned to the offering.

  * Review: Add Question Banks to the Course-Offering Workspace (PR#460)
      * Approved. Verified offering ↔ question-bank assignment UX/API alignment with design (banks at course level, assigned to offerings for exams).

  * Review: Contextual results upload workflow and exam actions (PR#465)
      * Requested changes, then approved after follow-ups. Reviewed removal of manual exam-id results upload path and contextual exam actions; confirmed fixes addressed the review notes.

  * Review: Handle ambiguous variant labels (PR#477)
      * Approved. Checked Gabriel’s ambiguous variant-label handling for results import against Feature 13 generation metadata and CSV guidance.

  * Review: Exam construction errors (PR#456) and breadcrumbs navigation (PR#450)
      * Requested changes then approved #456 after fixes; approved #450 for unified breadcrumbs / back navigation consistency.

  * Team coordination / charter freeze prep
      * Mapped remaining independent bug-fix charter rows (including Issue 13 validation summary) against open PRs and merge order (e.g. red Manage Exams #481 / PR#479 before stacking #454 tabs). Used design docs + local test checklists to verify question-bank → offering → exam create/import/export paths before freeze.

### Progress Update (since 7/10)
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
        <td>Feat: Finalize exam action (PR #399)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Refactor: Roster enrollment + remove guards (PR #395, #398)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Refactor: Feature 13 errors + variant labels (PR #396, #397)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Fix: Variant generation metadata (Issue #458, PR #459)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Fix: Correct-answer labels (Issue #468, PR #469)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Fix: Results import validation summary (Issue #482, PR #483)
        </td>
        <td>In Review
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Fix: Exam workflow tabs (Issue #454, PR #455)
        </td>
        <td>Parked (awaiting PR #479)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Local QB sharing / interop (UR2.25–27 / FR3.x)
        </td>
        <td>Local only (not pushed)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: Exam Details redesign (PR #479)
        </td>
        <td>Changes requested
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review: Offering banks / filters (PR #460, #466)
        </td>
        <td>Completed (Approved)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Results upload + variant labels (PR #465, #477)
        </td>
        <td>Completed (Approved)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Exam construction errors + breadcrumbs (PR #456, #450)
        </td>
        <td>Completed (Approved)
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle was mostly post-MVP bug fixes and Feature 5 / Feature 13 polish rather than greenfield features. What went well: shipping finalize-exam (#399), variant generation metadata (#459), and correct-answer labels (#469) closed concrete instructor-facing gaps from peer testing and the charter table. Opening #482 / PR #483 for the results import validation summary covers UR2.15 / FR6.1–FR6.3 with structured warnings for incomplete scans, which was one of the clearer remaining independent fixes I could own without waiting on the Manage Exams redesign.

Reviews took a large share of time and were useful — especially REQUEST CHANGES on PR #479 (draft lifecycle skip, results upload gate, Save & Continue Later dropping draft question edits) and the offering-bank PRs (#460 / #466) that lock down how question banks connect to course offerings for exam building. What was harder: #454 exam workflow tabs had to be parked because stacking it on the old exam detail page would conflict with #479; coordinating merge order (red redesign first, then tabs) mattered more than finishing the tab UI early. Local QB sharing/interop work is further along than what is on GitHub — I kept it unpushed intentionally so it can be split into reviewable PRs instead of one oversized branch.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

  * Land PR #483 (Results Import Validation Summary) after teammate approvals
  * Re-review PR #479 once draft lifecycle / results upload / Save & Continue Later blockers are fixed
  * After #479 merges, revive Issue #454 exam workflow tabs on the redesigned exam detail page
  * Split and open reviewable PRs for local question-bank sharing / import-export / archive / templates work
  * Continue teammate PR reviews (2 approvals for `dev`) and freeze-prep testing on course → offering → bank → exam → results

---

## 7/7 - 7/9

### Timesheet
Clockify report
![alt text](thanmay-9-clockify.png)
- Total hours this cycle: 04:11:00

### Current Tasks (Provide sufficient detail)

  * Feature 5: Link to offering roster from courses UI (Issue#258, PR#262)
      * Completed (merged). Added navigation from the course/offering workflow to the roster page so instructors can manage students without manually entering the roster URL. This closes the last Feature 5 navigation gap after roster schema (#179), roster API (#180), CSV import (#197), and roster UI (#204). Merged into `dev`, closing #258. Frontend, M1. Parent: #155. UR2.8.

  * Fix: Instructor password recovery flow (Issue#283, PR#289)
      * Completed (merged). Replaced the login-page mailto placeholder with a real reset flow: `08_password_reset_token.sql`, request/confirm API endpoints (`POST /api/v1/auth/password-reset/request` and `/confirm`), and `/forgot-password` + `/reset-password` frontend pages with tests. Development mode returns `reset_url` for local testing (SMTP not wired yet). Closes #283. UR2.1. Feature 1.

  * Fix: Expand analysis tools beyond similarity-only view (Issue#286, PR#294)
      * Completed (merged). Added `GET /api/v1/analysis/exams/{exam_id}/summary` for class average/median/min/max, score distribution, per-question performance, and per-variant comparison. Expanded `ExamAnalysisPage` to show summary cards, distribution bars, question table, variant table, and the existing similarity section. Closes #286. UR2.12 / UR2.24. Feature 14.

  * Fix: Exam builder workflow, numeric variants, and exports nav (Issue#308, PR#314)
      * Closed (not merged). Opened PR targeting `dev` to merge Configure into Select (2-step wizard), switch variant labels from letters to numbers (`"1"`, `"2"`, …) for results CSV compatibility, improve variant assignment UX (auto-assign + local state patch), and restore Exports in the sidebar. PR #314 was closed after overlapping fixes merged via PR #315/#318. Re-tested the merged flow on `dev`.

  * Checking implemented features (Feature 5 & Feature 13 focus)
      * Ran the system end-to-end on latest `dev` (Docker) for my owned areas: course → offering → roster (Feature 5) and exam → variants → assignment → export/results path (Feature 13). Compared observed behavior against the requirements PDF and MVP plan, and noted gaps for peer testing (e.g. finalize exam UI missing, dummy upload history on results page).

  * Team Meeting: Find bugs
      * Team meeting where each member brought bugs found during post-MVP testing. Group sorted findings by type (workflow, validation, UI, backend connectivity) to form the fix backlog before peer testing.

  * Create Issues
      * Helped turn pooled bugs into tracked GitHub issues so defects could be assigned with the PR-by-Friday / merged-by-Saturday plan.

  * Review peer individual logs (PR#303, PR#304, PR#310)
      * Reviewed and approved Kohei, Gabriel, and Ishaan Week 6 individual log PRs targeting `logs`.

  * MVP / presentation prep (Feature 5 & Feature 13)
      * Prepared demo talking points for student roster management (UR2.8) and exam variant generation + student-variant assignment (UR2.10, UR2.13, UR2.16), including PR chain (#179, #180, #197, #204, #262 and #218, #230, #234, #261–#263, #279, #299).

### Progress Update (since 7/7)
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
        <td>Feature 5: Roster nav link (Issue #258, PR #262)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Fix: Password recovery (Issue #283, PR #289)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Fix: Analysis summary (Issue #286, PR #294)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Fix: Exam builder / variants / exports (Issue #308, PR #314)
        </td>
        <td>Closed (superseded by PR #315/#318)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Checking implemented features (Feature 5 & 13)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Team Meeting: Find bugs
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Create Issues
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review peer logs (PR #303, #304, #310)
        </td>
        <td>Completed
        </td>
        <td>XS
        </td>
    </tr>
    <tr>
        <td>MVP / presentation prep (Feature 5 & 13)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

We hit the MVP deadline, but moving fast left a long bug list. This cycle shifted from new feature work to consolidation: I merged the remaining Feature 5 navigation piece (#262), shipped password recovery (#289) and richer exam analysis (#294), and tried to close the exam-builder/variant integration gap (#308 via #314, with equivalent fixes landing as #315/#318). I also ran end-to-end checks on Feature 5 rosters and Feature 13 variants against the requirements doc, which surfaced real workflow blockers—especially the missing finalize-exam action in the UI and dummy upload history on the results page.

The bug-hunt meeting and issue creation helped turn scattered findings into a shared backlog instead of everyone fixing things in isolation. What was harder: stacked fixes touching the same exam-builder files (#314 vs #315/#318) meant extra coordination to avoid duplicate PRs. For peer testing, Feature 5 is demo-ready end-to-end; Feature 13 is mostly on `dev` but the full instructor flow still depends on finalize + results upload working cleanly.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

Fix bugs assigned to me from the post-MVP backlog and support peer testing (Tuesday), with the PR-by-Friday-7pm / merged-by-Saturday-3pm plan. Priority items tied to my features:

- Fix: Add finalize-exam action in the UI so variant generation and assignment work without manual API calls
- Fix: Variant assignment / exam-builder UX follow-ups from peer testing
- Fix: Replace dummy Upload History on results page (if assigned)
- Continue teammate PR reviews (2 approvals required for `dev`)
- Demo Feature 5 (roster CRUD + CSV import) and Feature 13 (generate variants, assign students, align with results CSV) at peer testing

---

## 6/26 - 7/6

### Timesheet
Clockify report
![alt text](thanmay-8-clockify.png)
- Total hours this cycle: 24:27:37

### Current Tasks (Provide sufficient detail)
  * Feature 13: Exam variants (PRs #230, #234, #261–#263, #279)
    * Completed/merged the variant generation pipeline and UI work, including shuffle + persistence, variant generation UI, and student variant assignment wiring.
  * Fix: Audit logging for auth and privileged actions (PR #293)
    * Added persistent audit logging (auth + admin + destructive actions) and an admin-only audit log viewer endpoint.
  * Fix: Document UR2.7 variant management MVP scope (PR #299)
    * Added scope documentation and tests to clarify MVP expectations for variant management.
  * Review / maintenance
    * Continued reviewing teammate PRs and following up on CI / merge readiness as needed.

### Progress Update (since 6/26)
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Feature 13: Exam variants (PRs #230, #234, #261–#263, #279)</td>
        <td>Completed (Merged)</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Fix: Audit logging (PR #293)</td>
        <td>Completed (Merged)</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Fix: Variant management scope (PR #299)</td>
        <td>Completed (Merged)</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle I focused on finishing and merging the remaining Feature 13 exam variant work and closing gaps identified during review (audit logging and scope clarification). Merging these changes helped stabilize M2 functionality and improved traceability for privileged actions.

### Next Cycle Goals

  * Keep individual logs up to date each cycle with correct Clockify exports
  * Continue teammate PR reviews and support merge readiness

---

## 6/18 - 6/25

### Timesheet
Clockify report
![alt text](thanmay-7-clockify.png)
- Total hours this cycle: 08:42:26

### Current Tasks (Provide sufficient detail)
  * Feature 5: Roster CSV import (PR#197, Issues#157, #159–#161)
    * Merged into `dev` on June 22. Implemented `POST /api/v1/offerings/{id}/roster/import` with CSV validation, duplicate detection, and row-level error reporting. Addressed review feedback: UTF-8 encoding for uploaded files and clearer row numbers in import error messages. Closes Issues#157, #159, #160, #161. Linked to UR2.8, FR5.3–FR5.5. M1 milestone. Parent: #155.
  * Feature 5: Roster UI (PR#204, Issue#162)
    * In review. Built frontend roster management (list, add, remove, CSV import) wired to the roster API, with loading/empty/error states and row-level import error display. Addressed Ishaan's review feedback by removing the manual `Content-Type: multipart/form-data` header from `importRosterCsv()` so the browser sets the multipart boundary correctly. Gabriel approved; awaiting Ishaan re-review after rebase onto latest `dev`. Closes #162 when merged; completes parent #155.
  * Feature 13: Exam variant generation — API scaffold (PR#218, Issue#171)
    * In review. Opened PR targeting `dev`. Added Pydantic schemas, stub variant routes on the exams router (`POST/GET/PATCH`), worker task stub (`generate_exam_variants_for_exam`), and unit tests. Validates request payloads (422 on bad input), enforces instructor ownership via `require_instructor()` + `require_owner()`, returns stub A–Z variant labels with `"stub": true`. Ran focused Docker pytest before opening PR. Part of parent #103 (M2). Closes #171.
  * Review: Feature 12 Instructor manage exam (PR#212, Issue#134)
    * Reviewed Gabriel's exam management CRUD PR against `dev`. Verified exam GET/PATCH/archive endpoints, status filter, and integration test coverage. Approved.
  * Review: Feature 14 Similarity detection (PR#213, Issue#206)
    * Pulled branch locally and ran similarity tests (8/8 passed). Reviewed API behaviour against charter requirements. Approved with rebase note after #205 merged.
  * Review: Feature 6 Question bank CRUD (PR#187, Issue#114)
    * Requested changes on Kohei's PR: raw SQL table-name casing (`question_bank` vs `QuestionBank`), missing 404 on PATCH/DELETE, and unresolved merge conflicts with `dev`.
  * Review: Peer individual logs (PR#216 Gabriel, PR#217 Kohei)
    * Reviewed and approved both Week 5 individual log PRs targeting `logs`.
  * Team meeting (June 23)
    * Attended team sync on M1/M2 progress, Feature 5 merge order (#197 → #204), and Feature 13 scaffold review plan.

### Progress Update (since 6/16)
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
        <td>Feature 5: Roster CSV import (PR #197)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feature 5: Roster UI (PR #204, Issue #162)
        </td>
        <td>In Review
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Feature 13: Variant API scaffold (PR #218, Issue #171)
        </td>
        <td>In Review
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Feature 12 exam management (PR #212)
        </td>
        <td>Completed (Approved)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Feature 14 similarity (PR #213)
        </td>
        <td>Completed (Approved)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Feature 6 question bank CRUD (PR #187)
        </td>
        <td>Completed (Changes Requested)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Peer logs (PR #216, #217)
        </td>
        <td>Completed (Approved)
        </td>
        <td>XS
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle I merged Feature 5 CSV import (#197) and opened the final Feature 5 PR (#204 roster UI) plus the first Feature 13 PR (#218 variant API scaffold). I also reviewed four teammate PRs (#212, #213, #187, and peer log PRs #216/#217). Splitting Feature 5 into four small PRs (schema, API, CSV, UI) kept reviews focused — three of four are merged or approved. Opening #218 as a stub scaffold before shuffle logic (#166) matches how the team split other features and should keep M2 reviews manageable.

What was harder: #204 needed a rebase after #197 merged and Ishaan's multipart header feedback before final approval. Stacked PR dependencies (schema → API → CSV → UI) meant merge order mattered more than expected. Clockify for this cycle (08:42:26) was mostly Feature 13 tests/PR prep and the June 23 team meeting — I forgot to start the timer for some Feature 13 discussion time.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Rebase PR#204 onto latest `dev`, get Ishaan's re-approval, and merge into `dev`, closing Feature 5 (#162, parent #155).
- Get PR#218 reviewed and merged; begin variant shuffle logic PR (#166 under parent #103).
- Continue teammate PR reviews (2 approvals required for `dev`).
- Track all work sessions in Clockify from the start of each block.

Remaining Feature 13 sub-issues (under #103 Exam Variant Generation):
- Implement question shuffle logic (Issue#166)
- Implement answer-option shuffle logic (Issue#167)
- Enforce variant uniqueness constraints (Issue#168)
- Persist variant mappings to `variant_answer_option` (Issue#169)
- Wire worker task to real generation pipeline (Issue#170)
- Variant generation UI (Issue#172)

---

## 6/16 - 6/18

### Timesheet
Clockify report
![alt text](thanmay-5-clockify.png)
- Total hours this cycle: 08:57:55

### Current Tasks (Provide sufficient detail)
  * Feature 5: Student Roster Management — issue breakdown (Issue#155, Issues#156–#162)
    * Created parent issue #155 and sub-issues for UR2.8 and FR5.1–FR5.5 (schema, API, CSV import, UI).
    * Split M1 work into small PRs (≤500 lines), following Kohei’s question bank schema pattern (PR#139).
    * Kept roster work separate from Khushi’s Feature 4 (`course`, `course_offering`) to avoid merge conflicts.
  * Feature 5: Roster schema (PR#179, Issue#158)
    * Added `05_offering_roster.sql` junction table linking `course_offering` ↔ `student`.
    * Added `backend/tests/test_roster_database.py` and updated `conftest.py` with `05_offering_roster.sql`.
    * Opened PR#179 targeting `dev`. Closes Issue#158. Linked to UR2.8, FR5.1. M1 milestone.
  * Feature 5: Roster API (PR#180, Issues#156, #159, #161)
    * Implemented `GET/POST/DELETE /api/v1/offerings/{id}/roster` in `backend/app/routers/roster.py`.
    * Added Pydantic schemas and 12 unit tests in `backend/tests/test_roster.py`.
    * Instructor ownership via `course.created_by_user_id`; reuses existing `student` row by `student_number`.
    * Opened PR#180 targeting `dev`. Closes Issue#156. In review; depends on PR#179 merge first.
  * Feature 13: Exam variant generation (local WIP only — M2)
    * Explored variant scaffolding locally; time tracked in Clockify but not included in open PRs (M1 focus is Feature 5).
  * Testing
    * Ran roster tests in Docker: 4 schema tests + 12 API tests passed.
    * Ran full backend suite: 100 tests passed with no regressions.
  * Design document and charter alignment
    * Cross-checked Feature 5 against `design.md`, charter UR2.8 / FR5.1–FR5.4, and team Feature Set #1 split.
    * Confirmed `05_` init file order after Kohei’s `04_question_bank.sql` on `dev`.
  * Review PR#182 (Feature 8: backend create question endpoint)
    * Reviewed Ishaan’s PR against latest `dev`, design.md, and charter Feature 8 mapping.
    * Verified clean merge with `dev` and no file overlap with roster PRs.

### Progress Update (since 6/16)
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
        <td>Feature 5: Issue breakdown (Issue #155, #156–#162)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feature 5: Roster schema (PR #179, Issue #158)
        </td>
        <td>In Review
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feature 5: Roster API (PR #180, Issue #156)
        </td>
        <td>In Review
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review PR #182 (Feature 8)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Feature 5: CSV import (Issues #157, #160)
        </td>
        <td>To Do
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feature 5: Roster UI (Issue #162, closes #155)
        </td>
        <td>To Do
        </td>
        <td>L
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle I moved from planning into Feature 5 implementation for M1. Splitting roster into schema first (PR#179) then API (PR#180) worked well and matched how Kohei landed the question bank schema before CRUD. Docker pytest gave confidence — 100 backend tests passed after the roster API work.

What went well: design alignment before coding avoided touching Khushi’s course tables; small PRs are easier to review than one large Feature 5 branch. Reviewing PR#182 also helped confirm question/answer_option patterns the team will reuse later for variants.

What was harder: PR#180 is stacked on PR#179, so merge order matters. Local Docker needed rebuild and correct env vars for integration tests. Some Clockify time went to Feature 13 exploration, which is M2 and was kept out of open PRs on purpose.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Get PR#179 reviewed and merged, then rebase/merge PR#180.
- Open PR for CSV roster import (Issues#157, #160) and roster UI (Issue#162, closes #155).
- Hit M1 deadline (June 19) for Feature 5.
- Continue teammate PR reviews (2 approvals required for `dev`).
- Track all sessions in Clockify from the start of each work block.

---

## 6/12 - 6/15

### Timesheet
Clockify report
![alt text](thanmay-6-clockify.png)
- Total hours this cycle: 02:25:17

*Clockify report above covers Jun 7–13 (report total 09:13:23). Hours shown are Jun 12–13 only, which fall in this cycle. June 9–11 screenshot remains in the section below (`thanmay-4-clockify.png`).*

### Current Tasks (Provide sufficient detail)
  * Design document review with team
    * Worked with the group to review `docs/design/design.md` against the ER diagram, DFD, and charter requirements
    * Cross-checked design sections with merged Feature 1 work and discussed how upcoming features should align with documented architecture
  * M1 milestone planning and Feature Set #1 work splitting
    * Attended June 12, 13, and 15 team meetings to plan M1 (June 19), M2 (June 23), and M3 (June 30) deliverables
    * Helped discuss how to split Feature Set #1 work across the team so each member owns at least two features across milestones
    * Contributed to Pair 3 exams-list planning and dependency order with Pair 1 auth and Pair 2 course offerings
  * Proof of Life demo (June 12)
    * Attended the June 12 proof-of-life presentation and supported Feature 1 demo Q&A on database seed users, JWT auth, RBAC, and admin instructor account flows
  * Individual log preparation and submission
    * Reviewed teammate log formats (Prashaant, Kohei, Khushi, Gabriel) to match Week 3&4 section headers and PR title conventions
    * Prepared and submitted this individual log entry to the `logs` branch for June 9–11 and June 12–15

### Progress Update (since 6/12/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>Design document review with team</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>M1 milestone planning and Feature Set #1 work splitting</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Proof of Life demo participation (June 12)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Individual log preparation and submission</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This cycle shifted from finishing Feature 1 into planning Feature Set #1. Working with the group on the design document and M1 planning helped clarify feature ownership and how to split work across milestones.

Reviewing teammate log formats made this submission consistent with team conventions. I forgot to start Clockify at the beginning of the week, so the screenshot may not fully reflect all meeting and planning time from June 12–15.

### Next Cycle Goals

  * Begin assigned Feature Set #1 implementation for M1 (June 19 deadline)
  * Start Pair 3 exams-list work following the split agreed in team meetings
  * Track time in Clockify from the start of each work session
  * Continue reviewing teammate PRs as part of the team review requirement

<br><br>

## Date Range (6/9 - 6/11)

### Timesheet
Clockify report

![alt text](thanmay-4-clockify.png)

*Note: I forgot to start Clockify at the beginning of this cycle (June 9). The screenshot above reflects the hours I tracked after starting the timer.*

### Current Tasks (Provide sufficient detail)
  * #87: User/authentication database schema and seed users
    * Completed and merged PR #88 (`feature/f1-auth-db-seed-users`) with the Feature 1 `"user"` table, role CHECK constraint, and bcrypt seed users aligned to the ER diagram
    * Added `02_seed.sql` with `admin@`, `instructor@`, and `deactivated@` accounts plus `ON CONFLICT (email) DO NOTHING` for safe local re-seeds
  * Authentication database validation tests
    * Implemented `backend/tests/test_auth_database.py` to validate schema columns, role constraints, seed integrity, and inactive-user flag
    * Ran `python3 -m pytest tests/test_auth_database.py -v` and Docker-based runs when the infrastructure mount was available
  * Proof of Life — Feature 1 demo preparation
    * Attended June 9, 10, and 11 team meetings to review Feature 1 progress, set internal PR deadlines, and prepare for the June 12 proof-of-life presentation
    * Ran local Docker integration tests on `dev` and `feature/admin-instructor-accounts` to verify login, JWT, RBAC, deactivated account handling, and admin instructor flows before the demo
    * Helped troubleshoot local `.env` / `DATABASE_URL` password mismatches so teammates could run the stack consistently
  * Review PR #91: Admin instructor accounts
    * Reviewed Prashaant's `feature/admin-instructor-accounts` branch for schema compatibility (`department`, `last_login`) and alignment with UC-04 Manage Instructor Accounts
    * Checked Pending / Active / Inactive account behaviour against seed data and admin stats endpoint responses
  * Feature Set #1 / MVP planning
    * Contributed to early team discussion on dividing Feature Set #1 work and preparing the post-presentation roadmap
  * Working on issues and test fixes
    * Identified and fixed failing `test_auth.py` sandbox tests locally so instructor/admin RBAC tests use `auth_utils` instead of the missing `app.dependencies` module
    * Tracked open issues around admin branch merge order, stale frontend routing tests, and `.env` handling in PR #91

### Progress Update (since 6/9/2026)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#87 User/authentication database schema and seed users</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>test_auth_database.py schema and seed validation</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Team meetings — proof-of-life preparation (June 9, 10, 11)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Proof-of-life Feature 1 local integration testing</td>
        <td>Complete</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review PR #91 admin instructor accounts</td>
        <td>In Progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Feature Set #1 / MVP planning discussions</td>
        <td>In Progress</td>
        <td>S</td>
    </tr>
    <tr>
        <td>test_auth.py RBAC sandbox fix (local)</td>
        <td>Complete</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review

This part of the week focused on closing out the database foundation for Feature 1 and getting the team ready for the proof-of-life demo. Merging PR #88 for Issue #87 went well and unblocked Khushi's login API, Kohei's JWT work, and Ishaan's RBAC helpers because everyone could rely on the same schema and seed users.

Proof-of-life preparation went well — meetings on June 9, 10, and 11 kept PR review deadlines clear, and local Docker testing helped catch environment issues before the presentation. Splitting Feature 1 into smaller PRs worked much better than the large Docker PR from the earlier cycle.

What did not go well: I forgot to start Clockify at the beginning of the cycle, so the screenshot may not fully reflect all work from June 9 onward. Cross-pair dependencies remain the main blocker when frontend and backend land on different branches at different times.

### Next Cycle Goals

  * Attend post–proof-of-life meetings and confirm owned Feature Set #1 features
  * Help review and merge admin instructor management (PR #91) to `dev` after feedback and routing tests are addressed
  * Continue design document alignment for Pair 3 exams-list work

---

## 6/5 - 6/11

### Timesheet
Clockify report
![alt text](thanmay-3-clockify.png)
- Total hours this cycle: 04:59:01

### Current Tasks (Provide sufficient detail)
  * Review PR #53: Phase 1 exams backend
    * Reviewed Khushi's `03_exams_results.sql` against the approved ER diagram and confirmed exam statuses (`draft`, `finalized`, `archived`)
    * Reviewed `GET /api/v1/exams` and `POST /api/v1/exams` and confirmed the response shape with Khushi for my frontend work
    * Left approval feedback on GitHub; noted merge-order dependencies on Pair 1 and Pair 2 SQL and database pool setup
  * Review PR #57: Kohei auth utility work
    * Reviewed `auth_utils.py` after it merged to `dev`; confirmed Phase 1 frontend can start with mock data first
  * Review PR #66: Gabriel CI / automated testing pipeline
    * Reviewed GitHub Actions workflow and test setup; left changes requested on path filters, env wiring, and ER schema alignment
  * Review PR #68 and PR #69: Prashaant frontend auth and routing/layout
    * Reviewed `AuthContext`, API client, `LoginPage`, `Layout`, and protected routing
    * Noted Pair 3 route is currently `/pair3` and my exams list page will need coordination after #69 merges
  * Review Pair 1 and Pair 2 dependencies
    * Tracked auth/course SQL, database pool in `main.py`, and frontend app shell work still needed before live API integration
  * Plan Phase 1 Exams List Page
    * Confirmed owned files: `frontend/src/pages/exams/ExamsListPage.jsx` and `frontend/src/api/exams.js`
    * Planned mock-first and test-first approach using Vitest in `frontend/src/tests/`
  * ClickUp and individual log update
    * Updated ClickUp task to In Progress and prepared this Week 3 log entry

### Progress Update (since 6/5/2026)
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
        <td>Review PR #53 Phase 1 exams backend
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review PR #57 Kohei auth utility work
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review PR #66 CI / automated testing pipeline
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review PR #68 and PR #69 frontend auth and routing/layout
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review Pair 1 and Pair 2 dependencies
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Plan Phase 1 Exams List Page
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Build Phase 1 Exams List Page
        </td>
        <td>In Progress
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>ClickUp task update
        </td>
        <td>Completed
        </td>
        <td>XS
        </td>
    </tr>
    <tr>
        <td>Individual log update
        </td>
        <td>Completed
        </td>
        <td>XS
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)
This cycle shifted from design work into Phase 1 planning and PR review. Reviewing Khushi's PR #53 went well and gave me a clear API contract for the exams list page. I also reviewed Kohei's auth work, Gabriel's CI PR, and Prashaant's frontend auth and routing PRs, which helped me understand what is on `dev` and what my Pair 3 work depends on.

My exams list feature branch is not complete yet because I focused on dependency tracking, PR reviews, and planning file ownership. Live API integration is still blocked by upstream SQL and database pool work, and route registration depends on Prashaant's layout PR merging first. Overall the process is going in the right direction, but cross-pair dependencies need to stay visible so we merge in the right order.

### Next Cycle Goals (What are you going to accomplish during the next cycle)
  * Create the GitHub issue and branch `feature/<issue-number>-exams-list-page` from `dev`
  * Write Vitest tests first in `frontend/src/tests/`, then implement `ExamsListPage.jsx` and `frontend/src/api/exams.js` with mock data
  * Open a draft PR into `dev` once the page and tests are ready for review
  * Coordinate with Prashaant on route registration after PR #69 merges
  * Switch from mock data to live `GET /api/v1/exams` once backend dependencies are merged

---

## 5/29 - 6/6

### Timesheet
Clockify report
![alt text](thanmay-2-clockify.png)
- Total hours this cycle: 06:33:17

### Current Tasks (Provide sufficient detail)
  * #7: Create Data Flow Diagram Level 0
    * Worked with Kohei on incorporating feedback into the Data Flow Diagram Level 0
  * #8: Create Data Flow Diagram Level 1
    * Worked with Kohei on incorporating feedback into the Data Flow Diagram Level 1
  * Create Data Flow Diagram Documentation
    * Helped write documentation explaining the Data Flow Diagram design decisions
  * Review PR #34: Docker Infrastructure Setup
    * Reviewed the Docker infrastructure setup and checked how the SQL schema and environment setup connected to the ERD and overall system design
  * Review PR #43: Docker followup/worker logic
    * Reviewed the worker polling loop, task wiring, and connection pool changes for background task scaffolding
  * Team meeting
    * Matched the DFDs to the ER diagram and checked that the design documents stayed consistent
  * Video of design document
    * Helped create the slides and recording for the Data Flow Diagram Level 0 and Level 1

### Progress Update (since 5/29/2026) 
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
        <td>#7 Create Data Flow Diagram Level 0
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>#8 Create Data Flow Diagram Level 1
        </td>
        <td>In Progress
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Create Data Flow Diagram Documentation.
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review Design Documents
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Match DFDs to ER Diagram
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Video of Design Document (DFD Level 0 and Level 1)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review PR #34 Docker setup
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review PR #43 Worker logic
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)
I reviewed the design documents and worked with Kohei on the DFD sections, including iterative updates to DFD Level 0, DFD Level 1, and the documentation based on the project proposal and team review. Both the Design Documentation and the Design Video went well and are finished. Finalizing the documentation, which included aligning the DFDs with the ER diagram, took more time than expected. Reviewing the Docker setup PRs has been the main difficulty because their scope is too large to review effectively.

### Next Cycle Goals (What are you going to accomplish during the next cycle)
  * Finish reviewing the Docker infrastructure PRs.
  * Complete the environment setup.
  * Start feature development.

---

# Individual Log - Thanmay Gopal

---

## Friday (5/27- 5/29)

### Timesheet

Clockify report
![alt text](thanmay-1-clockify.png)

### Current Tasks (Provide sufficient detail)

* #7: Create Data Flow Diagram Level 0

  * Worked with Kohei on the Data Flow Diagram Level 0 for the Exam Generation and Analysis System, showing four external entities: Instructor, Administrator, External Authentication System, and Institutional Records.

* #8: Create Data Flow Diagram Level 1

  * Helped with the system decomposition into seven subprocesses with five internal data stores, ensuring the Level 1 diagram remained balanced with Level 0.

* Review PR: dev branch setup and PR template

  * Reviewed the PR direction and checked that the workflow supported the team's development process.

* Team design planning

  * Helped review how the DFDs should connect with the ER diagram, system architecture, and other design documents.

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
        <td>#7 Create Data Flow Diagram Level 0
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>#8 Create Data Flow Diagram Level 1
        </td>
        <td>Completed
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review PR: dev branch setup and PR template
        </td>
        <td>Complete
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Team design planning
        </td>
        <td>Complete
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review DFD requirements
        </td>
        <td>Complete
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

DFD work started successfully with Kohei. We worked on planning the Level 0 and Level 1 diagrams and made sure the DFDs represented the main system processes, external entities, and internal data stores. I also reviewed the PR direction and helped check that the design work was aligned with the rest of the project.

The DFD work was completed for this cycle and should be reviewed by team members so the diagrams stay consistent with the ER diagram and system architecture.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

* Incorporate feedback into DFD Level 0 and Level 1.
* Review and help finalize the other design documents.

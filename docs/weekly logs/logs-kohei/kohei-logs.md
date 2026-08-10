## 8/04 - 8/09

### Timesheet
Clockify report
![alt text](kohei-19-clockify.png)
![alt text](kohei-20-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_08_04_2026-08_09_2026.pdf)
- Total hours this cycle: 39:53:07

### Current Tasks (Provide sufficient detail)

  * #519 Adapt Respondus formats for storing feedback and Points (PR#625) (03:52:00)
      * The Respondus parser recognized the `~`/`@` feedback markers and `Points:` directives but discarded them. Carried them through the whole lifecycle: schema (`general_feedback_correct/_incorrect`, `points`, `answer_option.feedback`), both parsers, create/update/list, preview table, manual creation form, and txt/rtf/docx/csv export round-trip. Defined the exam mark precedence (per-exam override, then question points, then difficulty default) and surfaced choice-level and general feedback in the Student Report item table and CSV/PDF, gated by `include_answer_key`. Fixed three bugs found along the way, including `resolve_default_marks` collapsing missing difficulties to 1 on a partial `marks_by_difficulty` override. Merged into `dev`. Closes #519.

  * #574 Support AIKEN, Blackboard, and Respondus formats for import questions inside QB (PR#594) (00:22:12)
      * Finished the PR opened in the previous cycle. Thanmay and Khushi requested changes because the branch was 18 commits behind `dev` with conflicts in `QuestionBankDetailPage.jsx`. Rebased onto `dev`, both approved, merged. Closes #574.

  * #632 Export QB in PDF and Docx format (PR#647) (04:47:59)
      * Added a Printable (PDF/Docx) export for question banks. Unlike the existing AIKEN/Blackboard/Respondus formats this covers every question type and is meant to be read by an instructor rather than re-imported, so questions come first and the answer key is a separate section, keeping accepted answers for short answer and Cloze out of the body. In review junkiesy flagged that user input was passed directly into ReportLab `Paragraph`, so legitimate content such as `x < 5 && y > 2` was interpreted as markup; resolved with XML escaping in `_pdf_text()` plus a special-character regression test. Also fixed `format=respondus&extension=pdf` returning CSV bytes under an `application/pdf` content type, and long answer-key text overflowing unwrapped PDF cells. Merged into `dev`. Closes #632.

  * #630 Bug fix: remove blank page from export, remove random seed in exam parameter history (PR#655) (02:51:04)
      * Removed the trailing spacer before the answer-key page break that produced a blank page in exam variant PDF export, excluded `randomization_seed` from Parameter History since it is regenerated on every save, and converted `changed_at` to `TIMESTAMPTZ` so it displays in local time instead of UTC. Review surfaced a migration number collision, a missing regression test for the timezone conversion of existing data, and the same naive timestamp pattern in `audit_log`, `question_bank_history`, and `question_label_history`; all were addressed before approval. Merged into `dev`. Closes #630.

  * #658 Show licences and all our names on the bottom of website in tiny link (PR#662) (01:09:07)
      * Added a site footer carrying the copyright, MIT licence link, repository link, and all six team members linked to their GitHub profiles, centred under the card on the unauthenticated pages and below the app shell once signed in. Rendered the footer as a sibling of `.shell` rather than a fixed bottom bar so the existing `100vh` layout keeps its full height and the footer is reached by scrolling. `SiteFooter` owns only the strip's appearance while each host passes placement through `className`, so a change on one side does not affect the other. Adding it exposed that Question Banks was the only list page that grew `.contentArea` instead of scrolling internally, so it was brought in line with Exams and Courses: the overview scrolls inside the bank list with the header, tabs, filters, and toolbar fixed, the course index panel drops `position: sticky` for full height and independent scrolling, and the detail page scrolls inside the question table, which incidentally made its sticky header work for the first time. Merged into `dev`. Closes #658.

  * #663 Add duplicate warnings and selective exclusion to question bank import preview (PR#670) (03:11:45)
      * The same `.csv` file behaved differently depending on the entry point: bank creation read it as Respondus CSV while adding to an existing bank read a bespoke `prompt,option_a,...` format that failed the entire file on a single bad row. Unified `.csv` on Respondus CSV everywhere, removed the bespoke format, and made both entry points skip invalid rows and import the rest. For the duplicate warning itself, new questions are matched against the bank's existing ones and flagged in an Issues column: red when both the prompt and the answers match, amber when the prompt matches but the answers differ, and red for duplicates within the uploaded file. Matching ignores case, extra whitespace, and option order while respecting which option is correct. A new Skip column pre-skips flagged rows and allows any row to be skipped or restored manually, and nothing is ever blocked. Also merged the two import panels onto a shared stylesheet after they had drifted 466 lines apart, and fixed a Docker failure where `docker compose down -v && up -d` killed the stack because two migrations reapplied status rules predating `ready`, stopping the runner and leaving the worker in a crash loop. Merged into `dev`. Closes #663.

  * #674 Fix validation error in exam title (PR#680) (01:08:24)
      * The exam creation error listed every permitted symbol, leaving the instructor to compare it against their own title to find the cause. Changed it to name only the disallowed characters actually typed, moved the message from a page-level banner to directly under the Exam Title field, and made it re-evaluate while typing with the field outlined in red. `Midterm ^&*() Exam` now reports the two offending characters with them highlighted, rather than listing the full permitted set. Three message forms cover disallowed characters, a title starting with a symbol, and an empty title, the last hidden until blur or save so a freshly opened form is not red. Because a shared display name validator generates them, the same wording applies to course and question bank names, and the backend validator was updated to match. Merged into `dev`. Closes #674.

  * #681 Add manual grading for SA/Fill-in-the-blank (PR#700) (11:25:36)
      * Short answer and Cloze questions could be authored and saved but not placed on an exam, since the scanner only reads marks and there was no way to score them. Carried them through the full path: printed paper, results upload, and a grading screen inside the analysis workspace. Removed the MC/MA/TF filter from the pool view so written questions can be selected by both manual and automatic generation; printed answer fields instead of options with the answer key listing accepted answers per blank; warned and discarded the scanner's column value for written questions and took those responses in ungraded; and added a Manual Grading tab that works one question at a time, one row per student, with Correct, Partial, and Incorrect, opening a marks input only for Partial since the paper decision is already made. A question contributes nothing to statistics until all of its responses are graded, so partial values are never mistaken for a real measurement, and each student's percentage is recomputed over graded questions only. Changing someone else's mark requires a reason and is recorded in an append-only history. Added `can_grade` to TA assignment as a separate permission rather than folding it into `can_view_results`, since allowing results to be read should not silently allow marks to be changed. Also fixed Cloze default marks, which gave a five-blank question the same total as a single-line MC and capped grading at that total. Largest single item of the cycle. Merged into `dev`. Closes #681.

  * Review: PR#587 lettered short answer and cloze Add-option UI (00:10:15)
      * Reviewed Thanmay's Cloze authoring UI. Requested changes because the blanks were not tied to the prompt text: `clozeOK` only checked that each blank had two unique answers and `promptOK` only checked length, so a question defining blanks (a) and (b) without either marker appearing in the prompt could be saved. Proposed validating that every blank letter appears in the prompt as the minimal fix, and parsing the blank list out of the prompt as a follow-up to remove the manual sync entirely. Approved once the bidirectional check was added.

  * Review: PR#613 TA role limited access (01:35:15)
      * Reviewed Gabriel's TA permission work across three rounds. Found that the `exams` permission was ineffective because the read endpoints `ExamVariantPanel` depends on were still `require_instructor`, and that the `results` permission did nothing at all since `reports.py` was entirely instructor-gated while the frontend still rendered the tab from `can_view_results`. Also flagged the activation code expiry being shown as 1440 minutes and a truncated dropdown. Held approval on a second round because the TA tests only covered the availability endpoint, leaving six report endpoints without allow/deny coverage. Approved after full coverage was added.

  * Review: PR#615 Simplify and align exam draft workflow (01:40:33)
      * Reviewed Gabriel's exam draft workflow PR over two rounds. Found that unlinking a question bank did not cascade to already-linked questions, so `exam_question` rows survived and the finalization checker still treated the exam as finalizable, and that Clear and Unlink looked interchangeable while only one called the unlink API, leaving orphaned pool links. Also found the available-question count using the bank's total instead of the eligible subset, and the difficulty distribution inputs failing to normalize across all three fields, which allowed the total to exceed the questions-per-exam value.

  * Review: PR#617 Courses UI (01:04:52)
      * Reviewed Prashaant's Courses Dashboard. Requested changes for inconsistent breadcrumb labels between Analytics/Roster and Create Exam/Create QB, a missing view-all entry point for question banks matching the exams pattern, question bank rows not being clickable as a whole, and a required reload before a course could be created again after an offering was archived and restored. Approved after manually verifying each fix.

  * Review: PR#645 Student report labels, embedded workflow, and export previews (00:56:20)
      * Reviewed junkiesy's Student Report PR over two rounds. Found a silent offering substitution: changing the course filter resolved to one offering but the page loaded a different one, with no error, so the mean, median, and standard deviation were computed over a different cohort while the same selection made through the offering dropdown behaved correctly. Also found the tests did not verify what their names claimed, since the backend label test mocked the database and matched on SQL substrings while returning an empty result set, and the export preview test passed a plain object in place of a Blob. Approved after the backend test was replaced with a real database test and the preview test additions uncovered a genuine bug where a blocked popup caused the PDF path to fail silently.

  * Review: PR#654 Fix exams clarity (00:31:02)
      * Reviewed Prashaant's exam editing PR over two rounds. Traced a 409 on finalize to `question_number` drift: adding questions renumbered locally without setting `draftDirty`, while the number sent to the server came from a monotonically increasing ref, so after a deletion the client showed a valid sequence and a saved state while the database held a gap. Because the screen looked correct there was no user-side recovery. Also found that reloading after a drag reorder broke finalize, since the load path switched to insertion order while the completeness check still assumed array position matched `question_number`.

  * Review: PR#656 Scalability improvements (00:24:37)
      * Reviewed Prashaant's analytics caching PR. Treated two issues as merge-blocking: uploading results enqueued a refresh without invalidating `exam_analytics_cache`, and the summary endpoint had no freshness check, so pre-upload numbers were served until a worker overwrote them and indefinitely if no worker was running, while the delete path did clear the cache; and the refresh claim deleted the queue row outside a transaction, so a failure during aggregation dropped the request entirely, unlike the variant generation job in the same file which used a transaction and stuck-job recovery. Approved after both were fixed.

  * Review: PR#667 Analysis view (00:43:33)
      * Reviewed Khushi's analytics PR and raised six points. Found Back to Roster navigating to the exam list because the view reset effect re-ran and overwrote `activeView`, a crash path where Delete Analysis remained clickable when `exam` was null, and the Course Performance Trend plotting non-comparable exams on a single line after the title filter was removed, producing a slope with no meaning and three points all labelled the same term. Also flagged a caption describing filters that do not exist, unused CSS, and no test covering the URL-to-view sync.

  * Review PRs (02:05:20)
      * Reviewed teammate PRs across the team's features as part of the review rotation, in addition to the individually listed reviews above.

  * Auto generation specification (01:03:43)
      * Worked through the specification for the exam auto generation feature, clarifying the intended behaviour before implementation.

  * Manual verification (00:25:19)
      * Manually tested merged features on the running application to confirm behaviour matched the requirements.

  * Creating new issues (00:10:22)
      * Opened new issues for gaps found during manual verification so they were tracked rather than fixed ad hoc.

### Progress Update (since 8/4)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#519 Adapt Respondus formats for storing feedback and Points (PR#625)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#574 Support AIKEN, Blackboard, and Respondus formats for import questions inside QB (PR#594)</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#632 Feature: Export QB in PDF and Docx format (PR#647)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#630 Bug fix: remove blank page from export, remove random seed in exam parameter history (PR#655)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#658 Show licences and all our names on the bottom of website in tiny link (PR#662)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#663 Add duplicate warnings and selective exclusion to question bank import preview (PR#670)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#674 Fix validation error in exam title (PR#680)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#681 Add manual grading for SA/Fill-in-the-blank (PR#700)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Review: #587 Lettered short answer and cloze Add-option UI</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #613 TA role limited access</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #615 Simplify and align exam draft workflow</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #617 Courses UI</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #645 Student report labels, embedded workflow, and export previews</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #654 Fix exams clarity</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #656 Scalability improvements</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #667 Analysis view</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review PRs</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Auto generation specification</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Manual verification</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Creating new issues</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
</table>


### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This was the final development cycle, so the goal was to close out the Question Bank feature set and finish the remaining written-question work rather than start anything new. Eight PRs were merged, covering Respondus feedback and points storage (#519), the multi-format import carried over from the previous cycle (#574), printable PDF and Docx export (#632), the export blank page and parameter history cleanup (#630), the site footer and licence attribution (#658), duplicate warnings on import (#663), the exam title validation message (#674), and manual grading for short answer and fill-in-the-blank (#681). Alongside that I reviewed nine teammate PRs, which came to roughly a quarter of my time this cycle.

Two things went better than expected. Several of my issues turned out to be larger than the ticket described once I opened the code: the footer work exposed that Question Banks was the only list page not scrolling internally, and the duplicate warning work exposed that the same CSV file was parsed as two different formats depending on which entry point was used. Fixing the surrounding inconsistency rather than only the reported symptom was the right call, but it also meant those PRs grew well past the size I had planned for them. The other was review. Most of what I caught this cycle was not visible from the diff alone and only appeared when I ran the branch, including the offering substitution in the student report and the question number drift that made finalize fail with a state the user could not recover from.

What did not go well was pacing. My time was heavily compressed into the last two days of the cycle, with over fifteen hours logged on the final day, and the largest item of the cycle was still being merged at the end. This is the same pattern I identified in earlier retrospectives and did not correct: I recognise the problem early and act on it late. The manual grading PR is the clearest example, since I knew from the start it touched exam eligibility, printing, upload, grading, statistics, and permissions all at once, and still ran it as a single branch instead of splitting it.

On process, the review culture the team settled into worked. Change requests were treated as normal rather than as friction, and several of my own PRs went through multiple rounds before merging, including one that uncovered a 500 error on a CSV edge case I would not have found myself. The weaker part of the process remained migration numbering and branch naming, which collided repeatedly across parallel branches because we never agreed on a convention for either.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

  * Rehearse the final presentation until the delivery is solid, including timing and the handoffs between team members.

---

## 7/24 - 7/30

### Timesheet
Clockify report
![alt text](kohei-16-clockify.png)
![alt text](kohei-17-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_24_2026-07_30_2026.pdf)
- Total hours this cycle: 29:11:27

### Current Tasks (Provide sufficient detail)

  * #500 Export question bank for archiving (Issue#500, PR#541) — 03:55:09
      * Added question bank export in AIKEN / Blackboard / Respondus (txt, rtf, docx, csv), both single-bank and a bulk course-level zip, with filenames computed server-side. Rounded out the question archive/unarchive UX (Active/Archived tabs, re-activating an archived question, mutating actions disabled when the parent bank is archived). Fixed a batch of import parser bugs found while auditing: Windows-1252 fallback on non-UTF-8 files, dangling `Type:` declarations and duplicate/orphan `Answers:` entries now warned instead of silently dropped, DOCX decompression-bomb guard and table text no longer discarded, and `\u` escapes decoded correctly in the RTF preview. Addressed review findings on RTF Unicode escaping, bulk export accepting banks from different courses, and CSV formula injection in Respondus exports. Merged into dev. Closes #500.

  * #501 Share question bank (Issue#501, PR#545) — 05:25:14
      * Implemented UR2.27 / FR3.6-3.8: instructors can share a question bank by email at view or edit level, scoped to a single bank and separate from course-level collaboration. Added the `question_bank_share` table, a `bank_access` service, share CRUD plus a `shared-with-me` discovery endpoint, and widened the existing duplicate/view/edit/export endpoints to accept a share. The creator can delegate share management via a `can_manage_shares` flag that only the creator can grant or revoke, so delegation does not chain. Frontend adds a share modal, share icon and count badge, and a "Shared With Me" tab, with all controls gated on API-returned permission flags rather than derived checks. Addressed review findings on the concurrent duplicate-share race, missing shared-bank question CRUD tests, a missing `user_id` index, repeated permission queries on a single request, and a privilege escalation where a delegated manager could self-promote from view to edit. Merged into dev. Closes #501.

  * #502 Reusable question bank (Issue#502, PR#543) — 02:05:33
      * Implemented FR3.8 / FR3.9: added `POST /banks/{bank_id}/duplicate` and a "Copy to Another Course" modal on both the bank detail page and the per-course list, deep-copying questions, options, correct answers, metadata, difficulty, and topic into independent rows. Fixed the shared Modal stealing focus back on every keystroke, a stale-fetch race leaking the old course's offering into the breadcrumb after a cross-course copy, and an unhandled 500 when generating a copy name for a bank near the 200-character limit. Addressed review findings that the backend checked course ownership instead of source-bank ownership, and that target courses were restricted to creators despite FR3.8 saying "authorized to manage". Merged into dev. Closes #502.

  * #505 Import question bank in Respondus format (Issue#505, PR#539) — 02:33:32
      * Added Respondus import (txt, csv, rtf, docx) covering multiple choice, true/false, and multiple answer, completing the third format alongside the already-merged AIKEN and Blackboard support. Fixed a format auto-detection bug where a `.txt` file whose first non-blank line was not a recognizable Blackboard or Respondus signal was silently parsed as AIKEN and produced a corrupted preview; detection now scans the whole file, asks the user to pick when ambiguous, and uses identical logic on frontend and backend so the preview matches the import. Also fixed images and HTML in question text corrupting a question and merging the next one into it. Addressed a review finding that source option labels were used to resolve correct answers but discarded on persist, so a correct answer from a non-contiguous label set could land on the wrong option after import. Merged into dev. Closes #505.


  * #551 Frontend labels UI (PR#551) — 01:21:43
      * Reviewed the tags-to-labels frontend migration and requested three changes: the label colour was only shown as a dot on the Manage Labels page and never applied to the badge itself, the question create/edit form expanded inline instead of opening as a modal, and labels quick-created from the picker were always colourless. Pushed the UI fix and a test-failure fix, then approved and merged into dev.

  * #552 Frontend question bank redesign (PR#552) — 01:18:32
      * Resolved the merge conflicts bringing the labels UI and question bank sharing into the redesign branch, leaving the "Shared With Me" tab on the older layout since updating it was predicted to require substantial changes. After the reviewer flagged two blocking UI bugs, fixed the card-view action handlers, gated label editing and the status toggle for view-only recipients, preserved `can_*` flags on rename, added a swatch-based label colour picker with per-colour usage counts, moved bank card actions into a ⋮ menu, and fixed the bulk label assign/remove calls that were missing the `bankId` argument after labels became bank-scoped. Merged into dev.

  * Review: #515 Analysis backend (PR#515) — 00:33:47
      * Reviewed Khushi's backend analysis and visualization PR. Requested that result upload support multiple correct answers, since question creation, question banks, exam creation, and variant generation already do, and specified the expected CSV format along with a per-question choice between all-or-nothing and partial-credit marking plus an apply-to-all control. Requested a further change on the analytics calculations, then approved once the multi-answer handling was implemented. Merged into dev.

  * Review: #528 Exam parameters (PR#528) — 01:02:29
      * Reviewed Prashaant's exam parameters PR and requested changes on four findings: a race in auto-generate that could double an exam's question count, `total_marks` never recalculated on reconcile-apply (leaving it dependent on a frontend call that could silently fail), `Promise.all` instead of `Promise.allSettled` on multi-question mark saves so partial failures went unsurfaced, and the confirm-new-questions step being cosmetic because reconcile-apply had no parameter to accept the reviewed breakdown and always re-randomized. Approved after all four were fixed; merged into dev.

  * Review: #555 Question bank sharing hardening (PR#555) — 00:20:33
      * Reviewed Thanmay's rebase-and-harden replacement for the sharing work in PR#545. Closed it and continued on #545 instead. There was misunderstanding between Thanmay and me, so I closed it on purpose.

  * Review: #556 Exam coverage frequency on question banks (PR#556) — 00:43:11
      * Reviewed Thanmay's FR3.1 coverage count PR and requested two changes: the coverage query did not check `is_excluded`, so a question excluded from an exam still counted as used in it, and none of the existing tests covered that case; and "Used in N exams" rendered inside the status cell, reading as part of the question's active/archived status rather than separate information. Approved after both were fixed, pushed a left-alignment fix for the Actions column, and merged into dev. Closes #503.

  * Review: #557 Short-answer and cloze question types (PR#557) — 01:29:57
      * Reviewed Thanmay's FR3.5 PR and requested a critical change: the merge commit bringing #556 into the branch left literal conflict markers inside the `list_questions` SQL string, which is valid Python inside a triple-quoted string but invalid SQL, so every call raised a Postgres syntax error and 23 integration tests failed. Identified the correct side to keep and asked for a full integration run rather than a scoped one before the next merge. Approved after the fix.

  * Review: #559 OMR results import validation (PR#559) — 01:06:09
      * Reviewed Natnael's results import validation PR and raised three points: row validation continued checking answers on a row whose student number was already unrecognized, the response returned 409 only when every error in the batch was a duplicate-result error so a single unrelated failure collapsed it to 400, and the `_collect_import_error` fallback branch appeared unreachable. Approved after the answer-skip and dead-code items were addressed; merged into dev.

  * Review: #561 Frontend name validation and export icons (PR#561) — 00:35:33
      * Reviewed Natnael's validation and icon PR and requested changes on the naming policy: the 24-character limit was too restrictive for real names, and the allowed-character pattern excluded `/`, `%`, and `#`, which are realistic in course, exam, and bank names. Approved after the limit was raised and those characters were permitted; merged into dev.

* #503 Tracking reusable question bank (Issue#503, PR#546) — 00:11:00
      * Implemented FR3.1 coverage frequency: the bank's question list endpoint computes `exam_coverage_count` live as `COUNT(DISTINCT exam_id)` rather than relying on `question.usage_count`, which only increments through auto-generation and never decrements when a question is removed from an exam, and the bank detail page shows a "Used in N exams" badge. Approved by three reviewers, but closed rather than merged because the branch was stacked on the superseded #545 and mixed with unrelated share and import work. The two coverage commits were carried into #556 instead, where they appear as co-authored commits.

  * #563 Fix: UI change for question bank (Issue#563, PR#566) — 02:11:23
      * Raised after the question bank feature PRs had merged: manual UI testing showed that creating a question bank had become hard to follow once the separately-built features were combined. Consolidated the flow and reworked the UI, iterating over several rounds of change and feedback. Merged into dev. Closes #563.

  * Team meeting: Review PRs — 00:25:42
      * Team meeting to review the pull requests still open at that point.

  * #571 Fix: Adding detailed information for the coverage frequency (Issue#571) — 01:18:51
      * Raised from the requirements comparison: the coverage count shows how many exams reuse a question, but not which ones. Opened to show which question was used in which exams. Self-assigned and in progress.

  * Planning: Question bank implementation — 00:32:55
      * Took the problems surfaced by the requirements comparison, worked through what each one would need, and wrote them up as issues: #571 (coverage detail), #572 (manual creation of cloze, fill in the blank and short answer questions), #573 (history of question bank edits), and #574 (AIKEN, Blackboard and Respondus format support for question bank import).

  * Team meeting: Compare system and testing report — 02:00:14
      * Went through the URs and FRs against the current system and put the result into a table marking each one as completed, partially implemented, or incomplete. The problems that came out of it were then organised into issues.

### Progress Update (since [7/24])

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#500 Export question bank for archiving</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#501 Share question bank</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#502 Reusable question bank</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#505 Import question bank in Respondus format</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#551 Frontend labels UI</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#552 Frontend question bank redesign</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #515 Analysis backend</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #528 Exam parameters</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #555 Question bank sharing hardening</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #556 Exam coverage frequency on question banks</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #557 Short-answer and cloze question types</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #559 OMR results import validation</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #561 Frontend name validation and export icons</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#503 Tracking reusable question bank</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#563 Fix: UI change for question bank</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Team meeting: Review PRs</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#571 Fix: Adding detailed information for the coverage frequency</td>
        <td>In progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Planning: Question bank implementation</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Team meeting: Compare system and testing report</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

**What was done**

This cycle I owned the Question Bank feature set (UR2.23, UR2.25, UR2.26, UR2.27 and FR3.1 to FR3.9). Before writing any code I had to work out what the requirements were actually asking for, and then find out how each format is defined. Respondus has an official specification, so that one was clear. Blackboard and AIKEN do not, so I implemented those from my own reading of the format and then checked the result by exporting a bank and importing it into a Moodle demo instance. That was the only way to confirm the output was correct. Once a format was understood the implementation was fast. Working out what the format was took much longer than writing the parser. Question types were a second decoding problem, since each format expresses them differently, so I had to sort what we support into MCQ/TF, cloze style, and short answer before the parsers could share any structure.

The feature did not stay inside the question bank. Coverage tracking touches the exam feature and answer handling touches result upload, so a real part of the cycle went into working with the owners of those areas: asking for changes, waiting on them, and requesting changes on their PRs where the two sides did not line up.

At the end of the cycle the team went through the URs and FRs against the current system and marked each one as completed, partially implemented, or incomplete. I then took the problems that came out of that table, worked through what each one would need, and wrote them up as issues (#571 to #574). I started on #571, which adds which exams a question was used in rather than only how many.

**What went well**

Once a format was understood the implementation was fast. Working out what the format was took much longer than writing the parser. The stacked PR strategy also worked. Reviews on this team take time, so instead of waiting for each PR to land before starting the next one, I based each branch on the one before it and kept implementing. Five PRs ran in a stack (#539, #541, #543, #545, #546). Rebasing and resolving conflicts cost real time, but it was still faster than working one at a time. The UI also ended up in better shape than I expected, and the people who tested it said it was easy to follow.

**What didn't go well**

There was a communication error on the sharing work. A teammate opened a replacement PR and closed mine while I was asleep. I reopened mine, pulled the useful parts of theirs into it as co-authored commits, closed theirs, and merged mine. The same thing happened to the coverage PR (#546), which had three approvals before it was closed in favour of a fresh PR. Both were sorted out, but the duplicated work could have been avoided. A teammate also picked up two of my issues (FR3.1 and FR3.5) while I was on other work. The implementations were fine, but the issue descriptions were written loosely enough that I had to request changes to bring them in line with what the requirement actually asks for. Time was also heavily front-loaded to make peer testing (1 hour Friday, 5.5 Saturday, 8 Sunday, 10.6 Monday), then dropped to nothing for two days before picking back up on Thursday. Four long days back to back before a deadline is not a sustainable pace.

**Retrospective**

The bigger problem is structural. We build features in separate PRs and each one is fine on its own, but nobody owns the seam between them. After all the question bank PRs merged I tested the UI by hand and found that creating a question bank had become hard to follow, purely because separately built pieces had been stitched together. I fixed it as #563, but only after the merges. Comparing the requirements against the system at the end of the cycle showed the same gap in a different form: work that was merged and closed still came back as partially implemented once someone checked it against what the requirement actually asks for.


### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Presentation: prepare the material and rehearse
- UI changes from peer testing feedback
- Finish #571 Adding detailed information for the coverage frequency (in progress)
- #572 Fix the way of creating cloze-style, fill in the blank and short answer questions manually
- #573 Showing history of editing question bank
- #574 Support AIKEN, Blackboard and Respondus formats for question bank import

---

## 7/31 - 8/03

### Timesheet
Clockify report
![alt text](kohei-18-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_31_2026-08_03_2026.pdf)
- Total hours this cycle: 09:57:47

### Current Tasks (Provide sufficient detail)

  * #571 fix: Adding detailed information for the coverage frequency (00:06:10)
      * The question bank did not show which exams a question had been used in. Opened this issue and worked on it through PR#584 (Fix/571/add history question). This cycle the remaining work was finished and the PR was merged, closing the issue.

  * #573 Feature: Showing history of editing question bank (01:53:03)
      * Shared question banks did not show who changed what. Added a Question Bank History feature: a new question_bank_history table and a paginated GET /banks/{bank_id}/history endpoint that also merges in the existing tag/label history, plus a History modal on the bank detail page. It records bank metadata edits, questions added/edited/archived, tag/label changes, and share grants. History writes are transactional with the mutation they record, so a failed write rolls back the whole change instead of being dropped, and share entries are only visible to users who can manage that bank's shares. Also included a redesign of the Shared With Me tab to match the My Banks tab. Backend pytest 1448 passed and frontend Vitest 1231 passed, including regression tests for the rollback and the share visibility gate. Opened as PR#597, waiting for review.

  * #574 Feature: Support AIKEN, Blackboard, and Respondus formats for import questions inside QB (03:45:57)
      * Questions could only be imported into an existing bank from CSV. Extended POST /banks/{bank_id}/questions/import to also accept AIKEN, Blackboard, and Respondus (text/RTF/DOCX) files, reusing the format detection and parsing logic from the bank creation import endpoint. Invalid blocks are skipped so the rest of the file still imports, and CSV behaviour is unchanged. On the frontend, added a shared preview table, result panel, and manual format picker, and redesigned the import modal with a drag and drop zone and per format reference tabs with downloadable starter templates. Also redesigned the bank detail page header and added bulk Archive/Activate to the question selection toolbar. Opened as PR#594. It currently has a merge conflict in QuestionBankDetailPage.jsx that needs to be resolved before review.

  * Review: PR#570 Feature/workspace views and question editor (00:12:37)
      * Reviewed Prashaant's Courses Dashboard workspace and question editor PR after Thanmay's routing fixes were pushed. Confirmed the /courses redirects and the create course handoff were in place, approved, and merged into dev.

  * Team meeting: Presentation Preparation (04:00:00)
      * Built the presentation slides based on the project requirements, splitting the slides across the team, then went through each other's slides and redesigned them for consistency.

### Progress Update (since [7/31])

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#571 Fix: Adding detailed information for the coverage frequency</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#573 Feature: Showing history of editing question bank</td>
        <td>In progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#574 Feature: Support AIKEN, Blackboard, and Respondus formats for import questions inside QB</td>
        <td>In progress</td>
        <td>L</td>
    </tr>
    <tr>
        <td>Review: #570 Feature/workspace views and question editor</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Team meeting: Presentation Preparation</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

**What was done**

A short cycle (7/31 to 8/3) split between presentation preparation and the question bank issues that came out of last cycle's requirements review. The team built the presentation slides from the requirements, split them across members, and then redesigned each other's slides for consistency. I finished and merged #571, and took #573 (question bank edit history) and #574 (AIKEN/Blackboard/Respondus import into an existing bank) from Todo to review in the same cycle. I also reviewed and merged Prashaant's #570.

**What went well**

Good pace for a four day cycle: #571 merged, and both #573 and #574 reached review. #573 also went in with regression tests for the history rollback and the share visibility gate rather than being rushed to open the PR.

**What didn't go well**

The UI changes from peer testing feedback did not get done. Prashaant took on a large scale UI change first (#570) and reviewing that took time, so the individual UI fixes had to wait for it to land. Each PR still carries its own UI improvements in the meantime.

#574 ended the cycle with a merge conflict in QuestionBankDetailPage.jsx, because #570 changed the same page while my branch was open. I knew that would happen and did not act on it.

**Retrospective**

Last cycle's lesson was that separately built features collide at the seam, and I already had an answer for it: stacking branches so the later work sits on top of the earlier one. This cycle I could see the collision coming and still ran #570 and #574 in parallel. The cost was small, but it means the fix is not a habit yet, only something I reach for when the ordering is obvious.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Presentation: rehearse
- UI changes from peer testing feedback
- Finish #573 Showing history of editing question bank (in review)
- Finish #574 Support AIKEN, Blackboard and Respondus formats for import questions inside QB (in review)

---

## 7/24 - 7/30

### Timesheet
Clockify report
![alt text](kohei-16-clockify.png)
![alt text](kohei-17-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_24_2026-07_30_2026.pdf)
- Total hours this cycle: 29:11:27

### Current Tasks (Provide sufficient detail)

  * #500 Export question bank for archiving (Issue#500, PR#541) — 03:55:09
      * Added question bank export in AIKEN / Blackboard / Respondus (txt, rtf, docx, csv), both single-bank and a bulk course-level zip, with filenames computed server-side. Rounded out the question archive/unarchive UX (Active/Archived tabs, re-activating an archived question, mutating actions disabled when the parent bank is archived). Fixed a batch of import parser bugs found while auditing: Windows-1252 fallback on non-UTF-8 files, dangling `Type:` declarations and duplicate/orphan `Answers:` entries now warned instead of silently dropped, DOCX decompression-bomb guard and table text no longer discarded, and `\u` escapes decoded correctly in the RTF preview. Addressed review findings on RTF Unicode escaping, bulk export accepting banks from different courses, and CSV formula injection in Respondus exports. Merged into dev. Closes #500.

  * #501 Share question bank (Issue#501, PR#545) — 05:25:14
      * Implemented UR2.27 / FR3.6-3.8: instructors can share a question bank by email at view or edit level, scoped to a single bank and separate from course-level collaboration. Added the `question_bank_share` table, a `bank_access` service, share CRUD plus a `shared-with-me` discovery endpoint, and widened the existing duplicate/view/edit/export endpoints to accept a share. The creator can delegate share management via a `can_manage_shares` flag that only the creator can grant or revoke, so delegation does not chain. Frontend adds a share modal, share icon and count badge, and a "Shared With Me" tab, with all controls gated on API-returned permission flags rather than derived checks. Addressed review findings on the concurrent duplicate-share race, missing shared-bank question CRUD tests, a missing `user_id` index, repeated permission queries on a single request, and a privilege escalation where a delegated manager could self-promote from view to edit. Merged into dev. Closes #501.

  * #502 Reusable question bank (Issue#502, PR#543) — 02:05:33
      * Implemented FR3.8 / FR3.9: added `POST /banks/{bank_id}/duplicate` and a "Copy to Another Course" modal on both the bank detail page and the per-course list, deep-copying questions, options, correct answers, metadata, difficulty, and topic into independent rows. Fixed the shared Modal stealing focus back on every keystroke, a stale-fetch race leaking the old course's offering into the breadcrumb after a cross-course copy, and an unhandled 500 when generating a copy name for a bank near the 200-character limit. Addressed review findings that the backend checked course ownership instead of source-bank ownership, and that target courses were restricted to creators despite FR3.8 saying "authorized to manage". Merged into dev. Closes #502.

  * #505 Import question bank in Respondus format (Issue#505, PR#539) — 02:33:32
      * Added Respondus import (txt, csv, rtf, docx) covering multiple choice, true/false, and multiple answer, completing the third format alongside the already-merged AIKEN and Blackboard support. Fixed a format auto-detection bug where a `.txt` file whose first non-blank line was not a recognizable Blackboard or Respondus signal was silently parsed as AIKEN and produced a corrupted preview; detection now scans the whole file, asks the user to pick when ambiguous, and uses identical logic on frontend and backend so the preview matches the import. Also fixed images and HTML in question text corrupting a question and merging the next one into it. Addressed a review finding that source option labels were used to resolve correct answers but discarded on persist, so a correct answer from a non-contiguous label set could land on the wrong option after import. Merged into dev. Closes #505.


  * #551 Frontend labels UI (PR#551) — 01:21:43
      * Reviewed the tags-to-labels frontend migration and requested three changes: the label colour was only shown as a dot on the Manage Labels page and never applied to the badge itself, the question create/edit form expanded inline instead of opening as a modal, and labels quick-created from the picker were always colourless. Pushed the UI fix and a test-failure fix, then approved and merged into dev.

  * #552 Frontend question bank redesign (PR#552) — 01:18:32
      * Resolved the merge conflicts bringing the labels UI and question bank sharing into the redesign branch, leaving the "Shared With Me" tab on the older layout since updating it was predicted to require substantial changes. After the reviewer flagged two blocking UI bugs, fixed the card-view action handlers, gated label editing and the status toggle for view-only recipients, preserved `can_*` flags on rename, added a swatch-based label colour picker with per-colour usage counts, moved bank card actions into a ⋮ menu, and fixed the bulk label assign/remove calls that were missing the `bankId` argument after labels became bank-scoped. Merged into dev.

  * Review: #515 Analysis backend (PR#515) — 00:33:47
      * Reviewed Khushi's backend analysis and visualization PR. Requested that result upload support multiple correct answers, since question creation, question banks, exam creation, and variant generation already do, and specified the expected CSV format along with a per-question choice between all-or-nothing and partial-credit marking plus an apply-to-all control. Requested a further change on the analytics calculations, then approved once the multi-answer handling was implemented. Merged into dev.

  * Review: #528 Exam parameters (PR#528) — 01:02:29
      * Reviewed Prashaant's exam parameters PR and requested changes on four findings: a race in auto-generate that could double an exam's question count, `total_marks` never recalculated on reconcile-apply (leaving it dependent on a frontend call that could silently fail), `Promise.all` instead of `Promise.allSettled` on multi-question mark saves so partial failures went unsurfaced, and the confirm-new-questions step being cosmetic because reconcile-apply had no parameter to accept the reviewed breakdown and always re-randomized. Approved after all four were fixed; merged into dev.

  * Review: #555 Question bank sharing hardening (PR#555) — 00:20:33
      * Reviewed Thanmay's rebase-and-harden replacement for the sharing work in PR#545. Closed it and continued on #545 instead. There was misunderstanding between Thanmay and me, so I closed it on purpose.

  * Review: #556 Exam coverage frequency on question banks (PR#556) — 00:43:11
      * Reviewed Thanmay's FR3.1 coverage count PR and requested two changes: the coverage query did not check `is_excluded`, so a question excluded from an exam still counted as used in it, and none of the existing tests covered that case; and "Used in N exams" rendered inside the status cell, reading as part of the question's active/archived status rather than separate information. Approved after both were fixed, pushed a left-alignment fix for the Actions column, and merged into dev. Closes #503.

  * Review: #557 Short-answer and cloze question types (PR#557) — 01:29:57
      * Reviewed Thanmay's FR3.5 PR and requested a critical change: the merge commit bringing #556 into the branch left literal conflict markers inside the `list_questions` SQL string, which is valid Python inside a triple-quoted string but invalid SQL, so every call raised a Postgres syntax error and 23 integration tests failed. Identified the correct side to keep and asked for a full integration run rather than a scoped one before the next merge. Approved after the fix.

  * Review: #559 OMR results import validation (PR#559) — 01:06:09
      * Reviewed Natnael's results import validation PR and raised three points: row validation continued checking answers on a row whose student number was already unrecognized, the response returned 409 only when every error in the batch was a duplicate-result error so a single unrelated failure collapsed it to 400, and the `_collect_import_error` fallback branch appeared unreachable. Approved after the answer-skip and dead-code items were addressed; merged into dev.

  * Review: #561 Frontend name validation and export icons (PR#561) — 00:35:33
      * Reviewed Natnael's validation and icon PR and requested changes on the naming policy: the 24-character limit was too restrictive for real names, and the allowed-character pattern excluded `/`, `%`, and `#`, which are realistic in course, exam, and bank names. Approved after the limit was raised and those characters were permitted; merged into dev.

* #503 Tracking reusable question bank (Issue#503, PR#546) — 00:11:00
      * Implemented FR3.1 coverage frequency: the bank's question list endpoint computes `exam_coverage_count` live as `COUNT(DISTINCT exam_id)` rather than relying on `question.usage_count`, which only increments through auto-generation and never decrements when a question is removed from an exam, and the bank detail page shows a "Used in N exams" badge. Approved by three reviewers, but closed rather than merged because the branch was stacked on the superseded #545 and mixed with unrelated share and import work. The two coverage commits were carried into #556 instead, where they appear as co-authored commits.

  * #563 Fix: UI change for question bank (Issue#563, PR#566) — 02:11:23
      * Raised after the question bank feature PRs had merged: manual UI testing showed that creating a question bank had become hard to follow once the separately-built features were combined. Consolidated the flow and reworked the UI, iterating over several rounds of change and feedback. Merged into dev. Closes #563.

  * Team meeting: Review PRs — 00:25:42
      * Team meeting to review the pull requests still open at that point.

  * #571 Fix: Adding detailed information for the coverage frequency (Issue#571) — 01:18:51
      * Raised from the requirements comparison: the coverage count shows how many exams reuse a question, but not which ones. Opened to show which question was used in which exams. Self-assigned and in progress.

  * Planning: Question bank implementation — 00:32:55
      * Took the problems surfaced by the requirements comparison, worked through what each one would need, and wrote them up as issues: #571 (coverage detail), #572 (manual creation of cloze, fill in the blank and short answer questions), #573 (history of question bank edits), and #574 (AIKEN, Blackboard and Respondus format support for question bank import).

  * Team meeting: Compare system and testing report — 02:00:14
      * Went through the URs and FRs against the current system and put the result into a table marking each one as completed, partially implemented, or incomplete. The problems that came out of it were then organised into issues.

### Progress Update (since [7/24])

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#500 Export question bank for archiving</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#501 Share question bank</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#502 Reusable question bank</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#505 Import question bank in Respondus format</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#551 Frontend labels UI</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#552 Frontend question bank redesign</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #515 Analysis backend</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #528 Exam parameters</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #555 Question bank sharing hardening</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #556 Exam coverage frequency on question banks</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #557 Short-answer and cloze question types</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #559 OMR results import validation</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #561 Frontend name validation and export icons</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#503 Tracking reusable question bank</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#563 Fix: UI change for question bank</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Team meeting: Review PRs</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#571 Fix: Adding detailed information for the coverage frequency</td>
        <td>In progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Planning: Question bank implementation</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Team meeting: Compare system and testing report</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

**What was done**

This cycle I owned the Question Bank feature set (UR2.23, UR2.25, UR2.26, UR2.27 and FR3.1 to FR3.9). Before writing any code I had to work out what the requirements were actually asking for, and then find out how each format is defined. Respondus has an official specification, so that one was clear. Blackboard and AIKEN do not, so I implemented those from my own reading of the format and then checked the result by exporting a bank and importing it into a Moodle demo instance. That was the only way to confirm the output was correct. Once a format was understood the implementation was fast. Working out what the format was took much longer than writing the parser. Question types were a second decoding problem, since each format expresses them differently, so I had to sort what we support into MCQ/TF, cloze style, and short answer before the parsers could share any structure.

The feature did not stay inside the question bank. Coverage tracking touches the exam feature and answer handling touches result upload, so a real part of the cycle went into working with the owners of those areas: asking for changes, waiting on them, and requesting changes on their PRs where the two sides did not line up.

At the end of the cycle the team went through the URs and FRs against the current system and marked each one as completed, partially implemented, or incomplete. I then took the problems that came out of that table, worked through what each one would need, and wrote them up as issues (#571 to #574). I started on #571, which adds which exams a question was used in rather than only how many.

**What went well**

Once a format was understood the implementation was fast. Working out what the format was took much longer than writing the parser. The stacked PR strategy also worked. Reviews on this team take time, so instead of waiting for each PR to land before starting the next one, I based each branch on the one before it and kept implementing. Five PRs ran in a stack (#539, #541, #543, #545, #546). Rebasing and resolving conflicts cost real time, but it was still faster than working one at a time. The UI also ended up in better shape than I expected, and the people who tested it said it was easy to follow.

**What didn't go well**

There was a communication error on the sharing work. A teammate opened a replacement PR and closed mine while I was asleep. I reopened mine, pulled the useful parts of theirs into it as co-authored commits, closed theirs, and merged mine. The same thing happened to the coverage PR (#546), which had three approvals before it was closed in favour of a fresh PR. Both were sorted out, but the duplicated work could have been avoided. A teammate also picked up two of my issues (FR3.1 and FR3.5) while I was on other work. The implementations were fine, but the issue descriptions were written loosely enough that I had to request changes to bring them in line with what the requirement actually asks for. Time was also heavily front-loaded to make peer testing (1 hour Friday, 5.5 Saturday, 8 Sunday, 10.6 Monday), then dropped to nothing for two days before picking back up on Thursday. Four long days back to back before a deadline is not a sustainable pace.

**Retrospective**

The bigger problem is structural. We build features in separate PRs and each one is fine on its own, but nobody owns the seam between them. After all the question bank PRs merged I tested the UI by hand and found that creating a question bank had become hard to follow, purely because separately built pieces had been stitched together. I fixed it as #563, but only after the merges. Comparing the requirements against the system at the end of the cycle showed the same gap in a different form: work that was merged and closed still came back as partially implemented once someone checked it against what the requirement actually asks for.


### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Presentation: prepare the material and rehearse
- UI changes from peer testing feedback
- Finish #571 Adding detailed information for the coverage frequency (in progress)
- #572 Fix the way of creating cloze-style, fill in the blank and short answer questions manually
- #573 Showing history of editing question bank
- #574 Support AIKEN, Blackboard and Respondus formats for question bank import

---

## 7/21 - 7/23

### Timesheet
Clockify report
![alt text](kohei-15-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_21_2026-07_23_2026.pdf)
- Total hours this cycle: 14:21:11

### Current Tasks (Provide sufficient detail)

  * #493 Fix/Student Roaster (PR#495, Issue#493)
      * Reworked error handling on the Student Roster page and added bulk student management. Errors now render at the point of action (under each input for the Add form, under the specific cell for inline edits, next to the Delete control for bulk partial failures) instead of a single page-wide banner. Added checkbox row/select-all selection with bulk delete, made the CSV import preview validate against the currently-loaded roster instead of only within the file, and replaced the Course Detail student modal with direct navigation to the Roster page. Review flagged that CSV structural validation errors were being calculated but no longer rendered after the summary component was removed; fixed and merged into dev. Closes #493.

  * #506 Import question bank in AIKEN format (PR#509, Issue#506, parent Issue#499)
      * Added instructor-facing question bank import from AIKEN files. An import always creates a new bank and can optionally assign it to a course offering in the same request. Parsing is lenient and partial: invalid question blocks are skipped and reported with the reason rather than blocking the whole file, and blank lines are treated as the only block boundary so a malformed block cannot corrupt its neighbours. Added a shared QuestionBankImportPanel with file preview, skip confirmation, and post-import skipped-question reporting, wired into both the course-offering banks page and the global /question-banks page. Addressed review findings on stale file reads overwriting the preview, course/offering lifecycle validation being outside the write transaction, bank-stat recalculation happening after commit, missing file size and question-count limits, and bank name uniqueness not being revalidated under the course row lock. Merged into dev. Closes #506.

  * #504 Import question bank in Blackboard format and #508 mandatory question difficulty (PR#516, Issue#504, Issue#508)
      * Added Blackboard tab-delimited import for MC/MA/TF, with the file format auto-detected from content rather than extension so the existing import UI and endpoint handle both AIKEN and Blackboard with no format picker. Blank lines between records are surfaced as invalid rows rather than silently skipped. Made difficulty required on every write path (question form, API, CSV import, and both file imports), with one difficulty for a whole file plus per-question overrides and a confirmation before a bulk change overwrites them, a NOT NULL constraint on the database, and existing rows backfilled to medium. Review found QuestionUpdate still accepted an explicit null difficulty, which would hit the new constraint instead of returning a validation error; fixed to reject it with a 422. Merged into dev. Closes #504, #508.

  * #505 Import question bank in Respondus format (Issue#505)
      * Documented the Respondus Standard Format from the official Respondus 4.0 documentation as the basis for implementation: common question/answer syntax and correct-answer marking, the trailing Answers list alternative, type declarations for essay, fill in the blank, matching and multiple response, the TF and MR and matching and fill-in-the-blank rules, optional Title/Points/feedback/image/HTML elements, and the 34-column CSV layout with its differing type codes. In progress.

  * Review: #479 Redesign Exam Details: unify metadata + question builder into one page (PR#479, Issue#481)
      * Found a check-then-act race in update_exam and unarchive_exam: both read the exam with an unlocked SELECT, validate the requested transition against that snapshot, then UPDATE with a WHERE clause that only matches exam_id and created_by_user_id, with no transaction, row lock, or expected-status guard. A concurrent archive can therefore be silently overwritten, bypassing the "archived exams cannot be modified" rule enforced elsewhere in the same function. Pointed to the existing lock_exam_history convention in the codebase as the pattern to follow. Also reproduced live that duplicating an exam with a title near the 255-character limit appends " (Copy)" past the column limit and returns a raw 500 from an unhandled StringDataRightTruncationError, since the duplicate endpoint only catches UniqueViolationError. Both were addressed with a row lock inside a transaction and a title length guard. Verified the rest by running the feature manually and reading the changed code, then approved; merged into dev.

  * Review: #483 Fix/Add Results Import Validation Summary (PR#483, Issue#482)
      * Requested changes on three findings. Import error codes were being guessed after the fact by string-matching the message text, even though the raise sites already knew the exact error, so a wording change could silently break the mapping. Any failure occurring before row parsing skipped rows_total, so a rejected upload reported rows_rejected 0 alongside error_count 1, verified live with a CSV missing variant_label. The Accepted line hardcoded a success checkmark, so a fully rejected upload still rendered a green tick next to "Accepted 0 of 10". After the fix moved codes to the raise sites, re-reviewed and found only two of the seven new codes were asserted in tests, leaving five that could be misassigned without any test catching it; requested assertions for those as well. Verified the rest by running the upload paths manually and reading the changed code, then approved; merged into dev.

  * Planning: Question bank implementation
        * Went through the given URs and FRs for question bank management and wrote out the issues needed to implement them (Issues #499 to #503, and the import sub-issues #504, #505, #506, #512, #517, #519).

    * Discuss with Gabi, Prashaant
        * Discussed why difficulty needs to be mandatory on every question, explained the reasoning to Gabi and Prashaant, and reached agreement before implementing it (#508).

### Progress Update (since [7/21])

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#493 Fix/Student Roaster</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#506 Import question bank in AIKEN format</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#504 Import question bank in Blackboard format, #508 mandatory question difficulty</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>#505 Import question bank in Respondus format</td>
        <td>In progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #479 Redesign Exam Details</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #483 Fix/Add Results Import Validation Summary</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Planning: Question bank implementation</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Discuss with Gabi, Prashaant</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle the team compared the official requirements against the current system and grouped the remaining work by feature. I took Question Bank implementation. I finished the Student Roster fix (#493) first because the team had agreed it should come before the feature work, then moved onto question bank import.

I sequenced the import formats by how much they demanded of the parser. AIKEN came first as the basic case, then Blackboard, which has several question types but arrives as a single tab-delimited txt format, and Respondus last because it spans multiple file formats as well as multiple question types. AIKEN (#506) and Blackboard MC/MA/TF plus mandatory difficulty (#504, #508) are merged; Respondus (#505) is in progress. I opened a separate PR for the difficulty work (#510) but folded it into #516, since the changed areas overlapped too heavily to review or merge the two independently.

The main difficulty was that the deeper I went into these issues, the larger the changes each one demanded. Closing one issue kept surfacing another: Blackboard FIB and FIB_PLUS (#512) turned out to need schema changes rather than just a parser, and both the Respondus fill-in-the-blank case (#517) and feedback/points storage across all three formats (#519) had to be split out as their own issues. Handling the many distinct error types in each format also took longer than expected, as did the UI, where deciding the simplest possible flow for the instructor was the part I spent the most time on.


### Next Cycle Goals (What are you going to accomplish during the next cycle)

Finish the remaining question bank issues and get good quality user feedback at peer testing.

- Import Question Bank (#499, 2/6 sub-issues done):
  - Import qb in Respondus format (#505)
  - Import qb in Blackboard format: FIB, FIB_PLUS (#512)
  - Import qb in Respondus format, Type: F only (#517)
  - Adapt AIKEN, Blackboard and Respondus formats for storing feedback and Points (#519)
- Export and archive question bank (#500)
- Share question bank (#501)
- Reusable question bank (#502)
- Tracking reusable question bank (#503)
- Adapt the system for the multiple answer schema (MA) (#520), assigned with natsofek

---

## 7/17 - 7/20

### Timesheet
Clockify report
![alt text](kohei-14-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_17_2026-07_20_2026.pdf)
- Total hours this cycle: 8:03:56

### Current Tasks (Provide sufficient detail)

  * #464 Make Shared Question Banks Read-Only (PR#474, Issue#464)
      * Implemented shared question bank viewing: instructors can view (not edit) other instructors' banks, including archived ones, for reuse across offerings. Added a "Shared Banks" section, made bank detail and question lists viewable by any instructor, and hid edit/delete/import controls for non-owners behind a read-only banner. On review, found the current question bank design too weak to extend cleanly, so closed the PR to redesign the QB structure before resuming. Will reopen after redesign.

  * #473 Shared QB as duplicatable and editable (PR#475, Issue#473)
      * Implemented bank duplication: instructors can duplicate any accessible bank (own or another instructor's, including archived) into one of their own courses, creating a fully independent editable copy with all questions reset to active. Built on the #464 commits. Closed alongside #474 for the same QB redesign; will reopen after redesign.

  * #469 Fix/Add Correct-Answer Labels to Question Forms (PR#469, Issue#468)
      * Took over Thanmay's correct-answer label PR after it stalled with no response. Reviewed the changes, found the UI feedback had been implemented incorrectly, fixed it to match the intended behavior (added the checkbox label, corrected the feedback handling), and merged into dev after re-approval.

  * Review: #449 Improve exam finalization and pool feedback (PR#449, Issue#448)
      * Reviewed natsofek's finalization/pool-feedback PR across multiple rounds. Flagged that "Generate exam draft" stayed clickable while Pool Availability was invalid and failed silently, that a hardcoded default distribution was auto-saved before the instructor configured anything, and that Generation Configuration was too dense. In later rounds, caught three further bugs: auto-generation no longer synced exam.total_marks (making finalization fail with a 409), regeneration produced non-contiguous question numbers, and the Question Availability section disappeared on invalid count edits. After all were addressed, approved and merged into dev.

  * Review: #479 Redesign Exam Details: unify metadata + question builder into one page (PR#479, Issue#481)
      * Reviewed PrashaantM's large Exam Details redesign PR and requested changes. Identified an exam status lifecycle bypass (a draft can PATCH straight to ongoing/completed via a raw API call, skipping the finalization checks and landing the exam in an unrecoverable state that permanently blocks variant generation), flagged three oversized components (ExamDetailPage 1106, ExamListView 799, ExamParametersPanel 640 lines) as a maintainability risk, noted a useResizableColumns edge case where releasing the mouse outside the window leaves the drag listeners attached, and gave detailed UI feedback. PR still open with conflicts; requested changes pending.

  * Team meeting: List remaining unimplemented feature
      * Decided to freeze the current backlog of in-progress features until the redesign lands and the system is more stable. Tested the system to find bugs and gaps, compared it against the official requirements, and created issues for the requirements not yet implemented. The gap between the system and the official requirements was divided into seven major issues across the team.


### Progress Update (since 7/17)

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>#464 Make Shared Question Banks Read-Only</td>
        <td>In progress</td>
        <td>M</td>
    </tr>
    <tr>
        <td>#473 Shared QB as duplicatable and editable</td>
        <td>In progress</td>
        <td>S</td>
    </tr>
    <tr>
        <td>#469 Fix/Add Correct-Answer Labels to Question Forms</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
    <tr>
        <td>Review: #449 Improve exam finalization and pool feedback</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Review: #479 Redesign Exam Details</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>Team meeting: List remaining unimplemented feature</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

After peer testing and the following bug fixes, we reviewed the official required features and found many of them still incomplete. The team decided that stacking new features on the current codebase was the wrong move: the existing design was too weak to extend cleanly, so we chose to fix bugs and redesign first, then implement the rest on a more stable base. We froze the in-progress backlog, compared the system against the official requirements, and split the gap into seven major issues across the team.

My own work followed the same reasoning. I implemented shared question bank viewing (#464) and duplication (#473), but found the current QB design too weak to extend, so I closed both PRs to redesign first rather than merge something I would have to unwind later. Most of my remaining effort went into reviews (#449, #479), where I caught several real bugs before they reached dev, and taking over a stalled correct-answer label PR (#469) to fix and merge it.

What did not go well is that my two shared QB features did not reach dev this cycle. Closing them was the right call, but the feature work carries over and the redesign it depends on has not started yet.


### Next Cycle Goals (What are you going to accomplish during the next cycle)

The team goal for next cycle is to complete the redesign and work through the remaining bug fixes. My area is the Student Roster, plus remaining bug fixes.

Student Roster:

  1. Attach every user feedback error to its specific component. All errors are currently displayed at the top instead of next to the field or control they relate to.
  2. Button error feedback should stay on screen for one second only.
  3. Input field feedback should stay until the user makes any change to that field.
  4. Add a select button above the trash option on the student roster so multiple students can be selected and deleted at once, with a hover definition.

---

## 7/14 - 7/16

### Timesheet
Clockify report
![alt text](kohei-13-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_14_2026-07_16_2026.pdf)
- Total hours this cycle: 7:00:27

### Current Tasks (Provide sufficient detail)

  * #441 Add contextual back navigation to workflow pages (PR#450)
      * Workflow pages had no visible way back: users depended on browser history, and what existed was inconsistent and duplicated (a sidebar back button, a sidebar vertical breadcrumb, and page-local "Back to X" buttons all coexisting). Replaced all of it with a single horizontal breadcrumb across 8 pages (Exam Detail, Question Bank Detail and list, Exam Analysis, Course Detail, Offering Roster, New/Edit Exam, Exam Builder), and hid the now-redundant shared sidebar on those pages. Extended the exam and question-bank detail endpoints to return course/offering fields so breadcrumbs resolve on direct URL access, and added per-page tests for the link targets. Fixed a review finding that opening New Exam from an older offering showed that offering in the breadcrumb while the form still defaulted to the newest one, which could create the exam under the wrong offering. Approved by junkiesy; awaiting a second approval to merge. Closes #441.

  * Review: Fix/UI workflow 2 (PR#440)
      * Reviewed Prashaant's UI workflow redesign (course cards, Question Banks overview, Export Exam filters and download-all). Requested changes on a silent data-loss bug: dragging to reorder while a filter was active saved an order containing only the visible banks, dropping the rest, and corrupted the sibling page's ordering through the same storage key. Fixed; approved and merged.

  * Review: Split/01/frontend foundation (PR#436)
      * Reviewed the foundation PR for the instructor-workspace redesign (shared UI kit, design tokens, API error fallbacks). Requested changes on two latent defects: the shared FormField silently lost its label/input association for any multi-child usage, and the JWT payload decoder threw uncaught on malformed or truncated tokens. Both fixed; approved and merged.

  * Review: Fix: Automatically refresh variants after generation (PR#445, Issue#444)
      * Reviewed the automatic variant-list refresh. Requested changes on two issues: the reported count came from a value echoed back by the backend rather than the variants actually rendered, so it could drift; and the reassuring "displayed variants were preserved" message this PR added never rendered on network failure, so a blocked refresh showed a red error and a green success message at the same time. Both addressed; approved. PR open pending the other reviewer's re-review.

  * Review: Improve exam finalization and pool feedback (PR#449, Issue#448)
      * Reviewed the exam finalization and pool-availability changes. Requested changes on two issues: "Generate exam draft" stays clickable during a pool shortage and the PR's own error handling swallows the resulting failure, so the user gets a spinner and then nothing at all; and the page auto-saves a hardcoded default difficulty distribution on first load, so the shortage error blames the instructor for counts they never set. PR open pending changes.

  * Team meeting: Post peer testing
      * Post-peer-testing meeting where the team agreed on a merge freeze for demo days (branches merged by noon the day before each event), logged the July 14th testing feedback and remaining bugs into the backlog, and decided that remaining tasks are picked up by whoever is available rather than divided up in advance.

### Progress Update (since 7/14)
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
        <td>#441 Add contextual back navigation to workflow pages (PR#450)
        </td>
        <td>In progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Fix/UI workflow 2 (PR#440)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Split/01/frontend foundation (PR#436)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Automatically refresh variants after generation (PR#445)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Improve exam finalization and pool feedback (PR#449)
        </td>
        <td>In progress
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Team meeting: Post peer testing
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

Peer testing on Tuesday exposed that a UI change merged right before the event had broken parts of the system, so testers hit failures that had nothing to do with the features being tested. In the post-peer-testing meeting the team put a rule in place to prevent this: branches must be merged by noon the day before each demo event, so there is time to confirm the current implementation actually works before anyone tests it. The same meeting addressed the fact that our pace is not enough to finish on the current plan, so we also tightened how PR reviews are managed. We then collected the peer testing responses from the Google Form, combined them with the existing issues, and produced a single bug fix list of 51 items to work through in order.

My own work this cycle was the back navigation fix. The number of pages it touched was larger than expected, so most of the effort went into identifying every affected page and reasoning about the overall system flow rather than the implementation itself. Having acted as an observer during peer testing helped here: watching where users actually got stuck made it much easier to design the navigation from the user's point of view instead of from the page structure.

What did not go well is the plan itself. Three issues were supposed to be merged by Friday night, and that is not on track.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

Work through the shared bug fix list.

- Merge the carry-over back navigation work (#441 / PR#450) and the remaining issues that did not land by this cycle's Friday deadline.
- Pick up items from the bug fix list based on priority and dependencies. Picked up #451 (Add Results Upload Action to Exam Pages), and will pick the next one after opening its PR.

---


## 7/10 - 7/13

### Timesheet
Clockify report
![alt text](kohei-12-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_10_2026-07_13_2026.pdf)
- Total hours this cycle: 11:34:29

### Current Tasks (Provide sufficient detail)

  * #336 Fix: Allow adding student to different course offerings at the same course
      * Investigated the reported bug where a student on one offering's roster couldn't be added to another offering of the same course. On verification it no longer reproduced, and no fixing commit could be found. Closed as not planned (not reproducible), to reopen if it resurfaces.

  * #337 Fix: replace dummy Upload History with real result upload data (PR#381)
      * The results upload page showed 3 hardcoded Upload History rows not tied to any API call. Replaced them with real upload history data from the backend. Closes #337 (merged via PR#381).

  * #340 Make archived courses read-only (PR#387)
      * Archiving a course didn't actually block edits to its children (Offerings, Exams, Question Banks, Questions, Roster): direct API calls bypassing the UI still succeeded. Added backend enforcement so write endpoints on question_banks, exams, questions, and roster return 409 "Archived courses cannot be modified" when the parent course is archived, plus matching frontend disable + notice UI on Roster and Question Banks. Also fixed two bugs: unarchiving a course left its offerings stuck archived (now cascades them back to active), and the Course Detail badge stayed green when archived (now switches to gray). Part of parent #339. Merged via PR#387, closes #340.

  * Review: Exam variant generation combined (PR#390, Issue#4)
      * Reviewed the combined variant-generation PR. Flagged an inconsistency where the same variant showed a different version label in the list vs. its Preview/Answer Key modals, and suggested using the server-side version_number in both. The PR was merged by another reviewer while my review was still in progress, so the comment stands as a post-merge note rather than a blocking review.

  * Review: Parametric exam schema and service (PR#392, Issue#5)
      * Reviewed the parametric exam schema and auto-generation service (sub-tasks 5.1/5.2). Requested changes on two backend inconsistencies: (1) for a mandatory question with no difficulty set, validate_question_pool only warned (and over-counted the pool draw, still reporting valid) while select_questions_by_criteria raised: same input, opposite outcomes; (2) added_count and usage_count were incremented even when ON CONFLICT DO NOTHING skipped the insert, over-reporting questions added and inflating usage_count for re-selected questions, which skews future low-usage selection. Both fixed (shared validation helper plus INSERT ... RETURNING); approved and merged.

  * Review: Add finalize exam action on exam detail page (PR#399)
      * Reviewed the Finalize Exam UI over several rounds. First: the new Finalize button was unreachable for draft exams (no menu entry point, URL-only). After a draft entry point was added, flagged three more: an undefined CSS var (--accent) left the button nearly invisible; the same destination carried two different labels depending on status; and the confirm wording ("cannot be undone from the UI") was developer-facing and misleading, since the backend rejects reverting outright. Also noted the missing Back to Exams link as a non-blocker. All addressed; approved and merged.

  * Review: Add outbound email delivery service, console/SMTP backends (PR#405, Issue#373)
      * Reviewed the outbound email delivery service (console backend for dev/CI, SMTP for production, selected via EMAIL_BACKEND). Confirmed it correctly avoids hitting a real SMTP server in development and that the service was well tested. Approved and merged, no changes requested.

  * Review: Password reset OTP (PR#406, Issue#374)
      * Reviewed the switch from link-based password reset to a 6-digit OTP. Requested changes on a test that permanently mutates the shared instructor@example.com password and only restores it if every prior assertion passes: an early assertion failure would skip the restore and leave the seed password changed, breaking other tests. Asked for try/finally so the restore always runs. Fixed; approved and merged.

  * Review: Password reset UI (PR#407, Issue#408)
      * Reviewed the two-step forgot-password UI for the OTP flow. Requested changes: a failed "Resend code" surfaced its error only in the Step 1 (email) view, but the Resend link lives in Step 2 (code entry), so a failed resend gave no visible feedback (confirmed by stopping the backend and clicking Resend). Asked to render the error in Step 2 as well. Fixed; approved and merged.

  * Review: Account activation (PR#414, Issue#409)
      * Reviewed the backend account-activation endpoint reusing the OTP system. Requested changes: neither confirm_account_activation nor the account_activation_token path through verify_and_lock_otp had any test coverage (that helper was only exercised indirectly via the password-reset path). Coverage added; approved and merged.

  * Review: Admin instructor accounts (PR#416, Issue#411)
      * Reviewed the admin-managed instructor account creation that wires up the activation flow (admin no longer sets a password; the instructor activates via an emailed code). Approved and merged.

  * Review: Profile popup (PR#418, Issue#413)
      * Reviewed the sidebar profile popup. Requested a change: the sidebar avatar showed initials (from first/last name) but the adjacent text showed the email, so they didn't correspond, whereas the popup correctly pairs the initials with the full name. Suggested showing the name in the sidebar row to match the initials. Fixed; approved and merged.

  * Team meeting: Before Peer testing
      * Split into two groups ahead of peer testing: one reviewing the remaining open PRs, the other preparing the peer testing documents. Joined the PR review group. The group also did a final review of the peer testing documents together.

  * Team meeting: Review PRs and move on to next bugs
      * Team meeting to review the open PRs together and decide which bugs to pick up next.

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
        <td>#336 Fix: Add student to multiple offerings (same course)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>#337 Fix: Real Upload History data (PR#381)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>#340 Make archived courses read-only (PR#387)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review: Parametric exam schema & service (PR#392)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Finalize exam action (PR#399)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Outbound email delivery service (PR#405)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Password reset OTP (PR#406)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Password reset UI (PR#407)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Account activation (PR#414)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Admin instructor accounts (PR#416)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Profile popup (PR#418)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Team meeting: Before Peer testing
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Team meeting: Review PRs and move on to next bugs
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

**Reflection**

The plan for this cycle was to clear my assigned bugs and demo a bug-free build at peer testing. That was only partially met. Of my three assigned issues, #337 (real Upload History data) went smoothly, and #340 (archived courses read-only) was completed on schedule. #336 (adding a student to multiple offerings of the same course) could not be reproduced on verification and no fixing commit was found, so it was closed as not planned. Aside from #336, the assigned work was fixed on time as planned.

#340 was the hardest call. When a course is archived, its children (course offerings, student roster, exams, question banks, questions) should all become read-only, but each behaved differently. Student roster was the only one that could be made read-only cleanly. Question banks are scoped by course_id only (not per offering), so the fix was to disable new question bank creation at the course level and reject write endpoints with 409 on the backend; questions remain viewable. Exams could not follow the same page-level pattern, since the exam list is a single integrated view spanning all courses/offerings rather than one scoped page, so that was deferred to a follow-up.

What didn't go well: the open PRs were not all reviewed and merged as planned. They dragged on until Monday night, which left time only for the critical bugs. The UI/UX-level bugs are still unfixed.

**Retrospective**

The main process change this cycle was on code review, which hadn't been working well before: a PR I had reviewed turned out to have an error I'd missed. For PRs with a large line count, I first had AI review the code and explain what it does, then read the code myself and asked the AI targeted questions about the parts that looked risky to confirm them. Where manual testing was possible, I ran through various edge cases to check the system didn't break and handled them correctly, and verified the test cases covered those paths too. I did a lot of review this cycle, and this approach made it more thorough than before.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

Act on the feedback from next week's activities and work through the remaining known issues. Two main sources of work:

- Identify and implement improvements based on the results of Tuesday's peer testing and the sponsor town hall (where we can ask the sponsor questions directly).
- Work through the current list of bugs and the outstanding UI/UX issues that were deprioritized this cycle in favor of the critical fixes.

---

## 7/7 - 7/9

### Timesheet
Clockify report
![alt text](kohei-11-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_07_07_2026-07_09_2026.pdf)
- Total hours this cycle: 6:11:07

### Current Tasks (Provide sufficient detail)

  * #338 Clean up demo data after integration tests run (PR#344)
      * In review. Integration tests were leaving their seeded dummy data in the DB. This PR adds scoped DELETEs (by test-created IDs, in FK-safe order) after each test so it doesn't leak into later test/demo views. Test-code only. Addressed PrashaantM's review by moving teardown into try/finally + rollback so cleanup runs even when an assertion fails. All 54 integration tests pass. Closes #338.

  * Checking implemented features
      * Ran the system end-to-end to verify which features had actually been implemented and to surface where bugs existed. Worked through the running application feature by feature (checking real behavior rather than reading code), comparing observed behavior against the intended feature set.

  * Create Issues
      * Following the Team Meeting: Find bugs, created GitHub issues from the pooled bugs after they had been grouped by type, so each defect could be tracked and assigned.

  * Team Meeting: Find bugs
      * Team meeting where each member brought the bugs they had found and the group sorted them by type/category, forming the basis for the subsequent issue creation.

  * Team meeting with Ishaan: work on both issues
      * Split the categorized bugs with Ishaan: I took on a small part of his issue, and we decided he would solo-own the large issue (backend bidirectional data connectivity, updating related data across the system when results/analysis are uploaded). Also clarified the concrete scope of this issue.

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
        <td>#338 Clean up demo data after integration tests (PR #344)
        </td>
        <td>In review
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Checking implemented features
        </td>
        <td>Completed
        </td>
        <td>S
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
        <td>Team Meeting: Find bugs
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Team meeting with Ishaan: work on both issues
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

We managed to hit the MVP deadline this past Tuesday, but the speed of getting there (and the rushed reviews that speed forced) surfaced a large number of bugs. That lines up with last cycle's goal, which called out fixing latent bugs and consolidating after the MVP as the priority. This cycle we acted on that: rather than pushing new features, the team ran a dedicated bug hunt, sorted the findings by type, and turned them into tracked issues, so we're now working off a concrete list toward fixing them before next Tuesday's peer testing.

For the assigned fixes, we set a plan of PR by Friday 7pm and merged by Saturday 3pm, so those should be done before the next cycle. Overall the process feels on track: the shift the last cycle goal described (from feature build-out to consolidation) is actually happening, and the bug-hunt-then-triage flow gave the team a shared, prioritized view of what MVP left behind instead of everyone chasing bugs individually.


### Next Cycle Goals (What are you going to accomplish during the next cycle)

Fix the bugs currently assigned to me and continue picking up newly assigned ones as they come out of team meetings, with the goal of having them resolved in time to demo a bug-free build at next week's peer testing (Tuesday). Currently assigned:

- #339 Fix: Archived data should be read-only (tracking issue, 0/4) — including its sub-issues #340 (archived courses), #341 (archived course offerings), #342 (archived question banks), #343 (archived questions)
- #337 Fix: replace dummy Upload History with real result upload data
- #336 Fix: Allow adding student to different course offerings at the same course

These follow the PR-by-Friday-7pm / merged-by-Saturday-3pm plan set this cycle, so the assigned set should be cleared before the next cycle.

---

## 6/26 - 7/6

### Timesheet
Clockify report
![alt text](kohei-9-clockify.png)
![alt text](kohei-10-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_06_26_2026-07_06_2026.pdf)
- Total hours this cycle: 23:00:30

### Current Tasks (Provide sufficient detail)

  * Feature 6: Question bank CRUD and filter (Issue#114, PR#187)
      * Completed (merged). Was in review last cycle; this cycle handled the final review round: rebased on latest `dev`, cleaned trailing whitespace, and closed the cross-course authorization gap by adding `course_id` to the WHERE clause of the update/delete SQL, with regression tests for cross-course and missing/unauthorized bank cases. Approved by junkiesy and merged into `dev`, closing #114. Endpoints: POST/GET/PATCH/DELETE under `/api/v1/banks` with Pydantic schemas and FastAPI TestClient tests. Filter split into #181. Backend, Medium priority, M1. Parent: #99.

  * Feature 6: Question bank archive (Issue#118, PR#220)
      * Completed (merged). Implemented archive/unarchive as a single `PATCH /banks/{bank_id}/status` endpoint accepting `"active"`/`"archived"` (chosen over separate `/archive` + `/unarchive` to keep the API surface minimal), gated behind `require_instructor` and `verify_course_owner`. Addressed review by adding `course_id` to the status-update WHERE clause (cross-course guard) plus a test verifying the actual query shape/args. Approved by natsofek, junkiesy, Thanmay30; merged into `dev`, closing #118. Backend, M2. Parent: #99.

  * Feature 6: Question bank stats and filter backend (Issue#120, Issue#181, PR#232)
      * Completed (merged). Added stats fields (`difficulty`, `topics`, `learning_outcomes`) to the QB schema and exposed them as filterable query params on the list endpoint (`status`, `difficulty`, `topic`, `learning_outcome`). `difficulty` = weighted average of non-archived questions (easy=1/medium=2/hard=3) bucketed; `topics`/`learning_outcomes` = deduped, lowercased, trimmed arrays. Stats auto-recalculate on question create/update/archive. Multiple review rounds: removed a duplicate `/archive` route (left to #220), added tests asserting actual filter results (not just 200), added stats-recalculation trigger tests, handled status-change-to-`archived` triggering recalculation, and excluded blank topics/outcomes. Merged into `dev`, closing #120 and #181. Backend, M2. Parent: #99.

  * Feature 6: Question bank filter and stats UI (Issue#116, PR#250)
      * Completed (merged). Frontend QB management UI: added a Courses listing page (prerequisite for course-scoped bank navigation) and full QB list CRUD (create/edit/archive/activate/delete). Fixed a SQL NULL param type issue (`::text` cast) in the list endpoint; updated routing (`/courses`, `/courses/:courseId/banks` replacing `/banks`) and sidebar nav. Addressed review: `useEffect` depends on `courseId`, buttons disabled during async, backend errors surfaced, and tests for edit/archive/delete/error paths. Approved by Thanmay30 and natsofek; merged into `dev`, closing #116. Frontend, M1. Parent: #99.

  * Feature 6: Question bank management UI (Issue#121, PR#277)
      * Completed (merged). Added filters (status/difficulty/topic/learning outcome) to the QB list page and aligned its UI with the shared styling conventions used in the Exam pages (ExamListView, ExamCreatePage) and QuestionBankDetailPage, replacing one-off class names with the shared primary/secondary/danger + eyebrow + banner-style success/error pattern. Full frontend suite passes (236/236). Approved by Thanmay30 and junkiesy; merged into `dev`, closing #121. Frontend, M2. Parent: #99.

  * Planning and modifying sub-issues (under #99)
      * Re-triaged the remaining Question-Banks-Management sub-issues against last cycle's narrowed scope. Swapped the content of #118 and #120 (#118: stats/move → archive backend; #120: archive/delete → stats backend), renamed titles accordingly, reassigned milestones across M1/M2, and split the filter work into #181.

  * Reviews (paired co-authoring): Feature 14 Similarity (PR#213)
      * Reviewed and co-authored khushikishan's exam variant similarity backend (`GET /api/v1/analysis/exams/{exam_id}/similarity`, UR2.12/FR14.1). Rebased the branch onto latest `dev` (force-push) to clear the outdated-branch/conflict blocker flagged by other reviewers, then approved. Endpoint groups by `exam_question_id` and uses correctness rates instead of answer labels so shuffled options don't affect similarity. Merged into `dev`, closing #206. (co-authored)

  * Reviews (blocking bugs caught against the real DB)
      * These reviews caught defects that passed CI because the fake/mock DB never enforced the real constraints, but would fail against real Postgres or in real navigation. Each was reproduced, reported with a concrete repro, and re-reviewed after the fix:
        - PR#246 (Feature 11 marks/reorder, junkiesy): reproduced a transient `UNIQUE (exam_id, question_number)` violation on the most common reorder case (swapping two positions) against the project's Postgres container; the single-statement CASE update checks the constraint per-row. Two review rounds: first the swap conflict (fixed via two-pass temp-negative renumber), then a follow-up that the two passes weren't wrapped in a transaction (fixed with `db.transaction()`). Approved and merged.
        - PR#248 (Feature 11 order/marks/save-draft frontend, junkiesy): caught silent data loss where attaching a question unconditionally reset `draftDirty=false`, discarding unsaved reorder/marks edits with no way to re-save. Fixed + regression test added. Approved and merged.
        - PR#254 (Feature 11 config panel frontend, junkiesy): caught the "Create New Exam" flow inferring `offering_id` from existing exams (largest ID), so instructors with zero exams couldn't create their first, and multi-offering instructors silently attached to the wrong offering. Approved after inferred-creation was removed. Merged.
        - PR#256 (Feature 11 question-bank-pool selection frontend, junkiesy): caught a broken-access-control/IDOR where `POST /exams` inserted `offering_id` from the body with no ownership check, letting any instructor create exams under another's offering. Fixed with an ownership guard + regression test. Merged.
        - PR#257 (Feature 11/12 integration, junkiesy): caught the create-exam offering dropdown deriving options from existing exams, blocking first-exam creation; fix loads owned offerings via `fetchCourses()` / `GET /courses/{id}/offerings`. Merged.
        - PR#266 (dashboard sidebar nav, PrashaantM): caught `_COURSES_QUERY` dropping `status`, so every course rendered as "active" and archived courses could crowd the LIMIT — traced to a stale-DB workaround rather than a real schema gap. Fix restored the `status` select + `active` filter. Merged.
        - PR#270 (Feature 4 courses list frontend, khushikishan): caught an incomplete merge that wholesale-took `dev`'s Layout/App files and dropped this branch's sidebar nav, leaving Question Banks unreachable except by URL. Fixed with an accessible QB workspace entry point. Merged.
        - PR#273 (Feature 4 offering workspace nav, khushikishan): caught "Analytics"/"Results" cards pointing at unregistered routes, which under the catch-all silently redirected to `/login` (looked like a forced logout). Approved after the dead links were removed. Merged.

  * Reviews (approve / merge, lighter)
      * Approved and, where I was the merger, merged the following after local verification: PR#218 (Feature 13 variant-api-scaffold, Thanmay — merged), PR#229 (Feature 11 available-questions, junkiesy — merged), PR#230 (Feature 13 variant shuffle/persistence, Thanmay — merged; non-blocking notes on a duplicate-check race and unguarded worker exceptions), PR#235 (test fix for admin/instructor UI rename, PrashaantM), PR#247/#251/#252/#253/#255 (Feature 11 builder + construction-config/mandatory/pool backend+frontend, junkiesy — merged), PR#261/#262/#279/#281 (Feature 13 variant detail / Feature 5 roster nav / student variant assignment / Feature 15 export tests — merged), PR#265/#268 (Feature 2 dashboard summary + upcoming exams, PrashaantM), PR#275 (Feature 14 analysis tools base, khushikishan), PR#294–#299 (analysis summary, upcoming-exam date boundary, AIKEN import, frontend variant assignment, answer-key validation, UR2.7 scope doc — the pre-MVP cleanup batch). On several of these I flagged non-blocking follow-ups (e.g. #294 audit-log-before-delete ordering, #298 missing transactions on multi-query reads).
  * Team meeting: Catch up
        * Rejoined the team meeting after being unable to attend for roughly two weeks. Caught up on current status and confirmed where things stand on the ground, re-audited the remaining unimplemented features against the MVP scope, and set up the next meeting accordingly.

### Progress Update (since 6/25)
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
        <td>Feature 6: Question bank CRUD and filter (Issue #114, PR #187)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Feature 6: Question bank archive (Issue #118, PR #220)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Feature 6: Question bank stats and filter backend (Issue #120, #181, PR #232)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feature 6: Question bank filter and stats UI (Issue #116, PR #250)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feature 6: Question bank management UI (Issue #121, PR #277)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Planning and modifying sub-issues (under #99)
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Feature 14 Similarity (PR #213, co-authored)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review PRs (blocking-bug rounds: #246, #248, #254, #256, #257, #266, #270, #273)
        </td>
        <td>Completed (Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review PRs (approve/merge: #218, #229, #230, #235, #247–#299 batch)
        </td>
        <td>Completed (Merged)
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Team meeting: Catch up
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle I completed the entire Question-Banks-Management feature area (#99). I finished the CRUD PR left in review last cycle (#114/#187), then implemented the archive endpoint (#118/#220), the stats and filter backend (#120/#181/#232), the QB management UI (#116/#250), and the filter/stats UI with styling alignment (#121/#277), all merged into `dev`. Ahead of that I re-triaged the sub-issues under #99 against the narrowed scope, which reduced the originally listed tasks to the ones that were actually necessary. Alongside my own work I did a large amount of review this cycle, including catching several blocking bugs that passed CI but would have failed against the real database (transient UNIQUE-constraint violations on reorder, offering-ownership IDOR on exam creation, a dropped `status` column mislabeling courses, and dead routes that silently logged users out).

What went well was that the re-triage from last cycle paid off: narrowing the scope first meant the implementation work was focused rather than spread across tasks that turned out to be unnecessary. What didn't go well was scheduling. Because I had other commitments in the first half of the cycle, I couldn't keep pace with the milestones I'd set for that half, so the work compressed into the second half and I ended up PR-ing and merging right up against the deadline, which made the back half's workload intense (both my own PRs and the volume of review). Retrospectively, the process would be healthier with more frequent, smaller milestones rather than a few large ones spread across the cycle: finer checkpoints would surface slippage earlier and keep the load from piling up at the end when a scheduling conflict eats into the first half.


### Next Cycle Goals (What are you going to accomplish during the next cycle)

With the Question-Banks-Management feature area (#99) now complete, next cycle shifts from feature build-out to consolidation after the July 7 MVP:

- Refactor. The rapid pace toward the MVP deadline left parts of the codebase (my own and shared areas touched during review) in need of cleanup. Go back over the merged work and refactor for consistency and maintainability rather than leaving it as-is.
- Fix bugs. The volume and speed of merges this cycle means there are almost certainly a significant number of latent bugs, including the class of real-database issues that passed CI on mock/fake DBs. Surface and fix these, prioritizing anything that affects core instructor workflows.
- Implement the remaining features. Continue building out the features still unimplemented after the MVP, picking these up against the re-audited feature list from this cycle's catch-up.

---


## 6/18 - 6/25

### Timesheet
Clockify report
![alt text](kohei-8-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_06_18_2026-06_25_2026.pdf)
- Total hours this cycle: 03:32:09
- I noticed the clocify report and image has 4 hours difference. But I will not change it since it cannot be report if I change now(2026/07/23 9:33pm). 

### Current Tasks (Provide sufficient detail)
  * Feature 6: Question bank crud and filter (Issue#114)
      * In review (PR#187). Implemented the question bank CRUD endpoints (POST/GET/PATCH/DELETE under `/api/v1/banks`) with Pydantic schemas and FastAPI TestClient tests. Addressing reviewer-requested fixes (raw SQL table-name casing, course ownership checks, 404 handling on update/delete) and resolving merge conflicts before merge. Filter split into a separate issue (#181). Backend, Medium priority, M1 milestone. Parent: #99.
  * Review: Feature 5 Roster schema (PR#179, Issue#158)
    * Reviewed and approved Thanmay's `offering_roster` junction table PR (Feature 5: Student Roster Management, parent #155). Confirmed the integration tests were well implemented using `db_cursor` for CI and that the schema init order was correct. Approved and merged into `dev`. Closes #158.
  * Review: Feature 8 Backend create question endpoint (PR#182, Issue#174)
    * Reviewed Ishaan's backend create-question endpoint (`POST /api/v1/banks/{bank_id}/questions`), which builds on the Feature 6 question bank schema and route contract. Requested two changes: missing validator tests for `schemas/questions.py`, and restricting `difficulty` to a fixed set of values. Re-reviewed after the feedback was addressed, then approved and merged into `dev`. Closes #174.
  * Team log creation
    * Compiled previous cycle's team log by aggregating all six members' individual logs and the project board into the required sections (feature ownership, associated tasks, next-cycle tasks, team/individual times, completed and in-progress tasks, test report, and overview). Updated the dashboard presentation to reflect the current cycle status for the instructor meeting.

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
        <td>Feature 6: Question bank crud and filter (Issue #114)
        </td>
        <td>In Review
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Feature 5 Roster schema (PR #179)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review: Feature 8 Backend create question endpoint (PR #182)
        </td>
        <td>Completed (Merged)
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Team log creation
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle I implemented the question bank CRUD endpoints (#114, PR#187), which is currently in review, and reviewed two teammate PRs: the Feature 5 roster schema (#179) and the Feature 8 backend create-question endpoint (#182), both of which I approved and merged into `dev`. I also compiled this cycle's team log. The PRs I reviewed broadly followed the team's per-PR size rule, which kept them focused and easy to read and review.

Compiling the team log took considerably longer than expected and was the largest single item this cycle. I also did not complete most of the sub-issues I had listed as next-cycle goals last time. Looking more closely at my own feature area, the scope has narrowed, so only a few of those originally listed tasks now appear to be necessary. The immediate next step is therefore to re-triage that task list before continuing implementation.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Finish addressing the review feedback on the question bank CRUD PR (#187), resolve the merge conflicts, and merge it into `dev`, closing #114.
- Re-triage the remaining Question-Banks-Management sub-issues (under #99) against the narrowed scope to confirm which are still required.

Remaining sub-issues to be re-evaluated (under #99 Question-Banks-Management):
- Question bank list, details and filters UI (Issue#116)
- Question bank stats, move (Issue#118)
- Question bank archive, delete (Issue#120)
- Question bank controls UI (Issue#121)
- Question coverage stats (Issue#123)
- Question Bank Filter (Issue#181)

---

## 6/16 - 6/18

### Timesheet
Clockify report
![alt text](kohei-7-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_06_16_2026-06_18_2026.pdf)
- Total hours this cycle: 09:12:02

### Current Tasks (Provide sufficient detail)
  * Feature 6: Question bank schema (PR#139, Issue#113)
    * Addressed review feedback by adding a `UNIQUE (bank_id, question_id)` constraint on `question_bank_question` (prevents the same question being added to a bank twice). PR approved and merged into `dev`. Closes Issue#113. Linked to FR6.1, UR6.1. M1 milestone.
  * Feature 6: Question bank crud and filter (Issue#114)
    * In progress. Began the CRUD work for question banks (create, read, update, delete). The filter portion was split into a separate issue (#181). Backend, Medium priority, M1 milestone. Parent: #99.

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
        <td>Feature 6: Question bank schema (PR #139)
        </td>
        <td>Completed (Merged)
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Feature 6: Question bank crud and filter (Issue #114)
        </td>
        <td>In Progress
        </td>
        <td>XL
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

This cycle the question bank schema PR (#139) was reviewed and merged. I addressed the reviewer's question about duplicate membership by adding a `UNIQUE (bank_id, question_id)` constraint, after which the PR was approved and merged into `dev`, closing #113. I then moved on to the CRUD work for the question bank (#114).

Both #113 and #114 were assigned based on the original feature distribution in FeatureSet#1. Once I looked more closely at my own area, however, I found that parts of it could not be implemented as-is against the original ERD. Identifying those gaps and re-aligning on the direction took time. On top of that, the combination of the TDD workflow and FastAPI (both adding overhead) made the work take considerably longer than I expected, which is starting to affect the other issues within my own feature set.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Complete the question bank CRUD work (Issue#114).

Remaining sub-issues not yet started (under #99 Question-Banks-Management):
- Question bank list, details and filters UI (Issue#116)
- Question bank stats, move (Issue#118)
- Question bank archive, delete (Issue#120)
- Question bank controls UI (Issue#121)
- Question coverage stats (Issue#123)
- Question Bank Filter (Issue#181)

---


## 6/12 - 6/15

### Timesheet
Clockify report
![alt text](kohei-6-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_06_12_2026-06_15_2026.pdf)
- Total hours this cycle: 07:40:24

### Current Tasks (Provide sufficient detail)
  * Feature 6: Question bank schema (PR#139, Issue#113)
    * Added the question bank schema with two new tables: `question_bank` and `question_bank_question`. Updated `conftest.py` to apply `04_question_bank.sql`, and added SQL text and integration tests. Linked to FR6.1, UR6.1. M1 milestone. Open, awaiting review. Closes #113.
  * Review PR #91 (Feature: Admin instructor accounts)
    * Reviewed the admin instructor account management feature: schema changes, backend endpoints, and admin dashboard UI. Approved; merged into `dev`.
  * Team meeting: DB Design & Feature Distribution
    * Meeting 1, June 12. Decided on the database stack and how features would be distributed across the team.
  * Team meeting: Issue Tracking, PR Rules & Milestones
    * Meeting 2, June 13. Decided on issue breakdown, PR rules, and milestone deadlines.
  * Team meeting: Preparation for quiz
    * Meeting 3, June 15. Discussed quiz preparation and individual log submission.

### Progress Update (since 6/12/2026)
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
        <td>Feature 6: Question bank schema (PR #139)
        </td>
        <td>In Review
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review PR #91
        </td>
        <td>Completed
        </td>
        <td>L
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

After Saturday's meeting settled how features would be distributed across the team, I went through the URs, FRs, and design document to work out which technical features needed to be implemented and the dependencies between tasks.

I prioritized accordingly and worked on the question bank schema first, since other tasks depend on it, and opened a PR for that work.

We also prepared for the quiz and got on the same page in our understanding of the project.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Get the question bank schema PR reviewed and merged (PR#139, Issue#113).
- Finish the remaining question bank sub-issues for Feature 6 and Feature 7:
  - Question bank crud and filter (Issue#114)
  - Question bank list, details and filters UI (Issue#116)
  - Question bank stats and move (Issue#118)
  - Question bank archive and delete (Issue#120)
  - Question bank controls UI (Issue#121)
  - Question coverage stats (Issue#123)

---



## 6/9 - 6/11

### Timesheet
Clockify report
![alt text](kohei-5-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_06_09_2026-06_11_2026.pdf)
- Total hours this cycle: 09:19:54

### Current Tasks (Provide sufficient detail)
  * jwt utils (PR #86, Issue #80)
    * Implemented JWT utility functions `create_token(user_id, role)` and `decode_token(token)` in `jwt_utils.py` using HS256. Raises `JWTError` on invalid/empty input and propagates `ExpiredSignatureError` for expired tokens. Added `test_jwt_utils.py` covering valid / invalid / expired cases for both functions. No new dependencies (`python-jose`, `python-dotenv`). Merged into `dev` from `feature/jwt_utils`. Closes #80.
  * Review PR #68 (Feature 1: Admin/frontend auth)
    * Reviewing the frontend auth PR (AuthContext, API client, LoginPage). Still open; review required.
  * Review PR #69 (Feature 1: Admin/routing layout)
    * Reviewed routing + route protection (`ProtectedRoute`, `AdminRoute`) and the app `Layout`. Approved; merged into `dev`. Closes #61.
  * Review PR #88 (Feature 1: User/auth DB schema and seed users)
    * Reviewed the user table schema, seed users, and tests. Requested changes (out-of-scope tables, Docker-based test run); approved after fixes and merged into `dev`. Closes #87.
  * Team meeting: Finalize Login feature and presentation preparation
    * Meeting 5, June 11. Finalized the Proof-of-Life workflow. Demo gaps: admin creating instructor accounts, forgot password. Bug fixes: role selector, exams endpoint auth.
  * Team meeting
    * Meeting 3, June 9. Progress review and planning; assigned feature ownership and set Feature Set #1 for July 7.

### Progress Update (since 6/9/2026)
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
        <td>jwt utils (PR #86)
        </td>
        <td>Completed
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review PR #68
        </td>
        <td>In Review
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review PR #69
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review PR #88
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

For Friday's Proof-of-Life demo, I focused on implementing Login end-to-end, and most of the Login feature is now done.

`jwt_utils` (PR #86) went quickly: the code was close to what I wrote last cycle, so my understanding had already carried over and the edge cases and error handling were familiar.

The reviews were where the time went. Review PR #88 took longer than expected: most of it was the judgment call of whether to let the out-of-scope SQL (the placeholder FK tables) into the PR, rather than the review itself. Review PR #68 was slow because of the sheer number of files to go through, and it's still open because final adjustments are continuing on that branch; even so, I think I flagged the points that needed flagging.

### Next Cycle Goals (What are you going to accomplish during the next cycle)

- Complete the two features I'll own through to MVP. The plan is to split the work into roughly 12 features with each member taking two, though the assignments aren't finalized yet.
- Update the design document to match the functional requirements provided by the professor by reviewing the diff against them.

---


## 6/5 - 6/8

### Timesheet
Clockify report
![alt text](kohei-4-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_06_05_2026-06_08_2026.pdf)
- Total hours this cycle: 09:18:14

### Current Tasks (Provide sufficient detail)
  * Implement auth_utils (PR #57)
    * Added JWT authentication utility functions in `app/auth_utils.py` to protect API routes: `decode_token` (decodes/verifies a HS256 JWT), `get_current_user` (FastAPI dependency extracting the current user from a Bearer token, returns 401 on invalid/expired tokens), and `require_admin` (additionally enforces `role == "admin"`, returns 403 on insufficient role). No new external dependencies (uses existing `python-jose`, `fastapi`, `python-dotenv`). Added 12 pytest/TestClient tests against minimal `/protected` and `/admin` routes, covering valid/invalid/expired tokens and missing auth headers. Closes #51, #52.
  * Review #53 Phase 1: Add exams backend schema and endpoints
    * Reviewed the Phase 1 exams/results schema and the `GET`/`POST /api/v1/exams` endpoints. Flagged that the test cases should run inside Docker (author then added pytest to requirements and made them Docker-runnable). After auth (PR #57) merged, requested a rebase onto `dev` and replacing the temporary `get_temporary_user_id()` helper with `get_current_user` from `app.auth_utils`. PR still open.
  * Review PR #37: Docker / compose setup (+ individual log, team log)
    * Reviewed the Docker infrastructure PR (Dockerfiles for all three services, `docker-compose.yml` with healthcheck-gated dependencies, `.env.example`, `.gitignore` updates). Requested changes: the worker must `raise` on DB connection failure instead of silently continuing; flagged `passlib[bcrypt]` as unmaintained (last release Oct 2020) and worth replacing eventually (non-blocker). Conversations resolved. Also wrote the individual log and team log.
  * Review PR #45: Docker followup / backend API
    * Reviewed the FastAPI router scaffolding across the auth, exams, questions, and results domains (routers registered under `/api/v1`, route plans documented in module docstrings, missing prefixes added). Requested changes: `python-jose` is outdated, recommended PyJWT as the alternative; reiterated the passlib concern. Approved after the fixes (merged, +2,972 lines across 28 files).
  * Team meeting: Deciding which features should be developed (June 5)
    * Finalized the Design video submission. Decided to keep individual/team logs on a separate `logs` branch instead of `dev`. Kohei and Gabi were assigned to review the Docker setup PR.
  * Team meeting (June 7)
    * Proof-of-Life planning and work division. Discussed iterative vs. incremental development and split the team into three pairs (Pair 1: Prashaant + Kohei — Auth & App Shell). Planned the Phase 1 deliverables to reach an end-to-end "proof of life" running in Docker (login works, Question Banks and Exams pages load) before the meeting with Scott.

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
        <td>Implement auth_utils (PR #57)
        </td>
        <td>Completed
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>Review #53 (exams backend schema & endpoints)
        </td>
        <td>In Review
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review PR #37 (Docker / compose setup)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review PR #45 (Docker followup / backend API)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

The auth_utils work (PR #57) took more time than I expected. This was my first time doing TDD, so thinking through the edge cases and the matching error handling was hard, and I used AI to help facilitate that process. Reviewing the Docker PRs (#37, #45) also took time, but it was manageable: starting the review from `docker-compose.yml` led me to every file that needed to be checked. 


### Next Cycle Goals (What are you going to accomplish during the next cycle)
Deliver Pair 1 (Prashaant + Kohei) tasks of Phase 1

- **Database** (`01_auth_courses.sql`): User (id, email, password_hash, role, is_active, created_at), Course (id, code, name, description, created_by), and CourseOffering (id, course_id, term, year, section, instructor_id) tables
- **Backend**
  - `app/main.py`: add the asyncpg pool to `app.state.pool` in the lifespan; include all pair routers
  - `app/routers/auth.py`: `POST /api/v1/auth/register` (hashed password, role assignment) and `POST /api/v1/auth/login` (returns a JWT with a role claim)
- Get the end-to-end "proof of life" working in Docker (login works, Question Banks and Exams pages load) before Friday
- Update and merge the individual log before Friday meeting

---

## 6/2 - 6/4

### Timesheet
Clockify report
![alt text](kohei-3-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_06_02_2026-06_04_2026.pdf)
- Total hours this cycle: 06:34:29

### Current Tasks (Provide sufficient detail)
  * Review PR #34: Docker Infrastructure Setup
    * Reviewed the SQL schema and confirmed Docker runs correctly; requested changes so the tables follow the ERD and noted the PR scope was too large to review effectively
  * Team meeting
    * Matching the DFDs to the ER diagram
  * Video of design document
    * Created the slides and recording for the Data Flow Diagram Level 1

### Progress Update (since 6/1/2026)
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
        <td>Match DFDs to ER Diagram
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Video of Design Document (DFD Level 1)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review PR #34 (Docker setup)
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)

Both the Design Documentation and the Design Video went well and are finished. Finalizing the documentation, which included aligning the DFDs with the ER diagram, took more time than expected. Reviewing the Docker setup PR has been the main difficulty because its scope is too large to review effectively.

### Next Cycle Goals (What are you going to accomplish during the next cycle)
- Finish the Docker setup
- complete the environment setup
- start feature development.

---

## 5/29 - 6/1

### Timesheet
Clockify report
![alt text](kohei-2-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_05_29_2026-06_01_2026.pdf)
- Total hours this cycle: 12:14:51

### Current Tasks (Provide sufficient detail)
  * #7: Create Data Flow Diagram Level 0
    * Incorporating feedback on the Data Flow Diagram Level 0
  * #8: Create Data Flow Diagram Level 1
    * Incorporating feedback on the Data Flow Diagram Level 1
  * Create Data Flow Diagram Documentation
    * Documentation explaining the Data Flow Diagram design decisions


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
        <td>Review PR</td>
        <td>Completed</td>
        <td>S</td>
    </tr>
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)
I reviewed all design documents and provided feedback on each. I also made iterative updates to DFD Level 0, Level 1, and the documentation based on the project proposal and team review. The team is close to finalizing the design documents and on track to submit today.

### Next Cycle Goals (What are you going to accomplish during the next cycle)
  * Submit the finalized DFD Level 0, Level 1, and documentation.
  * Record a video explaining the design documents and submit by Friday.

---

## Friday (5/27- 5/29)

### Timesheet
Clockify report
![alt text](kohei-1-clockify.png)
[Clockify report from here PDF](Clockify_Time_Report_Summary_05_27_2026-05_29_2026.pdf)

### Current Tasks (Provide sufficient detail)
  * #7: Create Data Flow Diagram Level 0
    * Dataflow diagram for the Exam Generation and Analysis System showing 4 external entities (Instructor, Administrator, External Auth System, Institutional Records) and system-level data flows.
  * #8: Create Data Flow Diagram Level 1 
    * System decomposition into 7 subprocesses with 5 internal data stores, ensuring balance with Level 0.
  * Review PR: dev branch setup and PR template.
  * Set up Kanban project board and created GitHub Issues for all design deliverables.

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
        <td>Set up Kanban project board
        </td>
        <td>Complete
        </td>
        <td>XS
        </td>
    </tr>
    <tr>
        <td>Create GitHub Issues for all design deliverables
        </td>
        <td>Complete
        </td>
        <td>S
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
</table>

### Cycle Goal Review (Reflection: what went well, what was done, what didn't; Retrospective: how is the process going and why?)
Set up project management infrastructure successfully: Kanban board, GitHub Issues for all design deliverables, and reviewed and approved the PR for dev branch and PR template. DFD work is ongoing and it went as I expected. DFD level 0 & 1 should be reviewed by team members before completing. 

### Next Cycle Goals (What are you going to accomplish during the next cycle)
  * Complete and finalize DFD Level 0 and Level 1
  * Review and help finalize the other design documents



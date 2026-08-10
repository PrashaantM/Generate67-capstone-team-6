# Individual Project Log
#

# Cycle Date Range: July 31, 2026 - August 9, 2026

![July 31-August 9 Clockify cycle summary](gabriel_clockify_july31_aug9.png)
![July 31-August 9 daily hours bar chart](gabriel_cycle_july31_aug9_bar.png)

### Cycle Time Reporting (through August 9)

* **Total Hours Recorded:** 46:15:00

## Cycle Summary

This cycle combined application-wide workflow refinement with security, privacy, authorization, and usability review. The work progressed from concurrent-user and end-to-end workflow planning into implementation of the simplified exam flow, granular TA permissions, export and question-bank corrections, collaborator management, and repeated manual and automated verification of teammate pull requests. The cycle closed with detailed legal-notice and student-retention reviews and an ongoing hands-on review of the course-offering rules in PR #698.

### Cycle Goal Review

* **What went well:** Review work consistently combined diff inspection, focused automated suites, and manual browser/API verification. This exposed high-impact issues before merge, including legal-notice API bypass and persistence risks, post-scrub roster re-enrollment, cross-course exam duplication, archived-offering duplication failure, and offering auto-selection that contradicted the required workflow.
* **What was completed:** Load-test comparison and workflow planning; final-presentation drafting; workflow-result fixture hardening; the simplified exam workflow; granular TA offering permissions; Respondus feedback/points verification; exam export and multi-question-bank workflow fixes; collaborator invitation and read-only TA UI improvements; and completed reviews for PRs #625, #655, #662, #664, #666, #673, #691, and #695.
* **What remains in progress:** [PR #698](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/698) still requires final manual verification after its requested changes. The review identified archived-source duplication, same-course target enforcement, manual offering selection, stale offering context, and local Mailpit configuration as areas requiring correction or confirmation.
* **What did not go well:** Several branches required repeated review because product requirements, authorization rules, migration ordering, and frontend behavior were not aligned in the initial implementation. Local frontend verification was also occasionally interrupted by stale or missing dependencies, so focused suites and Docker/manual checks had to be used selectively.
* **Process retrospective:** Verifying the exact branch head against current `dev`, recording the PR number with each review, and separating automated, API, and browser checks made follow-up reviews faster and more defensible. Manual testing was especially valuable for offering selection, permissions, and cross-course behavior that unit tests initially missed.

### Next Cycle Goals

* Complete the manual verification and re-review of [PR #698](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/698).
* Continue end-to-end regression testing across course offerings, exams, question banks, variants, results, reports, and retention workflows.
* Finish final project video, repository documentation, diagrams, and presentation material.

---

## August 9, 2026 daily log

### Time Reporting

* **Total Hours:** 09:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Collaborator workflow, TA read-only access, legal/privacy review, student-retention review, and course-offering manual testing.
* **Associated Pull Requests:** [PR #673](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/673), [PR #691](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/691), [PR #695](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/695), [PR #696](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/696), [PR #697](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/697), and [PR #698](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/698).

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Complete collaborator invitation and activation workflow | [PR #696](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/696) | 02:00:00 | Completed | L | Added owner-managed collaborator add/remove behavior, extended invitation and activation feedback to instructors and TAs, hardened authorization, and aligned account-creation tests with case-insensitive email lookup. |
| Enforce TA read-only behavior in course and exam UI | [PR #697](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/697) | 01:30:00 | Completed | L | Removed instructor-only actions from TA views, added a dismissible resource-access popover, and kept collaborator search behavior separate from permission management. |
| Review and re-review one-time legal-notice acceptance | [PR #673](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/673) | 01:30:00 | Completed | L | Reviewed server-side enforcement, current-version re-acceptance, middleware/CORS behavior, activation persistence, storage synchronization, API token precedence, migrations, routing, and frontend recovery handling; requested and verified security and correctness fixes. |
| Review canonical student privacy and retention controls | [PR #695](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/695) | 01:30:00 | Completed | L | Reviewed retention locking, fail-closed eligibility, anonymized roster/report/export paths, null-safe scrubbed-row editing, and post-scrub CSV re-enrollment; requested follow-up fixes for duplicate identity and concurrency risks. |
| Review logo home navigation | [PR #691](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/691) | 00:30:00 | Completed | S | Verified role-aware home navigation and confirmed the Generate67 brand returns admins, instructors, and TAs to the correct destination. |
| Manually test and review course-offering rules | [PR #698](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/698) | 02:00:00 | In Progress | L | Tested offering selection, Other Offerings grouping, archived and sibling-section exam access, duplicate disabled states, same-course and cross-course targets, unarchive rules, and TA visibility. Requested fixes for archived-source duplication, cross-course duplication, and automatic offering selection; final verification remains ongoing. |
| Integrate and verify merged changes | [PR #696](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/696), [PR #697](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/697) | 00:30:00 | Completed | M | Resolved final test issues, confirmed CI and merge readiness, and integrated the collaborator and TA-access branches into `dev`. |

---

## August 8, 2026 daily log

### Time Reporting

* **Total Hours:** 07:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Exam export and question-bank workflow, application footer/legal links, automatic course sections, and full exam workflow integration.
* **Associated Pull Requests:** [PR #655](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/655), [PR #660](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/660), [PR #662](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/662), [PR #664](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/664), [PR #666](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/666), and [PR #671](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/671).

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Complete exam export and multi-question-bank workflow fixes | [PR #660](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/660), [PR #671](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/671) | 03:15:00 | Completed | L | Improved exam export and question-bank interactions, allowed multiple bank links, refined exam selection behavior, and polished the related frontend workflow before merge. |
| Manually verify export and parameter-history corrections | [PR #655](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/655) | 00:45:00 | Completed | M | Checked the frontend during demonstration, confirmed blank-page and parameter-history behavior matched the intended workflow, and verified no visible regression before approval. |
| Review footer licence and author links | [PR #662](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/662) | 00:30:00 | Completed | S | Confirmed author names and licence links were added to the application footer without affecting core functionality. |
| Manually test automatic course-offering sections | [PR #664](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/664) | 01:15:00 | Completed | M | Tested generated section numbering, requested that generated values be read-only, and re-reviewed and approved after the correction preserved automatic numbering without allowing edits. |
| Review the consolidated exam workflow | [PR #666](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/666) | 00:45:00 | Completed | M | Manually tested the shortened exam lifecycle, removal of dead UI text, and the resulting end-to-end exam flow; confirmed automated tests and approved the integration. |
| Merge and regression verification | [PR #660](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/660), [PR #664](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/664), [PR #666](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/666) | 00:30:00 | Completed | M | Confirmed branch updates, resolved final integration concerns, and verified merged behavior against the current application. |

---

## August 7, 2026 daily log

### Time Reporting

* **Total Hours:** 06:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Exam export reliability, question-bank workflow, parameter-history review, and integration testing.
* **Associated Pull Requests:** [PR #655](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/655) and [PR #660](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/660).

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Improve exam export and question-bank workflow | [PR #660](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/660) | 04:30:00 | Completed | L | Corrected export and answer-key behavior, improved question-bank selection and linking, refined exam creation interactions, and prepared the branch for review and merge. |
| Review export blank-page and parameter-history fixes | [PR #655](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/655) | 01:00:00 | Changes requested | M | Reviewed PDF blank-page handling, migration numbering, timezone-aware parameter-history storage, randomization-seed audit noise, and regression coverage; requested migration and test corrections before final approval. |
| Run focused integration and regression checks | [PR #660](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/660) | 00:30:00 | Completed | S | Compared the branch against current `dev`, checked affected export and question-bank paths, and prepared the implementation for follow-up verification. |

---

## August 5, 2026 daily log

### Time Reporting

* **Total Hours:** 07:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Simplified exam workflow, granular TA access, branch integration, and Respondus feedback/points review.
* **Associated Pull Requests:** [PR #613](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/613), [PR #625](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/625), and `fix/simplified-exam-page`.

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Complete TA read-access workflows | [PR #613](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/613) | 02:00:00 | Completed | L | Fixed TA access to exam variants and student reports, retained instructor-only answer keys and write operations, and verified granular offering permissions across exams, rosters, results, and analytics. |
| Expand TA permission regression coverage | [PR #613](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/613) | 01:00:00 | Completed | M | Added allow-and-deny coverage for report endpoints, corrected migration numbering, rebased on current dev, resolved CI failures, and prepared the branch for merge. |
| Refine the simplified exam workflow and layout | `fix/simplified-exam-page` | 02:30:00 | Completed | L | Simplified draft metadata and exam-parameter interactions, required preview before auto-generation, aligned manual and generated question rendering, restored instructions, improved title uniqueness handling, and kept Save Draft and Finalize Exam actions stable. |
| Rebase, resolve conflicts, and verify exam changes | `fix/simplified-exam-page` | 01:00:00 | Completed | M | Rebased repeatedly on current dev, resolved frontend test and migration-number conflicts, ran focused backend/frontend suites, and pushed verified updates. |
| Review Respondus feedback/points implementation | [PR #625](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/625) | 00:30:00 | Completed | M | Reviewed parser behavior, feedback markers, point persistence, exports, reports, migrations, and related test coverage against current dev. |

---

## August 4, 2026 daily log

### Time Reporting

* **Total Hours:** 02:45:00

### Tasks & Features Overview

* **Features Currently Working On:** Workflow-test data, granular TA access, and simplified exam creation and auto-generation.
* **Associated Pull Requests:** [PR #602](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/602), [PR #613](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/613), and `fix/simplified-exam-page`.

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Harden generated workflow result fixtures | [PR #602](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/602) | 00:30:00 | Completed | M | Corrected generated-result filename collisions and score bounds so completed exams produce reliable, distinguishable workflow samples. |
| Implement granular TA offering access | [PR #613](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/613) | 00:45:00 | In Progress | L | Added offering-level permissions for exams, rosters, results, and analytics while preserving instructor access paths and backend authorization. |
| Simplify the exam draft workflow | `fix/simplified-exam-page` | 01:30:00 | In Progress | L | Reworked exam metadata, generation configuration, preview and finalization flow, title validation, parameter presentation, question selection layout, and auto-generation feedback. |

---

## August 3, 2026 daily log

### Time Reporting

* **Total Hours:** 07:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Teammate PR review, concurrent-user validation, TA/scoped access, and simplified exam workflow planning.
* **Associated Pull Requests:** [Current teammate PR reviews and testing work]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Reviewed teammates’ pull requests and current integration work | [Current teammate PR reviews and testing work] | 03:00:00 | Completed | M | Reviewed implementation changes and identified integration concerns for follow-up. |
| Reviewed TA/scoped-access requirements | [TA/scoped-access WIP] | 02:00:00 | In Progress | M | Reviewed the requirement that TAs see only exams and rosters shared with them. |
| Planned the simplified exam workflow | [Simplified exam workflow WIP] | 02:00:00 | In Progress | M | Outlined the course/offering → roster → question bank → exam → variants → results → analytics flow. |

---

## August 2, 2026 daily log

### Time Reporting

* **Total Hours:** 04:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Final group presentation, peer-testing analysis, and end-to-end workflow testing.
* **Associated Pull Requests:** [Presentation and workflow-testing work]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Met with Khushi and Kohei to create the first final-presentation draft | [Presentation work] | 04:00:00 | Completed | L | Decided which screenshots, styles, and project items to include; manually used Canva to create the draft and analyzed peer-testing results. |

---

## August 1, 2026 daily log

### Time Reporting

* **Total Hours:** 01:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Grafana k6 load testing and concurrent-user validation.
* **Associated Pull Requests:** [Load-testing and capacity-validation work]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Compared authenticated-user tests at 2, 10, and 50 virtual users | [Load-testing and capacity-validation work] | 01:30:00 | Completed | M | Reviewed login p95, authenticated-read p95, checks, HTTP failures, request volume, and shared versus distinct instructor accounts. |

---

## July 31, 2026 daily log

### Time Reporting

* **Total Hours:** 01:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Concurrent-user validation planning and load-test coverage.
* **Associated Pull Requests:** [Load-testing and capacity-validation work]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Planned concurrent-user validation and reviewed load-test coverage | [Load-testing and capacity-validation work] | 01:30:00 | In Progress | M | Identified mixed interactive and heavy-workflow load as the next performance test and reviewed the metrics needed for comparison. |

---



<br><br>
# Cycle Date Range: July 24, 2026 - July 30, 2026

![July 24-30 daily cycle pie chart](gabriel_cycle_july24_30_pie.jpg)
![July 24-30 cycle summary](gabriel_cycle_july24_30.jpg)

* **Total Hours this Cycle:** 25:00:00

## Cycle Summary

This cycle covered label-scope and answer-schema reviews, OMR and result-import validation, teammate branch re-reviews, short-answer/cloze checks, frontend polish, and hands-on group-station testing.

### Cycle Goal Review

* **What went well:** The teammate meeting provided a focused window to resolve merge conflicts, review PRs multiple times, and create the final `TestingBranch2` branch in preparation for the July 28 testing event, keeping the integration work organized.
* **What was completed:** Label-scope review, OMR validation and review corrections through branch completion, teammate branch reviews, multiple-answer pipeline verification, export icon correction, 100-character name validation, PR publication, and feedback from group-station testing.
* **What did not go well:** The full frontend build remains blocked locally because the checkout's installed dependencies are missing the already-declared `mammoth` package.
* **Process retrospective:** Keeping environment failures separate from code changes made the feature branch easier to verify and publish.

---


## July 30, 2026 daily log

### Time Reporting

* **Total Hours:** 02:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Application gap analysis, regression testing, and next-step planning.
* **Associated Pull Requests:** [Current application testing and team review]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Team meeting to test the current application state and plan next moves | [Current application testing and team review] | 02:00:00 | Completed | M | Met from **1:00 PM to 3:00 PM** to discuss implementation gaps, run tests against the current application state, review the results, and agree on the next development and testing steps. |

---

## July 28, 2026 daily log

### Time Reporting

* **Total Hours:** 01:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Integrated-system testing, user-observation feedback, OMR results import, and AI-Canvas review.
* **Associated Pull Requests:** [feature/omr_results_imports, AI-Canvas team work]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Manned the group station and tested teammates’ work | [feature/omr_results_imports, AI-Canvas team work] | 01:30:00 | Completed | M | Observed teammates using the system, recorded usability and workflow feedback, and shared findings with the teams working on OMR results import and the AI-Canvas system. |

---

## July 27, 2026 daily log

### Time Reporting

* **Total Hours:** 10:45:00

### Tasks & Features Overview

* **Features Currently Working On:** Frontend export affordances, shared name validation, backend schema alignment, dependency troubleshooting, and PR publication.
* **Associated Pull Requests:** [Frontend export/icon and text-box validation PR, teammate PR reviews, TestingBranch2]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented export icon and naming validation changes | [Frontend export/icon and text-box validation PR] | 03:15:00 | Completed | L | Changed export controls to use an upward/outgoing arrow, added shared 24-character validation for course, exam, and question-bank names, and added inline text-box guidance. |
| Added backend validation and regression tests | [Frontend export/icon and text-box validation PR] | 01:45:00 | Completed | M | Mirrored the allowed-character and length rules in Pydantic schemas and added backend/frontend tests for valid, blank, unsupported, and over-length values. |
| Verified, committed, and pushed the branch | [Frontend export/icon and text-box validation PR] | 00:45:00 | Completed | S | Fixed accessible label regressions and a duplicate import, corrected the remaining Exports navigation arrow, diagnosed stale frontend dependency volumes, documented the PR locally, committed, and pushed `fix/frontend-export-icon-textbox-validation-hint`. |
| Met with teammates to resolve merge conflicts and prepare the testing branch | [Teammate PR reviews, TestingBranch2] | 05:00:00 | Completed | L | Worked from 9:00 PM to 2:00 AM resolving conflicts while merging PRs, reviewing teammate PRs multiple times, and creating the final `TestingBranch2` branch for the July 28 testing event. |

---

## July 26, 2026 daily log

### Time Reporting

* **Total Hours:** 03:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Short-answer/cloze review, multiple-answer result imports, and teammate branch follow-up.
* **Associated Pull Requests:** [PR #557 / feature/512/short-answer-cloze, feature/adapt-answer-schema]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Re-reviewed the short-answer/cloze branch | [PR #557 / feature/512/short-answer-cloze] | 01:15:00 | Changes requested | L | Checked the latest branch head against `dev`; bank duplication, question-type transitions, mixed answer payloads, and lossy exports still required follow-up. |
| Verified the multiple-answer results schema and grading path | [feature/adapt-answer-schema] | 00:45:00 | Completed | M | Confirmed comma/space-separated selections, all-or-nothing and partial-credit grading, selected-option link storage, and migration backfill behavior. |
| Ran focused regression tests and communicated review results | [PR #557 / feature/adapt-answer-schema] | 01:00:00 | Completed | M | Ran the results suite successfully, recorded the remaining review findings, and kept unrelated branch changes out of the answer-schema work. |

---

## July 25, 2026 daily log

### Time Reporting

* **Total Hours:** 04:30:00

### Tasks & Features Overview

* **Features Currently Working On:** OMR results-import maintenance, teammate branch reviews, Docker troubleshooting, and integration planning.
* **Associated Pull Requests:** [feature/omr_results_imports, feature/526/report-filters-export-privacy, feature/505/import-qb-respondus, feature/500/export-archive-qb]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Reviewed and revalidated the OMR results-import branch | [feature/omr_results_imports] | 01:00:00 | Completed | M | Reviewed the branch against current `dev`, verified full-row validation and complete error reporting, checked requested corrections, re-reviewed the completed branch, prepared local PR documentation, and organized manual test guidance. |
| Re-reviewed teammate export and import branches | [feature/526/report-filters-export-privacy, feature/505/import-qb-respondus, feature/500/export-archive-qb] | 02:00:00 | Completed | L | Compared requested fixes with current branch heads, checked dependency and export behavior, and provided concise follow-up review messages. |
| Diagnosed local Docker/frontend environment issues | [N/A - local integration work] | 01:30:00 | Completed | M | Investigated backend health failures, missing frontend dependencies, and CORS/network symptoms while keeping application code changes separate from environment fixes. |


## July 24, 2026 daily log

### Time Reporting

* **Total Hours:** 03:15:00

### Tasks & Features Overview

* **Features Currently Working On:** Question-label access isolation, answer-schema review, OMR branch maintenance, and teammate follow-up.
* **Associated Pull Requests:** [pr1-backend-question-labels, feature/adapt-answer-schema, feature/omr_results_imports]
---
#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Re-reviewed the question-label scope fixes | [pr1-backend-question-labels] | 01:00:00 | Completed | M | Checked cross-course shared-question reads, archived-course mutation guards, replacement validation, and branch ancestry against `dev`. |
| Returned to the answer-schema branch and verified MA result handling | [feature/adapt-answer-schema] | 01:15:00 | Completed | M | Confirmed multi-label CSV parsing, selected-option link storage, all-or-nothing and partial-credit grading, and existing regression coverage. |
| Maintained and documented the OMR branch | [feature/omr_results_imports] | 00:45:00 | Completed | M | Checked the rebase, full-row error reporting, manual test steps, and local PR documentation while keeping unrelated test files untracked. |

---



<br><br>
---

# Cycle Date Range: July 17, 2026 - July 23, 2026

![Clockify report](gabriel_clockify_july17_23.png)

* **Total Hours this Cycle:** 34:45:00

## Cycle Summary

This cycle focused on exam lifecycle integrity, generated-variant editing, result-import identity, and teammate branch review. I strengthened exam-completion guidance and exclusion handling, preserved edited questions and answers in draft copies, reviewed AIKEN and CSV import workflows, revalidated ambiguous variant-label handling, and checked multiple exam and question-bank branches against the current development baseline.

### Cycle Goal Review

* **What went well:** Finalized exam content remained immutable while edited draft copies received independent question and answer records. Focused backend and frontend tests exposed integration issues before branches were submitted for review.
* **What was completed:** Exam completion availability, exclusion and re-inclusion controls, finalization filtering, results-import variant identity, AIKEN/CSV import review, generated-variant preview editing, edited draft-copy persistence, and CI repairs.
* **What did not go well:** Some existing tests assumed automatic bank selection or read-only preview content and needed compatibility fixes after the workflows changed.
* **Process retrospective:** Small follow-up commits, explicit branch comparisons, and targeted regression suites made it easier to isolate workflow issues without disturbing unrelated exam behavior.

### Next Cycle Goals

* Complete end-to-end testing of edited draft copies and their generated variants.
* Address remaining review feedback on exam completion and variant editing.
* Continue reviewing teammate branches for integration and regression risks.

---

## July 23, 2026 daily log

### Time Reporting

* **Total Hours:** 07:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Edited variant draft copies, backend content cloning, CI stabilization, and PR reviews.
* **Associated Pull Requests:** [Generate Variants page PR]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented edited-question cloning for draft copies | [Generate Variants page PR] | 04:00:00 | Completed | L | Cloned edited question text and answer options into draft-owned records so new variants reflect the changes while the finalized source remains unchanged. |
| Improved draft-copy feedback and reset behavior | [Generate Variants page PR] | 01:30:00 | Completed | M | Displayed the created copy name, cleared temporary edits and undo history, and returned the source variant view to its original state. |
| Fixed CI compatibility and published updates | [Generate Variants page PR] | 02:00:00 | Completed | M | Restored accessible option text for existing tests, ran the focused suite, and pushed the corrected branch. |

---

## July 22, 2026 daily log

### Time Reporting

* **Total Hours:** 06:15:00

### Tasks & Features Overview

* **Features Currently Working On:** Teammate branch review, exam-completion availability, exclusions, rebasing, and documentation.
* **Associated Pull Requests:** [PR #514, AIKEN import review]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Reviewed the AIKEN question-bank import branch | [AIKEN import review] | 02:15:00 | Completed | L | Checked backend parsing, partial imports, skipped-question reporting, shared frontend import flow, course/offering assignment, and dependency scope. |
| Rebased and reviewed exam workflow branches | [PR #514] | 02:00:00 | Completed | M | Updated branches against current `dev`, resolved integration conflicts, and reviewed resulting changes. |
| Verified exam completion and exclusion behavior | [PR #514] | 02:00:00 | Completed | M | Tested completion guidance, variant availability, excluded-question persistence, preview filtering, and finalization totals. |

---

## July 21, 2026 daily log

### Time Reporting

* **Total Hours:** 05:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Excluded-question workflow, finalization consistency, regression coverage, and Manage Exams guidance.
* **Associated Pull Requests:** [PR #514]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Corrected excluded-question placement | [PR #514] | 02:00:00 | Completed | M | Moved excluded questions out of the active selection and into the available pool with an Include action. |
| Excluded questions from finalization and generated variants | [PR #514] | 01:45:00 | Completed | L | Filtered excluded questions from previews, totals, finalization validation, answer keys, and variant generation. |
| Added regression verification and committed fixes | [PR #514] | 01:15:00 | Completed | M | Ran focused backend and frontend suites and committed the corrections locally. |

---

## July 20, 2026 daily log

### Time Reporting

* **Total Hours:** 02:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Generate Variants page improvements, preview editing, answer-key consistency, and frontend validation.
* **Associated Issues and Pull Requests:** [Issue #6 / Generate Variants workflow]

#### Detailed Task Breakdown

| Task Description | Associated Issue/Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented Generate Variants page workflow improvements | [Issue #6] | 03:15:00 | Completed locally | L | Clarified why finalized exams lock parameters and seeds, made previews fit the viewport with internal scrolling, and added editable exam metadata, question text, and answers with shared in-session updates. |
| Added undo-edit controls and reviewed UI feedback | [Issue #6] | 00:45:00 | Completed locally | M | Added top and bottom **Undo edit** controls, disabled and visibly greyed them out until an edit exists, and kept Close controls available at the top of the preview and answer-key dialogs. |
| Local verification and commit preparation | [N/A - local work] | 00:30:00 | Completed locally | S | Ran whitespace validation and committed the work locally on `fix/generate-variants-page`; the branch remains unpushed while teammate work is finishing. |

---

## July 19, 2026 daily log

### Time Reporting

* **Total Hours:** 04:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Variant-label import integration, teammate branch reviews, rebasing, and release coordination.
* **Associated Issues and Pull Requests:** [Issue #12, PRs #469 and #470]

#### Detailed Task Breakdown

| Task Description | Associated Issue/Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Rebased and revalidated variant-label import work | [Issue #12] | 01:30:00 | Completed | M | Pulled the current `dev`, rebased `feature/handle-variant-label`, and rechecked the ambiguous-label, generation, and unique-variant-id paths after integration changes. |
| Reviewed teammate CSV-import and answer-label branches | [PRs #469 and #470] | 01:45:00 | Completed | L | Re-reviewed follow-up commits, checked the requested fixes against tests and current `dev`, and kept the feedback limited to actionable integration and regression concerns. |
| Preserved unfinished local workflow changes | [N/A - local work] | 01:15:00 | Stashed / pending | M | Left additional Generate Variants page edits stashed/uncommitted while coordinating with teammates, so their changes can be integrated without overwriting or prematurely publishing work. |

---

## July 18, 2026 daily log

### Time Reporting

* **Total Hours:** 07:45:00

### Tasks & Features Overview

* **Features Currently Working On:** Results-import variant identification, teammate pull-request reviews, CSV import consistency, question-form UX, integration planning, and Requirement #2 implementation planning.
* **Associated Issues and Pull Requests:** [Issue #12, PRs #469 and #470]

#### Detailed Task Breakdown

| Task Description | Associated Issue/Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented ambiguous variant-label handling for results imports | [Issue #12] | 01:45:00 | Completed | L | Added row-specific validation for labels reused across generations, supported `generation_id` and unique `variant_id` references, rejected contradictory identifiers, preserved non-ambiguous label imports, updated CSV guidance, expanded tests, and published `feature/handle-variant-label`. |
| Reviewed and repeatedly re-reviewed the shared CSV import branch | [PR #470] | 02:00:00 | Completed | L | Reviewed the roster and question CSV workflows across multiple correction commits. Identified header-normalization, hidden inline-edit errors, frontend/backend duplicate-option inconsistencies, duplicate roster headers, and Papa Parse header-renaming behavior; verified each follow-up fix and exact-head CI before approval. |
| Reviewed correct-answer label improvements | [PR #469] | 00:45:00 | Completed | M | Checked live single- and multi-answer summaries, cleared-selection behavior, option-index changes, preview consistency, accessibility, focused tests, CI status, and merge compatibility with the latest `dev`. |
| Performed additional teammate review and integration checks | [N/A - review work] | 00:45:00 | Completed | M | Compared teammate branches with current `dev`, checked branch ancestry and merge safety, reviewed backend/frontend validation contracts, and provided concise, fix-oriented feedback without modifying teammates' branches. |
| Met to review and plan Requirement #2 implementation | [Requirement #2] | 02:30:00 | Completed | L | Met from **8:30 PM to 11:00 PM** to review Requirement #2, plan its implementation, map dependencies, and harmonize the work with remaining unimplemented features and unresolved bugs so the next changes fit the existing architecture and do not duplicate or conflict with pending work. |

---

<br><br>

# Cycle Date Range: July 7, 2026 - July 16, 2026

![Clockify report](gabriel_clockify_july_16.png)

* **Total Hours this Cycle:** 46:15:00

## Cycle Summary

### Review

This cycle focused on reviewing and strengthening the exam-construction workflow across parametric controls, auto-generation, finalization, variant management, answer-key behavior, and lifecycle safeguards. Teammate branches and pull requests were reviewed for transaction safety, authorization, data integrity, API consistency, regression risk, and clean branch scope. The current `dev` implementation was also audited before starting Issue #6 so existing preview/finalize work could be reused instead of duplicated.

### Progress Update

* Completed the remaining Issue #6 exam-finalization requirements in the main builder, including the **Order and Finalize** step, current-status display, requirements checklist, empty-exam guidance, disabled states, success confirmation, and variant generation as the next action.
* Improved the auto-generation workflow by placing Generation Configuration first, initializing missing construction configuration, refreshing pool availability after bank changes, and replacing duplicate shortage errors with concise resolution guidance.
* Implemented and validated exam variant-history preservation work, including generation-session tracking, safe activation/deletion behavior, history controls, and regression tests.
* Strengthened parametric exam controls by preserving shuffle strategy and randomization seed values, improving preset conflict handling, and expanding API and frontend coverage.
* Added or reviewed backend finalization guards, variant numbering consistency, roster-loading stability, export behavior, and related lifecycle/data-integrity protections.
* Rebased, tested, documented, committed, and published focused branches for review while keeping unrelated changes and local-only files out of Git.


### Cycle Goal Review

* **What went well:** Auditing current behavior before implementation kept changes focused, and converting reported UI and API problems into regression tests made iterative feedback safer. Reviews caught transaction, configuration, and branch-scope issues before merge.
* **What was completed:** Issue #6 finalization visibility and guidance, auto-generation availability fixes, parametric-control refinements, variant-history work, finalization safeguards, test stabilization, and multiple teammate branch reviews.
* **What did not go well:** Some branches contained stale or duplicated changes, pool availability depended on an unsaved construction configuration, and difficulty-shortage feedback initially appeared in multiple locations. These required additional cleanup and verification cycles.
* **Process retrospective:** Small, focused branches with explicit acceptance-criteria audits, targeted tests, full-suite verification, and project-template PR descriptions produced clearer reviews and reduced integration risk.

### Next Cycle Goals

* Address review feedback and complete integration of Issue #6 into `dev`.
* Verify finalization, auto-generation, and variant-generation workflows end to end in the integrated environment.
* Continue supporting variant-history, lifecycle-safeguard, and results/import integration work.
* Review teammate PRs for transaction safety, authorization, and regression risk.
* Maintain current project logs and supporting review documentation.

---

### Daily log: July 16, 2026

#### Time Reporting

* **Total Hours:** 03:30:00

#### Tasks & Features Overview

* **Features Currently Working On:** Issue #6 exam finalization visibility, exam-builder workflow guidance, auto-generation pool availability, validation feedback, frontend testing, and PR preparation.
* **Associated Pull Requests:** [PR #449]

#### Detailed Task Breakdown.

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Audited the current development branch and planned the remaining finalization work | [N/A - planning] | 00:35:00 | Completed | M | Compared the existing builder against the acceptance criteria, confirmed which preview/finalization pieces were already implemented, and scoped only the missing status, requirements, feedback, and auto-generation improvements. |
| Improved exam finalization visibility and requirements in the builder | [PR #449] | 01:30:00 | Completed | L | Renamed the third step to **Order and Finalize**, added the current exam status and finalization requirements, disabled finalization until requirements are satisfied, added empty-exam guidance, and preserved confirmation plus variant generation as the next action. |
| Refined validation feedback and expanded frontend regression coverage | [PR #449] | 01:10:00 | Completed | M | Removed duplicate difficulty-shortage errors, kept one concise actionable message in Pool Availability, added coverage for enabled/disabled finalization and pool refresh behavior, and verified focused and full frontend test runs plus production builds. |
| Prepared and published the implementation branch for review | [PR #449] | 00:15:00 | Completed | S | Reviewed the final diff, committed and pushed `fix/exam-finalization-chores` under the configured GitHub identity, and prepared a project-template PR description for manual submission. |

---

### Daily log: July 14, 2026

#### Time Reporting

* **Total Hours:** 06:25:00

#### Tasks & Features Overview

* **Features Currently Working On:** Exam finalization workflow, parametric exam controls, variant-management consistency, frontend cleanup, testing, and branch/PR coordination.
* **Associated Pull Requests:** [PRs #420, #421, #439]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Reviewed and corrected parametric exam-control behavior | [PR #420] | 00:55:00 | Completed | M | Verified construction-config persistence across preview and generation, preserved `shuffle_strategy` and `randomization_seed`, improved duplicate-preset conflict handling, and added regression coverage for the real API payload path. |
| Cleaned up obsolete frontend variant-assignment code | [PR #421] | 00:35:00 | Completed | M | Removed the unused `VariantAssignmentPanel` surface, its styling and tests, confirmed no remaining imports, and ran the relevant frontend test suite. |
| Protected export and builder workflow during branch maintenance | [PRs #421, #439] | 00:35:00 | Completed | M | Kept the answer-key page-break refactor scoped correctly, preserved the intended builder finalization handoff, checked branch ancestry, and restored the original remote branch after a rename affected the open PR. |
| Planned and implemented exam preview and finalization | [PR #439] | 01:25:00 | Completed | L | Added an in-builder **Preview & Finalize** flow that saves pending changes, presents a read-only exam preview, requires acknowledgement of the permanent lock, finalizes in place, and reveals variant-generation controls. |
| Added backend finalization safeguards | [PR #439] | 00:55:00 | Completed | M | Prevented empty or structurally invalid exams from being finalized, validated question status, marks, and numbering, and added answer-option text to the preview response without exposing correct answers. |
| Addressed teammate review feedback for variant numbering | [PR #439] | 00:45:00 | Completed | M | Confirmed the issue still existed on the latest `origin/dev`, added `version_number` to detail and answer-key responses, and made the list, Preview modal, and Answer Key modal use the same backend-provided label. |
| Stabilized frontend tests and local Docker dependencies | [PR #439] | 00:40:00 | Completed | M | Fixed the archived-offering roster loading race, repaired the stale frontend container dependency volume that was missing `papaparse`, restarted Vite, and verified the affected page transformed successfully. |
| Rebased, validated, and prepared the work for review | [PR #439] | 00:35:00 | Completed | M | Rebased `fix/preview-finalize-exam` onto the latest `origin/dev`, preserved the local changes, ran 106 relevant backend tests and 495 frontend tests, committed the implementation locally, and prepared a project-format PR description. |

---


## July 13, 2026 daily log

### Time Reporting

* **Total Hours:** 07:35:00

### Tasks & Features Overview

* **Features Currently Working On:** Parametric exam controls, exam auto-generation workflow, finalized-exam safeguards, export/variant-panel cleanup, teammate branch reviews, reviewer follow-up, and branch integration
* **Associated Pull Requests:** [PRs #399, #404, #420, #421]

#### Detailed Task Breakdown

| Task Description | Associated Pull Request(s) | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Integrated parameter and variant controls into the exam builder | [PR #420] | 01:13 | Completed | L | Exposed the parameter-management and variant controls in the exam builder while keeping the workflow aligned with the existing auto-generation experience. |
| Reorganized and simplified the auto-generation workflow | [PRs #404, #420] | 01:13 | Completed | L | Moved generation actions into a clearer order, combined configuration cards, aligned generation fields, simplified replacement behavior, and removed the duplicate finalize action. |
| Added finalized-exam lifecycle safeguards | [PR #399] | 00:43 | Completed | M | Made parameter controls read-only for finalized exams and verified that draft-only actions remain unavailable after finalization. |
| Addressed frontend review feedback | [PRs #404, #420] | 00:43 | Completed | M | Updated the exam-builder integration and expanded frontend API/page tests to cover the requested behavior and prevent regressions. |
| Fixed parametric-controls review issues | [PR #420] | 01:13 | Completed | L | Preserved shuffle strategy and randomization seed values during preview/generation saves, added regression coverage, and changed duplicate preset creation to return a controlled `409 Conflict`. |
| Repaired export and variant-panel branch scope | [PR #421] | 00:28 | Completed | M | Fixed the export-page break, restored the variant assignment panel after branch cleanup, and narrowed the refactor branch to its intended scope. |
| Rebased, tested, and coordinated the final review branch | [PR #420] | 00:27 | Completed | M | Updated `dev` after PR #404 merged, rebased `fix/parametric-exam-controls`, resolved branch ancestry, ran 61 related backend tests and 446 frontend tests, and force-pushed the reviewed branch safely with lease protection. |
| Reviewed teammate branches in `test-merge` | [N/A - review work] | 01:35 | Completed | L | Reviewed teammate branch changes through `test-merge`, including #382 and related work, refreshed the latest remote tips, checked merge and regression risks, and provided concise fix-oriented feedback. |

## July 12, 2026 daily log

### Time Reporting

* **Total Hours:** 07:45:00

### Tasks & Features Overview

* **Features Currently Working On:** Parametric exam controls, exam auto-generation, lifecycle/data-integrity safeguards, frontend branch cleanup, and teammate PR reviews
* **Associated Project Board Tasks:** [Task IDs: #10, #323, #324, #392, #393]

#### Detailed Task Breakdown

| Task Description | Associated Board Task/Team Feature # | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented backend parameter controls | [#10.1, #10.4] | 02:00 | Completed | L | Added persisted randomization seed and shuffle strategy configuration, parameter-change history, audit records, random-seed generation, preset schemas/routes, preset application, and database migration support. |
| Implemented frontend parameter controls | [#10.2, #10.3, #10.5, #10.6] | 01:45 | Completed | L | Added the exam parameter panel with draft-only editing, validation, confirmation before save, seed management, shuffle-strategy controls, history display, CSV export, built-in/custom presets, reset defaults, and JSON import/export. |
| Rebuilt and cleaned the parametric exam frontend branch | [#392, #393] | 01:00 | Completed | L | Rebuilt the frontend branch from the current backend/dev baseline to remove duplicated backend files and keep the change set frontend-only. Restored the lean branch at commit `6f6fbf0` before layering the parameter-controls work. |
| Reviewed auto-generation PRs #392 and #393 | [#392, #393] | 01:00 | Completed | L | Reviewed transaction safety, rollback behavior, async integration-test configuration, authorization, audit logging, and finalized-exam preview behavior. Requested atomic mutation handling, executable integration tests, and additional rollback and access-control coverage. |
| Reviewed lifecycle-guard and backend refactor work | [#323, #324] | 00:45 | Completed | M | Compared the teammate branch with `dev`, checked lifecycle protections and authorization chains, and documented remaining results-import fixture regressions caused by roster/email validation. |
| Validated backend and integration changes | [#323, #324, #393] | 00:45 | Completed | L | Ran focused backend and auto-generation verification, distinguishing passing tests from setup errors and identifying the remaining environment/fixture issues for follow-up. |
| Validated frontend parameter-controls changes | [#10] | 00:30 | Completed | M | Ran focused `ExamDetailPage` tests successfully and confirmed the production frontend build completed successfully. |
| Reviewed and coordinated additional teammate fixes | [N/A] | 00:00 | Completed | S | Reviewed merged account, authentication, import, and data-integrity changes for conflicts and regression risk while coordinating branch ancestry and clean PR scope. |

## July 11, 2026 daily log

### Time Reporting

* **Total Hours:** 08:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Parametric exam auto-generation, backend lifecycle validation, frontend branch cleanup, and integration-test verification
* **Associated Project Board Tasks:** [Task IDs: #392, #393, #323, #324]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Reviewed teammate PR #393 incremental changes | [#393] | 01:30 | Completed | L | Reviewed auto-generation transaction safety, rollback behavior, async integration-test configuration, authorization coverage, audit logging, and finalized-exam preview behavior. Requested atomic transaction handling and executable integration tests. |
| Reviewed teammate PR #392 and related auto-generation implementation | [#392] | 01:00 | Completed | M | Verified the parametric exam schema, difficulty distribution, mandatory-question validation, and duplicate question handling. Confirmed follow-up fixes for atomic generation and async pytest support. |
| Reviewed lifecycle-guard refactor and merged test branch | [#323, #324] | 01:30 | Completed | L | Compared `test-323-with-dev` against `dev`, reviewed authorization chains and lifecycle protections, and identified two results-import integration regressions caused by new roster/email validation. |
| Ran backend verification and auto-generation flow | [#393, #323, #324] | 01:30 | Completed | L | Ran the full backend suite: 626 passed, 2 failed, 2 skipped. Ran auto-generation unit, API, and integration tests: 32 passed. Documented the required roster-fixture correction for the remaining failures. |
| Reviewed and cleaned the parametric frontend branch | [#392, #393] | 01:30 | Completed | L | Found duplicated backend changes in the frontend branch and rebuilt a lean branch from current `dev`, retaining only frontend changes and frontend test updates. |
| Frontend test and coverage verification | [#392, #393] | 01:00 | Completed | M | Fixed stale network-error assertions and verified 440 frontend tests passed across 33 test files. Committed the lean frontend branch as `6f6fbf0`. |


## July 10, 2026 daily log

### Time Reporting

* **Total Hours:** 07:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Issue #4 - Exam Variant History Preservation (Sub-tasks 4.3 & 4.4)
* **Associated Project Board Tasks:** [Task IDs: #4.3, #4.4]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| API endpoints for generation history management (Sub-task 4.3) | [#4.3] | 02:30 | Completed | L | Created 3 REST endpoints: list generations, activate generation, delete generation. Added safety checks, error handling, and audit logging. |
| Frontend UI for generation history (Sub-task 4.4) | [#4.4] | 01:30 | Completed | L | Built view toggle, history table, restore/delete modals. Added API integration functions and responsive styling. |
| Testing and documentation for Sub-tasks 4.3 & 4.4 | [#4.3, #4.4] | 02:00 | Completed | M | Created 14 unit tests for generation history functions. Wrote comprehensive PR description following project template. |
| Personal documentation and logs | [#4] | 01:00 | Completed | S | Created personal planning documents, updated daily logs, organized implementation notes. |

## July 9, 2026 daily log

### Time Reporting

* **Total Hours:** 06:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Issue #4 - Exam Variant History Preservation (Sub-tasks 4.1 & 4.2)
* **Associated Project Board Tasks:** [Task IDs: #4.1, #4.2]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Requirements analysis and database schema design | [#4.1] | 02:00 | Completed | M | Analyzed gap (DELETE breaks assignments), designed variant_generation_session table, planned indexes and constraints. |
| Database schema implementation and migrations | [#4.1] | 01:45 | Completed | L | Created schema SQL, migration scripts, rollback script. Added unique constraint for one active generation per exam. |
| Service layer implementation | [#4.2] | 02:15 | Completed | L | Implemented 4 new functions (create/archive/get/count generations). Modified generate_variants_for_exam to archive instead of delete. Added 14 unit tests... |

<br><br>

---

# Cycle Date Range: June 26, 2026 - July 6, 2026.

## Time Reporting

![Clockify report](gabriel_clockify_july6a.jpg)
![Clockify report](gabriel_clockify_july6b.jpg)

* **Total Hours this Cycle:** 33:58:00

### Cycle Goal Review (Retrospective)

* **What went well:** Successfully implemented and merged the question import file parser (PR #298); comprehensive code reviews helped identify critical transaction safety and edge case issues in teammates' work; AIKEN format parser implementation passed all tests and validation.
* **What was done:** Implemented AIKEN question import parser, conducted thorough code reviews for variant assignment UI and question import features, addressed all review feedback with transaction safety improvements.
* **What didn't go well:** Initial AIKEN parser edge cases required additional validation; review process identified missing error handling in analytics endpoints that needed addressing.
* **Process retrospective:** Code reviews should be conducted before merge to catch transaction safety and data integrity issues early; comprehensive edge case testing in parsers prevents production issues; frontend/backend validation alignment is critical for user experience.

### Next Cycle Goals (Personal plan for next session)

* Monitor production deployment of answer key validation feature for any edge cases.
* Continue work on exam construction UI improvements.
* Support team with integration testing for merged features.
* Begin planning for result grading workflow enhancements.

## July 6, 2026 daily log

### Time Reporting

* **Total Hours:** 05:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Code review for fix/288/answer-key-validation-workflow branch, critical issue identification and documentation
* **Associated Project Board Tasks:** [Task IDs: #288, #287, #291]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Comprehensive review of fix/288 branch comparing with dev | [#288] | 03:30 | Completed | L | Analyzed 30 changed files (3,328 insertions, 516 deletions); identified 7 critical/high-priority issues including transaction safety, edge case validation, and performance concerns. |
| Implemented fix frontend variant assignment | [#287] | 01:30 | Completed | M | Created detailed issue report covering: admin router audit log transaction integrity, answer key endpoint transaction safety, AIKEN parser empty options validation, VariantAssignmentPanel O(n*m) performance issue, and missing result validation in analytics endpoint. |
| Reviewed teammate PR #291 (variant assignment UI) | [#291] | 00:30 | Completed | S | Validated frontend implementation for assigning students to exam variants; suggested Map-based lookup optimization for performance. |

## July 5, 2026 daily log

### Time Reporting

* **Total Hours:** 05:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Answer key validation workflow - addressing review feedback and final testing
* **Associated Project Board Tasks:** [Task IDs: #288]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |

| Added comprehensive edge case tests for answer key validation | [#288] | 02:00 | Completed | M | Extended `test_variants.py` with tests for variants without questions, variants with unmapped options, and questions without correct answers. |
| End-to-end testing of answer key validation modal | [#288] | 01:00 | Completed | S | Manually tested answer key UI across multiple exam variants with various edge cases; verified validation issue display and correct/incorrect status badges. |
| Code review for teammate's analysis summary PR #286 | [#286] | 02:00 | Completed | S | Reviewed exam analytics expansion; suggested adding validation for exams without uploaded results to prevent misleading zero statistics. |

## July 4, 2026 daily log

### Time Reporting

* **Total Hours:** 06:00:00

### Tasks & Features Overview

* **Features Currently Working On:** Answer key validation workflow frontend implementation and AIKEN parser refinement
* **Associated Project Board Tasks:** [Task IDs: #288, #285]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |

| Added CSS styling for answer key validation UI | [#288] | 01:00 | Completed | M | Created styles in `ExamVariantPanel.module.css` for validation pills, issue lists, answer key summary, and correct/incorrect status badges. |
| AIKEN parser implementation and testing | [#285] | 01:45 | Completed | M | Implemented `question_aiken.py` parser with support for multi-line questions, sequential label validation, and comprehensive error messages; added 106 lines of test coverage. |
| Reviewed teammate's question import format PR #296 | [#296] | 03:15 | Completed | S | Reviewed AIKEN format integration into question import endpoint; validated file type detection and error handling for unsupported formats. |

## July 3, 2026 daily log

### Time Reporting

* **Total Hours:** 04:30:00

### Tasks & Features Overview

* **Features Currently Working On:** Feature 9 — Question Import (frontend UI + local testing)
* **Associated Project Board Tasks:** [Task IDs:#126, #129, #130, # 145]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented Import Question UI on question bank detail page | [#126] | 02:00 | Completed | M | Added `importQuestionsCsv` API client, file picker flow, success/error handling on `/banks/:bankId`. |
| Moved Import Question button to header (left of Create Question) | [#129] | 00:45 | Completed | S | Replaced separate Import CSV panel with header action buttons. |
| Frontend unit tests for import flow | [#130] | 00:45 | Completed | S | Extended `QuestionBankDetailPage.test.jsx` (import success, row errors, bank-not-found). |
| Reviewed Teammates's PR | [#N/A] | 00:30 | Completed | S | Reviewing, sending feedbacks and re-reviewing after changes, allowed for blockers to be removed for overall implementations. |
| Manual end-to-end test of CSV import | [#130, #145] | 00:30 | Completed | S | Verified import with `questions_import_valid.csv` after creating demo bank in Docker Postgres. |


## July 2, 2026 daily log

### Time Reporting

* **Total Hours:** 05:45:00

### Tasks & Features Overview

* **Features Currently Working On:** Feature 9 — Question Import (backend API)
* **Associated Project Board Tasks:** [Task IDs:#126, #129, #130, # 145]

#### Detailed Task Breakdown

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Planned Task 9.1 CSV import approach (backend-first) | [#126] | 00:45 | Completed | S | Mirrored roster import pattern; scoped CSV-only for PR 1, frontend for PR 2. |
| Implemented CSV parser (`question_csv.py`) | [#145] | 01:30 | Completed | M | Required columns: `prompt`, `option_a`, `option_b`, `correct`; optional metadata and provenance fields. |
| Added import endpoint and refactored question persistence | [#129] | 02:30 | Completed | L | `POST /api/v1/banks/{bank_id}/questions/import`; extracted `_persist_question()`; fail-before-insert transaction. |
| Added import schemas and unit tests | [#130] | 01:00 | Completed | M | `QuestionImportResponse`, `test_question_import.py`, sample fixture CSV; 54 backend tests passing. |


## June 30, 2026 daily log
### Time Reporting
* **Total Hours:** 03:15:00

### Tasks & Features Overview

* **Features Currently Working On:** Feature12/102/exam mgt frontend
* **Associated Project Board Tasks:** [Task IDs: #137, 102]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Feature - Feature12/102/exam mgt frontend | [#137] | 03:38 | Completed | S | Worked on exam management CRUD. |

| Reviewed teammates work | [#N/A] | 00:30 | Completed | S | Reviewed and suggested changes to PRs including requesting SQL update changes to teammates  before merge. |



## June 28, 2026 daily log
### Time Reporting
* **Total Hours:** 01:15:00

### Tasks & Features Overview

* **Features Currently Working On:** Weekly log update and PR housekeeping for FR12.1
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Feature - duplicate exam mgt | [#133] | 00:35 | Completed | S | Worked on exam management CRUD. |

| clarified recommended git work flow to tesing locally before pushing | [#N/A] | 00:30 | Completed | S | Updated approach to testing teammates individual branches before merge. |



#
<br><br>
# Cycle Date Range: June 19, 2026 - June 25, 2026

## Time Reporting

![Clockify report](gabriel_clockify_june25.jpg)

* **Total Hours this Cycle:** 18:42:00

* **Work In Progress (WIPs):** Open draft PR for `feature12/134/instructor-manage-exam` (base `dev`); frontend exam management UI (UR12.1).
* **N.B:** PR against `main` showed 158 files — branch is based on `dev`; correct review base is `dev` (8 files, 1 commit).

### Cycle Goal Review (Retrospective)

* **What went well:** Diagnosed and fixed host-side pytest without breaking Docker or CI; exam CRUD and integration tests landed in a single clean commit; full backend suite passes (100 tests) with Postgres running.
* **What was done:** `test/host-pytest-db-url-and-exam-integration` branch, `conftest.py` hostname rewrite, `DATABASE_URL` normalization, FR12.1 exam GET/PATCH/archive API, status filter, `ExamUpdate` schema, 6 integration tests, branch restack onto `feature12/134/instructor-manage-exam`.
* **What didn't go well:** Initial local `pytest` runs failed silently on hostname resolution; first integration test for archived filter failed until API supported `?status=` query param; PR base confusion (`main` vs `dev`).
* **Process retrospective:** Run login/integration tests both via `docker compose exec backend pytest` and host-side `pytest` after `docker compose up -d db`; always open feature PRs against `dev`.

### Next Cycle Goals (Personal plan for next session)

* Merge `feature12/134/instructor-manage-exam` into `dev` after review.
* Begin frontend exam list / edit UI on `feature12/frontend`.
* Continue UR12.1 variant management or FR12.4 duplicate exam after team sync.


## June 25, 2026 daily log
### Time Reporting
* **Total Hours:** 01:45:00

### Tasks & Features Overview

* **Features Currently Working On:** Weekly log update and PR housekeeping for FR12.1
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Updated personal daily logs (June 19–25) | [#134] | 00:35 | Completed | S | Worked on pytest infrastructure work and exam management CRUD. |
| Git chores: reviewed and rebased branch from the confirmed diff is 8 files against `dev` | [#134] | 00:40 | Completed | S | `feature12/134/instructor-manage-exam` is one commit (`be6541c`) ahead of `dev`; base `main` incorrectly shows 158 files. |
| Coordinated branch naming (`feature12/134/instructor-manage-exam`) | [#134] | 00:30 | Completed | S | Replaced stale local `feature/fr12.1-exam-management`; cherry-picked exam commit onto latest `dev`. |



## June 24, 2026 daily log
### Time Reporting
* **Total Hours:** 02:10:00

### Tasks & Features Overview

* **Features Currently Working On:** Branch restack and push for FR12.1 exam management
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Cherry-picked exam commit onto `feature12/134/instructor-manage-exam` | [#134] | 01:05 | Completed | M | Applied `be6541c` on top of latest `dev` (`b102e22`) with no conflicts. |
| Pushed `refactor/exams-use-get-db` and `feature12/134/instructor-manage-exam` | [#134] | 00:45 | Completed | S | Both branches published to origin for stacked review. |
| Draft PR planning (template, summary, test plan) | [#134] | 00:20 | Completed | S | Prepared PR body per `.github/PULL_REQUEST_TEMPLATE.md`. |


## June 23, 2026 daily log
### Time Reporting
* **Total Hours:** 03:15:00

### Tasks & Features Overview

* **Features Currently Working On:** FR12.1 exam management API — integration tests and full-suite verification
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Added `tests/integration/conftest.py` fixtures | [#134] | 01:10 | Completed | M | `api_client`, seed instructor, `offering_id`, `other_instructor`, and `auth_headers` helpers. |
| Added 6 integration tests in `test_exam_management.py` | [#134] | 01:25 | Completed | M | Covers list, get, update, archive, status filter, and owner-only access (404 for non-owner). |
| Fixed `list_exams` status filter (`?status=archived`) | [#134] | 00:40 | Completed | S | Integration test failed because API ignored query param; added optional `status` filter to `GET /api/v1/exams`. |


## June 22, 2026 daily log
### Time Reporting
* **Total Hours:** 03:28:00

### Tasks & Features Overview

* **Features Currently Working On:** FR12.1 exam management CRUD endpoints
* **Associated Project Board Tasks:** [Task IDs:134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented `GET /api/v1/exams/{exam_id}` | [#134] | 00:55 | Completed | M | Owner-only fetch; returns 404 when exam not found or not owned. |
| Implemented `PATCH /api/v1/exams/{exam_id}` | [#134] | 01:15 | Completed | M | Partial update via `ExamUpdate` schema; supports archive via `status: archived`. |
| Added `ExamUpdate` schema in `schemas/exams.py` | [#134] | 00:38 | Completed | S | Optional fields: `exam_title`, `total_marks`, `instructions`, `status`. |
| Committed to `test/host-pytest-db-url-and-exam-integration` | [#134] | 00:40 | Completed | S | 8 files changed (+388 / −27 lines). |


## June 21, 2026 daily log
### Time Reporting
* **Total Hours:** 02:52:00

### Tasks & Features Overview

* **Features Currently Working On:** Host-side pytest infrastructure (`test/host-pytest-db`)
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Verified full suite: 100 passed locally with Postgres running | [#134] | 00:45 | Completed | S | `docker compose up -d db` then `pytest tests/ -v` from `backend/`. |
| Updated `conftest.py` to skip rewrite in Docker and CI | [#134] | 00:50 | Completed | M | Detects `/.dockerenv` and `CI` env; keeps `@db` hostname inside containers. |
| Normalized `DATABASE_URL` in `database.py`, `worker/app/main.py`, `.env.example` | [#134] | 00:42 | Completed | S | Strip `postgresql+asyncpg://` prefix (SQLAlchemy-only); document `postgresql://` in `.env.example`. |
| Pushed `test/host-pytest-db-url-and-exam-integration` | [#134] | 00:35 | Completed | S | Branch tracks exam pytest + CRUD work for FR12.1. |


## June 20, 2026 daily log
### Time Reporting
* **Total Hours:** 02:38:00

### Tasks & Features Overview

* **Features Currently Working On:** Diagnosing and fixing local pytest database connectivity
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Implemented `_localhost_database_url()` in `conftest.py` | [#134] | 01:05 | Completed | M | Rewrites Compose hostname `db` → `localhost` before `app.database` import; preserves credentials from `.env`. |
| Confirmed Docker path still works | [#134] | 00:38 | Completed | S | `docker compose exec backend pytest tests/test_login.py -v` — 7/7 passed. |
| Confirmed host path after fix | [#134] | 00:55 | Completed | M | All 7 `test_login.py` tests pass without `docker compose exec`. |


## June 19, 2026 daily log
### Time Reporting
* **Total Hours:** 02:34:00

### Tasks & Features Overview

* **Features Currently Working On:** Debugging `test_login.py` failures on host-side pytest
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Diagnosed `socket.gaierror: getaddrinfo failed` (host `db`) | [#134] | 01:10 | Completed | M | `TestClient(app)` runs lifespan → `create_db_pool()`; `.env` uses Docker hostname `db` unreachable on Windows host. |
| Compared host vs container test runs | [#134] | 00:48 | Completed | S | 83 passed / 7 errors host-side; 7/7 login tests pass inside `docker compose exec backend`. |
| Identified `conftest.py` `setdefault` not overriding `.env` | [#134] | 00:36 | Completed | S | Root cause: `DATABASE_URL` from `.env` wins over localhost fallback. |


<br><br>
# Cycle Date Range: June 12, 2026 - June 18, 2026
## Time Reporting

![Clockify report](gabriel_clockify_june18.jpg)

* **Total Hours this Cycle:** 13:06:00

* **Work In Progress (WIPs):** PR review and merge for `feature/fr12.1-exam-management
* **N.B: June 18 work awaits fixing CI/CD pipeline**

### Cycle Goal Review (Retrospective)

* **What went well:** Clear split between refactor PR and feature PR; tests mirror test_admin.py patterns; 13 unit tests and 6 integration tests added for exam management.
* **What was done:** Implemented FR12.1 exam view/edit/archive API, refactored exams router to get_db, added unit and integration test coverage.
* **What didn't go well:** Local integration/login tests require Postgres credentials aligned with .env; tests skip without Docker running locally.
* **Process retrospective:** CI provisions its own Postgres service — local Docker issues do not block merge if unit tests and CI pass.

### Next Cycle Goals (Personal plan for next session)

* Open and merge PR feature/fr12.1-exam-management.
* Continue UR12.1 variant management or FR12.4 duplicate exam after team sync.


## June 18, 2026 daily log
### Time Reporting
* **Total Hours :** 03:57:00

### Tasks & Features Overview

* **Features Currently Working On:** Refactor of get_db dependency instead of app.state.pool
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
|(WIP)  Implement FR12.1 backend: view, edit, archive, manage exams | [#134] |2:13 | Completed | L | Added api endpoints for exams, ExamUpdate schema, optional list filter. Archive via (no hard delete). Owner-only access via (404 for non-owners). Status rules: finalized → archive only; archived → no further edits. Branch: feature/fr12.1-exam-management. |
|(WIP)  Unit tests for FR12.1 exam endpoints | [#134]| 00:57 | Completed | M | 13 units tests in test_exams.py covering list, get, create, update, archive, ownership, validation, and status conflict rules. All passing. |
|(WIP)  Integration tests against real Postgres | [#134] | 00:47 | Completed | M | Added 6 integration tests) and conftest.py with api_client, seed instructor, offering setup, and auth helpers. Tests skip locally when DB is unreachable; run on GitHub Actions CI with matching credentials. |


## June 15, 2026 daily log
### Time Reporting
* **Total Hours:** 03:31:00

### Tasks & Features Overview
* **Features Currently Working On:** Refactor of get_db dependency instead of app.state.pool
* **Associated Project Board Tasks:** [Task IDs: #134]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| The refactoring was neccesary to decouple the exams.py class| #ID: N/A | 2:57:00 | Completed | L | I replaced request(request.app.state.pool) with db=Depends(get_db), decoupling the exam.py class and allowing it to call the db directly. Test_exams.py mock class also updated  |
| FR12.1: system must allow instructorrs to view, edit, acrchiev, and managae exams | #ID: [UBCO-COSC499-S2026/capstone-team-6#134](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/134) | 00:15:00 | WIP | L | I after the refactor, I set up branch and classes to implement this feature  |


## June 14, 2026 daily log
### Time Reporting
* **Total Hours:** 02:39:00

### Tasks & Features Overview
* **Features Currently Working On:** Features breakdown and Kanban board organization
* **Associated Project Board Tasks:** [Task IDs: #NA]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Planning of Milestones, features breakup (DB) | #ID: N/A | 3:18:00 | Completed | L | I provided IDs for all the teams tasks and sub-tasks. Created Milestones for the team. Created and populated features, taks and subtasks for features 9 and 12 with descriptions, definition of done and relevant details. |


## June 12, 2026 daily log
### Time Reporting
* **Total Hours this Cycle:** 02:47:00

### Tasks & Features Overview
* **Features Currently Working On:** Meeting to plan milestones, databa and features planning
* **Associated Project Board Tasks:** [Task IDs: #NA]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Planning of Milestones, DB choice and features breakup (DB) | #ID: N/A | 1:58:00 | Completed | L | The team decided on the milestones to workon, I helped research what database choice will suite our system, we considered no ORMs, ORM with wrapper asyncpg or SQLQalchemy with DAO pattern. |
| Review of existing PRs| #ID: N/A | 00:51:00 | Completed | S | I reviewed existing PRs for the frontend authenticaion feature (Feature 1) that was potentially blocking implementation of other parts of the system, troubleshoot |



<br><br>
# Cycle Date Range: June 5, 2026 - June 11, 2026
![Clockify report](gabriel_clockify_june11a.jpg)![Clockify report](gabriel_clockify_june11b.jpg)

## June 11, 2026 daily log
### Time Reporting
* **Total Hours this Cycle:** 06:59:00

### Tasks & Features Overview
* **Features Currently Working On:** Completed GitHub Actions CI Workflow with automated build validation reporting.
* **Associated Project Board Tasks:** [Task IDs: #49]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Integration tests (DB) | #ID: N/A | 04:08:00 | Completed | L | Implemented and debugged 14 ci pipeline, succesfully integrating all teammates tests into one workflow. |
| Project proof of life phase implementation and presenation | #ID: N/A | 02:51:00 | Completed | S | Group met to review, troubleshoot and demo presentation of current state of the Exam Forge App |


##  June 10, 2026 daily log
### Time Reporting
* **Total Hours this Cycle:** 04:13:00

### Tasks & Features Overview
* **Features Currently Working On:** Feature 1: Authentication testing implementation and feature documentation
* **Associated Project Board Tasks:** [Task IDs: #85]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Boundary value analysis tests for feature 1 | #ID: N/A | 03:02:00 | Completed | L | All six critical boundaries of the authentication feature were implemented, using mock data allows for test isolation
| Feature 1 specifications documentaion| #ID: N/A | 01:11:00 | Completed | L | The README document in the root file was updated with feature 1 specification and implementation plans and execution

<br><br>
# Cycle Date Range: June 5, 2026 - June 8, 2026
![Clockify report](gabriel_clockify_june08.jpg)

## June 8, 2026 daily log
### Time Reporting
* **Total Hours this Cycle:** 04:45:00

### Tasks & Features Overview
* **Features Currently Working On:** Database integration testing and schema validation.
* **Associated Project Board Tasks:** [Task IDs: N/A]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Integration tests (DB) | #ID: N/A | 03:00:00 | Completed | L | Implemented and debugged 14 integration tests. |
| Dependency management | #ID: N/A | 00:45:00 | Completed | S | Froze dependencies and generated requirements.txt. |
| Pull Request Prep | #ID: N/A | 01:00:00 | Completed | M | Drafted PR documentation and initialized testing reports. |

### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 3
* **Work In Progress (WIPs):** Finalizing PR submission.

### Cycle Goal Review (Retrospective)
* **What went well:** Successfully passed the full integration test suite, including schema, and constraint validations.
* **What was done:** Developed comprehensive DB integration tests and pipeline automation.
* **What didn't go well:** Debugging foreign key and type mismatches was time-intensive.
* **Process Retrospective:** The iterative testing approach significantly improved the reliability of the database layer.

### Next Cycle Goals (Personal plan for next session)
* Submit Pull Request and coordinate with team for review.

---

##  June 6, 2026 daily log

### Time Reporting
* **Total Hours this Cycle:** 03:15:00

### Tasks & Features Overview
* **Features Currently Working On:** Automated testing and CI integration.
* **Associated Project Board Tasks:** [Task IDs: N/A]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Configure GitHub Actions | #ID: N/A | 02:00:00 | Completed | L | Successfully implemented automated test execution on push. |
| Troubleshooting pipeline | #ID: N/A | 01:15:00 | Completed | M | Resolved environment configuration issues in CI runner. |

### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 2
* **Work In Progress (WIPs):** Preparing for full integration test implementation.

### Cycle Goal Review (Retrospective)
* **What went well:** CI pipeline is now functional and executing tests.
* **What was done:** Full GitHub Actions configuration and environment debugging.
* **What didn't go well:** Initial issues with database container connectivity within the CI environment.
* **Process Retrospective:** Automated testing is yielding faster feedback cycles.

### Next Cycle Goals (Personal plan for next session)
* Begin integration testing implementation for the database layer.

---


##  June 5, 2026 daily log

### Time Reporting
* **Total Hours this Cycle:** 02:30:00

### Tasks & Features Overview
* **Features Currently Working On:** Automated testing infrastructure.
* **Associated Project Board Tasks:** [Task IDs: N/A]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Unit test development | #ID: N/A | 01:00:00 | Completed | M | Developed initial unit tests for core utility functions. |
| CI/CD Pipeline research | #ID: N/A | 01:30:00 | In Progress | L | Researched and started initial GitHub Actions configuration. |

### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 1
* **Work In Progress (WIPs):** Setting up automated CI pipeline.

### Cycle Goal Review (Retrospective)
* **What went well:** Unit tests were written and verified quickly.
* **What was done:** Initialized unit testing and pipeline architecture.
* **What didn't go well:** Researching pipeline YAML syntax took longer than anticipated.
* **Process Retrospective:** Need to stay focused on documentation for YAML configuration.

### Next Cycle Goals (Personal plan for next session)
* Finish configuring GitHub Actions pipeline.

<br><br>

# Cycle Date Range: May 29, 2026 - June 4, 2026
![Clockify report](gabriel_clockify_june4.jpg)


## June 4, 2026

### Time Reporting

* **Total Hours this Cycle:** 00:53:00

### Tasks & Features Overview
* **Features Currently Working On:** Video presentation finalization.
* **Associated Project Board Tasks:** [Task IDs: N/A]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size  | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Final video presentation recording | #ID: N/A | 00:53:00 | Completed | S | Recorded the final video presentation for the design documents. |

### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 1
* **Work In Progress (WIPs):** Continuing to refine testing and workflow.

### Cycle Goal Review (Retrospective)
* **What went well:** Successfully recorded the final presentation video.
* **What was done:** Recorded the final video presentation.
* **What didn't go well:** N/A for this session.
* **Process Retrospective:** Ready to compile logs for the weekly PR.

### Next Cycle Goals (Personal plan for next session)
* Continue establishing the system testing architecture.
* Address any feedback from the design document submission.

---
<br><br>


## June 3, 2026 daily log

### Time Reporting
* **Total Hours this Cycle:** 01:12:00

### Tasks & Features Overview
* **Features Currently Working On:** Technical environment setup.
* **Associated Project Board Tasks:** [Task IDs: N/A]

#### Detailed Task Breakdown
| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Set up docker local env | #ID: N/A | 01:12:00 | Completed | M | Configured the local Docker environment for the project. |

### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 1
* **Work In Progress (WIPs):** Finalizing the video presentation.

### Cycle Goal Review (Retrospective)
* **What went well:** Successfully set up the Docker local environment without major issues.
* **What was done:** Configured the local Docker environment.
* **What didn't go well:** N/A for this session.
* **Process Retrospective:** The daily logging process continues to be effective.

### Next Cycle Goals (Personal plan for next session)
* Record the final video presentation.

---

##  June 2, 2026 daily log

#### Time Reporting

* **Total Hours this Cycle:** 07:20:00

#### Tasks & Features Overview
* **Features Currently Working On:** Design document finalization and video presentation preparation.
* **Associated Project Board Tasks:** [Task IDs: N/A]

| Task Description | Associated Board Task | Time Spent | Status | Size  | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Team update meeting with professor | #ID: N/A | 00:25:00 | Completed | S | Joined the team to formally update the professor on our project progress. |
| Finalize design documents | #ID: N/A | 04:06:00 | Completed | L | Finalized the design documents with the team, making all necessary corrections prior to final submission. |
| Create presentation slides | #ID: N/A | 02:49:00 | Completed | M | Designed and created the team's PowerPoint slides for the upcoming design document video presentation. |

#### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 3
* **Work In Progress (WIPs):** Recording/Finalizing the video presentation.

#### Cycle Goal Review (Retrospective)
* **What went well:** We successfully pushed through the final review of our design documents and seamlessly pivoted to building out the presentation slides.
* **What was done:** Met with the professor for a progress update, finalized and submitted our design architecture documents, and completed the PowerPoint slide deck.
* **What didn't go well:** N/A for this session.
* **Process Retrospective:** Transitioning to logging and committing immediately after daily work sessions to ensure highly accurate time tracking.

#### Next Cycle Goals (Personal plan for next session)
* Record and finalize the design document video presentation.
* Continue establishing the system testing architecture.

<br><br>

# Cycle Date Range: May 29, 2026 - June 1, 2026
### Time Reporting
* **Clockify / Timesheet Link:** ![Clockify report](gabriel_clockify_june01.jpg)
* **Total Hours this Cycle:** 04:56:00

### Tasks & Features Overview
* **Features Currently Working On:** Design documentation, use case diagrams, prototyping, and diagrams review documents.
* **Associated Project Board Tasks:** [Task IDs: N/A]

| Task Description | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Week 3 planning meeting | #ID: N/A | 01:25:00 | Completed | S | Planned next week's tasks and discussed the draft of the design document. Decided between using Lucidchart or pen/paper for the UML diagram. |
| Modification of Use case diagram and prototype | #ID: N/A | 00:54:00 | Completed | S | Worked with a teammate using Figma, Mermaid, and Claude to create and refine the Use Case diagram. Awaited inputs from other members before final submission. |
| Meeting to finalize design diagrams | #ID: N/A | 01:51:00 | Completed | M | Met with the team to thoroughly review and finalize the UML, use case, prototype, design architecture, ER, and DFD 0 & 1 diagrams. |
| Review of Teams design documents | #ID: N/A | 00:46:00 | Completed | S | Reviewed documents and began implementing the feedback received on the design architectures. |

### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 4
* **Work In Progress (WIPs):** Implementing feedback on architectures.

### Cycle Goal Review (Retrospective)
* **What went well:** The team successfully met to review and finalize multiple critical design diagrams, including UML, ER, and DFDs. Deliberations regarding the fitness of the Use Case diagram were highly productive.
* **What was done:** Created the draft copy of Use case diagram for team approval, drafted prototype documents, and successfully utilized tools like Figma, Mermaid, and Claude for collaborative diagramming.
* **What didn't go well:** Had to pause the final submission of the use case diagram temporarily while waiting to receive necessary inputs from other team members.
* **Process Retrospective:** Collaborating with teammates using external visual tools has proven highly effective for finalizing the design architecture and prototype efficiently.

### Next Cycle Goals (Personal plan for next week)
* Complete the implementation of the remaining feedback on the design architectures.
* Create system testing using GitHub actions.
* Develop the dashboard and maintain the two required logs on the doc branches.


<br><br>

# Cycle Date Range: May 24, 2026 - May 28, 2026

* **Clockify / Timesheet Link:** ![Clockify report](gabriel_clockify_0524.jpg)
### Time Reporting
g project planning, and defining UI/system constraints.
* **Associated Project Board Tasks:** [Task IDs: N/A]


####
| Task Description  | Associated Board Task | Time Spent | Status | Size | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Created rules for merging into main (5 approvals) and dev (2 approvals). | #ID: N/A | 2:32 hrs | Completed | S | This essential for the workflow to start and continue without errors. Requiring 5 approvals to merge with main brain was agreed by the entire group, while 2 approvals was set for merging into dev branch of the GitHub repository |
| Created a dev branch and PR template for the team. | #ID: N/A | 1:03 hrs | Completed | M | The dev branch was created to ensure there are no direct merge into main, until the work has been unit tested, and correctly integrated into existing code base |
| Finalized the planning document. | #ID: N/A | 2.5 hrs | Completed | L | Restructured meeting format to ensure efficiency base on the feedback from the first two weeks of work. Worked with the group to discuss and write the planning document |
| Group met to define strengths, skills, and comfortable work areas. | #ID: N/A | 3:28 hrs | Completed | M | Every member of group defined their strenght and skills, the team decided to pair at least one person experienced with a tool with others to ensure efficiency and an opportunity for learnig. I am working with Prashaant on use case and prototype |
| Set up git branch for personal logging. | #ID: N/A | 27 mins | Completed | S | Set up the personal loggings and git branch, clockify report to ensure smooth futute loggings and time input documentation |


### Progress Update (Since last reporting date)
* **Total Tasks Completed:** 5
* **Work In Progress (WIPs):** Creating Use case diagram and prototype for the project.

### Cycle Goal Review (Retrospective)
* **What went well:** The group successfully met to define our strengths and skills, which helped identify the areas each member is comfortable working in. We also successfully finalized the planning document.
* **What was done:** We established our repository workflow by creating a dev branch, setting up a PR template, and defining strict merge approval rules. We also outlined UI preferences and discussed constraints for exam generation, such as tracking and randomized keys.
* **What didn't go well:** Access to the peer evaluation was denied, and dashboard pdf example.
* **Process Retrospective:** The technical foundation is being established through discussions about Docker image reuse, performance constraints, and fuzz testing.

### Next Cycle Goals (Personal plan for next week)
* Create system testing using GitHub actions.
* Work on the project video, GitHub repository documentation, and diagrams.
* Develop the dashboard and maintain the two required logs on the doc branches.

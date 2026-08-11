# Weekly Team Log

**Project:** 499-capstone-team6

# Weekly Team Log

**Project:** 499-capstone-team6

---

## Date Range

August 4th, 2026 - August 9th, 2026

---

## Testing Reports

[Backend Testing Report](./Testing_Report/backend-ci-summary1.md)

[Frontend Testing Report](./Testing_Report/frontend-ci-summary1.md)

---

## Features in the Project Plan Cycle

This final development cycle focused on completing the remaining Functional Requirement and User Requirement gaps, stabilizing the integrated application, resolving final security and privacy concerns, improving instructor workflows, completing manual grading and analytics functionality, strengthening performance and scalability, and preparing the project for final submission and presentation. Development increasingly shifted from isolated feature implementation toward application-wide regression testing, pull-request review, documentation verification, and final delivery preparation.

| Team Work Area                                          | Main Contributor / Owner | Focus During This Cycle                                                                                                                                                                                     |
| ------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Analysis & Visualization                                | Khushi Lakshmi Kishan    | Analysis workflow redesign, Course Analytics navigation, Student Reports integration, course-performance visualization, PDF export, Course Offering automation, regression testing, and final documentation |
| Workflow Verification, Permissions & Integration        | Gabriel Sofekun          | Simplified exam workflow, granular TA permissions, collaborator workflows, export fixes, privacy/security review, course-offering verification, and end-to-end regression testing                           |
| Question Bank & Written-Question Workflows              | Kohei Sawabe             | Respondus feedback/points, multi-format import, printable Question Bank export, duplicate detection, manual grading for written questions, validation fixes, and extensive PR review                        |
| Student Reporting, Privacy & Final Verification         | Ishaan Singh Yadav       | Student Reports workflow, analytics PDF export, privacy/anonymization requirements, Courses Dashboard improvements, final report evidence, architecture/DFD verification, and regression testing            |
| Instructor Workspace, Performance & Scalability         | Prashaant Mudgala        | Exam workflow redesign, theme system, course-scoped Question Banks, worker scalability, performance hardening, exports redesign, codebase health, navigation, and final UI polish                           |
| Administration, Authentication & Remaining Requirements | Thanmay Gopal            | Admin audit functionality, password-reset security, collaborator history, course-code validation, demo data, final PR reviews, and final delivery preparation                                               |

---

## Remaining Work / Next Steps

With the primary implementation work completed, the remaining work centers on final presentation delivery, outstanding pull-request verification, repository cleanup, final regression testing, and resolving the small number of changes still under review.

| Area                               | Remaining Work                                                                                                                    | Assigned To                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Final presentation                 | Rehearse the final presentation, refine timing and team handoffs, and complete the final project demonstration                    | All members                     |
| Final regression testing           | Perform final end-to-end verification against the latest `dev` branch and confirm release readiness                               | All members                     |
| Course Offering rules              | Complete final verification of PR #698 after requested duplication, selection, and course-scoping corrections                     | Gabriel Sofekun / Thanmay Gopal |
| Demo data & course validation      | Complete review and integration of PR #690 covering demo seed data, course-code validation, and multi-account demonstration flows | Thanmay Gopal                   |
| Instructor workspace               | Finish the Course Offering dropdown / Other Offerings workflow and remaining Exports import-page work                             | Prashaant Mudgala               |
| Documentation & repository cleanup | Complete any remaining documentation, testing-report, diagram, repository, and handover corrections                               | All members                     |
| Final delivery                     | Complete presentation preparation and address any final issues discovered after submission verification                           | All members                     |

---

## Times for Team / Individual

| Team Member           | Logged Hours |
| --------------------- | -----------: |
| Gabriel Sofekun       |     46:15:00 |
| Ishaan Singh Yadav    |     40:39:00 |
| Kohei Sawabe          |     39:53:07 |
| Prashaant Mudgala     |    ~76:08:24 |
| Khushi Lakshmi Kishan |     35:25:28 |
| Thanmay Gopal         |     26:00:32 |

---

## Completed Tasks

| Task / PR                      | Description                                                                                                                                                                                                                                     | Completed By          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Issue #633 / PR #664           | Implemented automatic sequential Course Offering section generation, backend concurrency protection, generated-section preview, read-only creation behavior, and regression tests                                                               | Khushi Lakshmi Kishan |
| Issue #624 / PR #667           | Redesigned the Analysis workflow into a consolidated dashboard, added direct Course Analytics → Exam Analysis navigation, embedded Student Reports, improved breadcrumbs, updated PDF export, and preserved filtering and asynchronous behavior | Khushi Lakshmi Kishan |
| Analytics regression testing   | Updated analysis, chart, dashboard, Student Report, navigation, and export tests and completed the full frontend regression suite with 76 test files and 1,316 tests passing                                                                    | Khushi Lakshmi Kishan |
| Simplified exam workflow       | Refined exam metadata, generation configuration, preview/finalization flow, question selection, and validation while preserving the complete instructor workflow                                                                                | Gabriel Sofekun       |
| PR #613                        | Implemented granular TA offering permissions across exams, variants, rosters, results, reports, and analytics while preserving instructor-only operations                                                                                       | Gabriel Sofekun       |
| PR #660 / PR #671              | Improved exam export, answer-key behavior, multi-question-bank linking, exam selection, and related frontend workflows                                                                                                                          | Gabriel Sofekun       |
| PR #696                        | Completed owner-managed collaborator invitation, activation, add/remove behavior, authorization hardening, and account-creation handling                                                                                                        | Gabriel Sofekun       |
| PR #697                        | Enforced read-only TA behavior in Course and Exam interfaces and improved resource-access guidance                                                                                                                                              | Gabriel Sofekun       |
| Security/privacy reviews       | Reviewed legal-notice acceptance, privacy/retention controls, authorization, API bypass risks, persistence, anonymization, and post-scrub behavior across PRs #673 and #695                                                                     | Gabriel Sofekun       |
| Issue #519 / PR #625           | Carried Respondus feedback and points through parsing, schemas, Question Bank workflows, exports, reports, and exam mark calculation                                                                                                            | Kohei Sawabe          |
| Issue #574 / PR #594           | Completed AIKEN, Blackboard, and Respondus import support for existing Question Banks and resolved final integration conflicts                                                                                                                  | Kohei Sawabe          |
| Issue #632 / PR #647           | Added printable PDF/DOCX Question Bank export for all question types with separate answer keys and hardened special-character handling                                                                                                          | Kohei Sawabe          |
| Issue #630 / PR #655           | Removed exam-export blank pages, removed random seeds from parameter history, corrected timestamp handling, and resolved migration/test issues                                                                                                  | Kohei Sawabe          |
| Issue #658 / PR #662           | Added site footer attribution, MIT licence and repository links, team-member links, and corrected Question Bank scrolling behavior                                                                                                              | Kohei Sawabe          |
| Issue #663 / PR #670           | Unified CSV Question Bank importing, added duplicate warnings and selective exclusion, and improved partial-import behavior                                                                                                                     | Kohei Sawabe          |
| Issue #674 / PR #680           | Improved exam-title validation with precise inline error reporting and shared frontend/backend validation behavior                                                                                                                              | Kohei Sawabe          |
| Issue #681 / PR #700           | Implemented manual grading for Short Answer and Cloze questions, including written-response printing, grading history, statistics integration, and granular TA grading permission                                                               | Kohei Sawabe          |
| Issue #634 / PR #635           | Improved the Courses Dashboard and instructor workspace navigation                                                                                                                                                                              | Ishaan Singh Yadav    |
| Issue #638 / PR #645           | Completed major Student Reports workflow improvements, embedded reporting behavior, labels, export previews, and frontend testing                                                                                                               | Ishaan Singh Yadav    |
| Analytics PDF export           | Developed and manually verified improved analytics PDF export behavior for final reporting workflows                                                                                                                                            | Ishaan Singh Yadav    |
| FR12.1 / PR #695               | Implemented and verified privacy, anonymization, retention, and student-data handling requirements                                                                                                                                              | Ishaan Singh Yadav    |
| Final report evidence          | Collected architecture, testing, UX, database, requirements, implementation, UML, DFD, and use-case evidence from the final application                                                                                                         | Ishaan Singh Yadav    |
| Dark/grey theme system         | Implemented dark and grey themes, consolidated design tokens, fixed contrast and accessibility issues, and expanded theme coverage to authentication and instructor workflows                                                                   | Prashaant Mudgala     |
| Course-scoped Question Banks   | Removed offering-specific Question Bank assignment and refactored question pools to operate at the course level across backend and frontend workflows                                                                                           | Prashaant Mudgala     |
| Exam workflow redesign         | Consolidated draft actions, introduced autosaving, improved finalization and status controls, refined question management, and routed variant generation through the worker                                                                     | Prashaant Mudgala     |
| Performance & hardening        | Added CSV upload limits, batching, concurrent worker draining, asynchronous document rendering, analytics caching, pagination, N+1 fixes, linting, and CI coverage protections                                                                  | Prashaant Mudgala     |
| PR #682                        | Completed a codebase-health audit covering migrations, JWT configuration, frontend bundle size, unused components/assets, memoization, code splitting, and regression testing                                                                   | Prashaant Mudgala     |
| PR #683                        | Added production worker lease/retry behavior and scalability improvements for asynchronous processing                                                                                                                                           | Prashaant Mudgala     |
| Generate67 rebrand & UI polish | Updated application branding, editable exam instructions, preview behavior, export workflows, accessibility, and final instructor-interface polish                                                                                              | Prashaant Mudgala     |
| FR3.5 / PR #587                | Completed the lettered Short Answer and Cloze question-authoring interface                                                                                                                                                                      | Thanmay Gopal         |
| FR1.4 / PR #588                | Added administrator audit-log pagination and filtering behavior beyond the previous result limit                                                                                                                                                | Thanmay Gopal         |
| UR2.20 / PR #589               | Added collaborator membership history to the Courses Dashboard                                                                                                                                                                                  | Thanmay Gopal         |
| PR #643 / PR #644              | Completed administrator Overview improvements, live usage statistics, and Audit Log filtering by actor, result, and time                                                                                                                        | Thanmay Gopal         |
| PR #646                        | Hardened password-reset handling so OTP values are not exposed through URLs and added cross-account OTP and security regression tests                                                                                                           | Thanmay Gopal         |
| MIT licence / PR #642          | Added the project's selected MIT licence to the repository                                                                                                                                                                                      | Thanmay Gopal         |
| Final project deliverables     | Completed major Final Design and Analysis Report work, presentation preparation, video preparation, requirements verification, and final system documentation                                                                                   | All members           |
| Pull-request reviews           | Performed extensive cross-team reviews and re-reviews against current `dev`, including automated tests, Docker verification, browser/API testing, security review, migration review, and regression analysis                                    | All members           |

---

## In Progress Tasks / To Do

| Area                               | Description                                                                                                                                                               | Assigned To                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Course Offering rules / PR #698    | Re-verify archived-source duplication, same-course target enforcement, manual offering selection, stale offering context, unarchive behavior, and final requested changes | Gabriel Sofekun / Thanmay Gopal |
| Demo seed & course codes / PR #690 | Complete review and integration of idempotent demo data, shared course-code validation, TA demo membership, and multi-account demonstration helpers                       | Thanmay Gopal                   |
| Course Offering dashboard          | Finish Course Offering dropdown behavior and the Other Offerings dashboard section                                                                                        | Prashaant Mudgala               |
| Exports workflow                   | Complete remaining import-page work associated with the redesigned Exports workspace                                                                                      | Prashaant Mudgala               |
| Final regression testing           | Perform final application-wide checks across Courses, Offerings, Question Banks, Exams, Variants, Results, Analytics, Reports, permissions, and retention workflows       | All members                     |
| Final presentation                 | Rehearse presentation timing, speaking transitions, demonstrations, and final project narrative                                                                           | All members                     |
| Repository & documentation cleanup | Complete remaining documentation, testing evidence, repository cleanup, and final handover preparation                                                                    | All members                     |

---

## Test Report / Testing Status

This cycle involved extensive application-wide verification as the project transitioned from feature development into final stabilization and release preparation. Testing combined focused automated suites, complete regression runs, CI/build verification, Docker-based integration testing, browser/API checks, security review, manual workflow testing, and final requirements verification.

| Area                            | Evidence                                                                                                                                                                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Analysis & Visualization        | Completed navigation, dashboard, Student Report embedding, variant filtering, course-performance, PDF export, responsive-layout, and asynchronous-request testing; full frontend suite completed with 76/76 files and 1,316/1,316 tests passing |
| Course Offering automation      | Tested sequential section generation, archived-section preservation, concurrency protection, generated-section preview, read-only creation behavior, stale-request handling, and Course Dashboard integration                                   |
| Question Bank workflows         | Verified AIKEN/Blackboard/Respondus imports, feedback/points round-trip behavior, printable PDF/DOCX exports, duplicate warnings, selective import, history, question validation, and written-question workflows                                |
| Manual grading                  | Tested Short Answer and Cloze exam eligibility, printed responses, result upload handling, manual grading, partial marks, regrading history, analytics/statistics behavior, and TA grading permissions                                          |
| Student Reports                 | Performed focused frontend/backend testing for report labels, embedded workflows, export previews, offering context, PDF behavior, and report calculations                                                                                      |
| Privacy & retention             | Verified anonymization, retention locking, fail-closed eligibility, scrubbed roster/report/export behavior, duplicate identity handling, and post-scrub enrollment scenarios                                                                    |
| Security & authorization        | Reviewed password reset, OTP handling, legal-notice enforcement, collaborator authorization, TA scoped access, answer-key exposure, cross-course behavior, and API authorization paths                                                          |
| Worker & scalability            | Tested worker execution, job queuing, SKIP LOCKED draining, job leases/retries, caching, batching, CSV limits, asynchronous document rendering, and failure recovery                                                                            |
| Admin functionality             | Verified audit-log pagination, filtering, live usage statistics, account-management behavior, admin navigation, and related database/index changes                                                                                              |
| UI & accessibility              | Verified theme contrast, keyboard behavior, semantic links, breadcrumb consistency, responsive dashboard behavior, scrolling, navigation, and final Generate67 interface polish                                                                 |
| Pull-request verification       | Reviews consistently compared exact PR heads against current `dev` and combined diff inspection with focused tests, full regression suites, Docker/API/browser testing, CI verification, and manual workflow checks                             |
| Final requirements verification | Re-checked implemented User Requirements and Functional Requirements against the final application and collected supporting evidence for the Final Design and Analysis Report                                                                   |

---

## Overview

This final development cycle represented the transition from active feature development into full-system stabilization, requirements closure, final verification, and project delivery. While several substantial features were still completed, the team's work increasingly focused on integrating those features safely into the rapidly changing `dev` branch, identifying regressions through cross-team review, validating the final application against requirements, and preparing the system and documentation for final submission.

Khushi completed the remaining Course Offering and Analysis and Visualization work. The Course Offering workflow was changed so section identifiers are generated automatically by the backend using sequential three-digit values while preserving historical sections and preventing concurrent requests from generating duplicates. After the original branch became difficult to reconcile with the rapidly changing `dev` branch, the implementation was rebuilt cleanly and merged through PR #664. She also completed PR #667, redesigning Exam Analysis into a consolidated dashboard and connecting Course Analytics directly to exam-level analysis. Student Reports were embedded into the Analysis workspace, course-performance visualization and PDF export were preserved, navigation was simplified, and the complete frontend regression suite passed with 1,316 tests.

Gabriel concentrated on application-wide workflow refinement, authorization, collaboration, and final integration verification. His implementation work included the simplified exam workflow, granular TA offering permissions, export and Question Bank corrections, collaborator invitation and activation workflows, and read-only TA interface behavior. His review work also identified significant security, privacy, and workflow issues involving legal-notice enforcement, retention and anonymization, cross-course duplication, archived offerings, and automatic offering selection. Reviews combined automated tests with manual browser, API, and Docker verification to identify behavior that was not always visible from the code diff alone.

Kohei completed the remaining Question Bank and written-question feature set. Respondus feedback and point values were carried throughout the complete question lifecycle, existing-bank imports were expanded and stabilized, printable Question Bank PDF/DOCX export was added, and duplicate detection with selective import was implemented. He also completed manual grading support for Short Answer and Cloze questions, extending these question types through exam generation, printing, results upload, grading, statistics, regrading history, and TA permissions. In addition to his own implementations, he performed extensive teammate PR review and repeatedly identified integration issues through hands-on application testing.

Ishaan focused on Student Reports, privacy, analytics export, final verification, and project documentation. He completed major Student Reports workflow improvements, including embedded report behavior and export previews, developed and manually verified Analytics PDF export improvements, and implemented privacy/anonymization requirements through PR #695. He also performed repeated PR-head, regression-suite, CI, production-build, and manual verification. During the final days, a significant portion of his work shifted toward collecting implementation evidence and ensuring that the Final Design and Analysis Report's architecture, UML, DFD, use-case, UX, testing, and requirements material accurately reflected the completed application.

Prashaant completed a broad instructor-workspace, performance, and codebase-hardening cycle. His work included a dark/grey theme system and design-token cleanup, administrator and security improvements, course-scoped Question Banks, a substantial exam workflow redesign, asynchronous worker-based variant generation, performance improvements, and a redesigned export experience. He also completed a formal codebase-health audit and production worker-scalability improvements involving job leases, retries, concurrent draining, batching, caching, code splitting, and CI protections. The cycle also included extensive UI polish, accessibility improvements, editable exam instructions, final Generate67 branding, and a large volume of teammate PR review.

Thanmay completed several remaining administrator, authentication, collaboration, validation, and demonstration requirements. His merged work included lettered Short Answer/Cloze authoring, audit-log pagination, collaborator history, administrator Overview and Audit Log improvements, password-reset security hardening, and repository licensing. During the final day he also worked on demo seed data, shared course-code validation, multi-account demonstration flows, and final review of Course Offering and manual-grading changes. His review work continued to focus on authorization boundaries, migration safety, denial paths, worker behavior, and merge readiness against the latest `dev` state.

Across the team, pull-request review became a major part of final-cycle development. Members routinely checked exact branch heads against the latest `dev`, ran focused and full automated suites, performed Docker and browser/API verification, and re-reviewed changes after fixes. This process identified several issues that were not apparent through isolated unit tests, including stale analytics data, worker failures, offering substitution, question-number drift, cross-course duplication, authorization gaps, migration collisions, and privacy edge cases.

By the end of the cycle, the major project functionality and assigned requirement areas were substantially complete. The team's focus had shifted almost entirely toward regression prevention, final documentation, presentation rehearsal, repository cleanup, and verification of the few remaining pull requests. The final development period reinforced the importance of short-lived branches, current-`dev` verification, cross-feature regression testing, and keeping implementation documentation synchronized with a system that continued evolving until the final stages of the project.

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-11.png)

---

## Date Range

July 31st, 2026 - August 3rd, 2026

---

## Testing Reports

[Backend Testing Report](./Testing_Report/backend-ci-summary.md)

[Frontend Testing Report](./Testing_Report/frontend-ci-summary.md)

---

## Features in the Project Plan Cycle

Following the completion of Peer Testing Event 2 and the majority of Feature Set 2 implementation, this short cycle focused on final project presentation preparation, completing the remaining Functional Requirement and User Requirement gaps, addressing final review feedback, stabilizing the redesigned instructor workspace, and preparing the application for the final demonstration and submission.

| Team Work Area | Main Contributor / Owner | Focus During This Cycle |
|---|---|---|
| Analysis & Visualization | Khushi Lakshmi Kishan | Historical performance analysis, frontend analytics integration, presentation preparation, and dashboard review |
| Workflow Verification & Testing | Gabriel Sofekun | Load testing, concurrent-user validation, workflow planning, teammate PR review, presentation preparation, and TA/scoped-access analysis |
| Question Bank & Import Workflows | Kohei Sawabe | Question-bank history, import workflow expansion, coverage history, UI improvements, and parser integration |
| Student Reporting & Requirements Verification | Ishaan Singh Yadav | Frontend fixes, Testing Report updates, requirements verification, pull-request reviews, and final documentation |
| Results Workflow & Remaining Requirements | Thanmay Gopal | Remaining Functional Requirement implementation, audit history improvements, collaborator history, and review support |
| Instructor Workspace & Navigation | Prashaant Mudgala | Instructor dashboard redesign, navigation improvements, usability fixes, authentication cleanup, and workflow polish |

---

## Remaining Work / Next Steps

As the project approaches final submission, the remaining work centers on completing the last implementation gaps, resolving outstanding review comments, final regression testing, presentation rehearsal, and preparing the final release.

| Area | Remaining Work | Assigned To |
|---|---|---|
| Historical performance analysis | Complete frontend integration, finalize workflow access, and finish remaining review feedback | Khushi Lakshmi Kishan |
| Workflow validation & performance | Continue concurrent-user validation, finalize workflow planning, complete TA/scoped-access review, and support final integration testing | Gabriel Sofekun |
| Question bank | Merge remaining Question Bank History and import enhancements, resolve merge conflicts, and complete peer-testing UI feedback | Kohei Sawabe |
| Requirements verification | Complete remaining frontend fixes, re-test partially implemented requirements, update Testing Report evidence, and finalize project documentation | Ishaan Singh Yadav |
| Instructor workspace | Merge dashboard redesign, complete remaining UI polish, and address remaining bug backlog | Prashaant Mudgala |
| Remaining Functional Requirements | Rebase and complete remaining FR implementation pull requests after dashboard integration | Thanmay Gopal |
| Final regression testing & release | Complete end-to-end testing, presentation rehearsal, documentation updates, and final submission preparation | All members |

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Gabriel Sofekun | 14:00:00 |
| Ishaan Singh Yadav | 07:18:00 |
| Kohei Sawabe | 09:57:47 |
| Prashaant Mudgala | 10:21:00 |
| Khushi Lakshmi Kishan | 06:23:49 |
| Thanmay Gopal | 10:25:04 |

---

## Completed Tasks

| Task / PR | Description | Completed By |
|---|---|---|
| Final presentation preparation | Prepared and refined presentation structure, instructor workflow slides, technical challenges, lessons learned, and coordinated presentation content across the team | Khushi Lakshmi Kishan |
| Historical performance analysis | Continued integrating course-level performance analysis into the frontend, reviewed workflow integration, and investigated handling of exams without processed results | Khushi Lakshmi Kishan |
| Frontend fixes & Testing Report | Continued frontend usability fixes identified during peer testing, updated the Testing Report, verified remaining requirements, and prepared final project documentation | Ishaan Singh Yadav |
| PR reviews | Reviewed PRs #584, #587, #588, and #589, requested changes where needed, re-verified fixes, and approved completed implementations after focused testing, full test suites, and production-build verification | Ishaan Singh Yadav |
| Workflow validation & presentation | Collaborated on the final presentation, analyzed peer-testing results, planned the simplified instructor workflow, and reviewed teammate integration work | Gabriel Sofekun |
| Performance & load testing | Conducted Grafana k6 load-testing analysis, evaluated authenticated-user performance under concurrent workloads, reviewed TA/scoped-access requirements, and planned additional workflow validation | Gabriel Sofekun |
| Issue #571 / PR #584 | Completed detailed question coverage history showing where questions have been used across exams | Kohei Sawabe |
| Issue #573 / PR #597 | Implemented Question Bank History with transactional audit records, history endpoint, frontend history modal, and shared-bank history visibility | Kohei Sawabe |
| Issue #574 / PR #594 | Expanded question import into existing banks to support AIKEN, Blackboard, and Respondus formats with shared preview workflows and UI redesign | Kohei Sawabe |
| PR #570 review | Reviewed and approved the redesigned instructor workspace after verifying routing, navigation, and workflow behaviour | Kohei Sawabe |
| Instructor dashboard redesign | Continued the instructor workspace redesign with breadcrumb improvements, navigation cleanup, resizable workspace, QuestionForm restoration, authentication fixes, and route compatibility improvements | Prashaant Mudgala |
| Authentication & routing fixes | Removed token exposure through export URLs, fixed cross-tab remember-me behaviour, restored semantic navigation links, and added redirect compatibility for legacy routes | Prashaant Mudgala |
| FR3.5 / PR #587 | Implemented lettered short-answer and cloze editing interface integrated with the redesigned instructor workspace | Thanmay Gopal |
| FR1.4 / PR #588 | Added pagination support for administrator audit logs to allow browsing complete audit history | Thanmay Gopal |
| UR2.20 / PR #589 | Implemented collaborator membership history within the redesigned Courses Dashboard | Thanmay Gopal |
| PR reviews | Reviewed and approved PR #570, PR #584, PR #579, teammate weekly logs, and verified integration after requested changes | Thanmay Gopal |
| Presentation preparation | Collaborated on the final presentation, reviewed slides for consistency, and coordinated demonstration planning | All members |

---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| Historical performance analysis | Complete frontend integration, workflow navigation, visualization, and regression tests | Khushi Lakshmi Kishan |
| Frontend fixes & requirements verification | Complete remaining frontend fixes, re-test partially implemented requirements, update Testing Report evidence, and finalize project documentation | Ishaan Singh Yadav |
| Workflow validation & load testing | Continue concurrent-user validation, complete TA/scoped-access review, finalize simplified instructor workflow planning, and support integration testing | Gabriel Sofekun |
| Final presentation | Continue rehearsals, timing adjustments, and final slide refinements | All members |
| Question Bank History | Complete review and merge PR #597 | Kohei Sawabe |
| Existing-bank import | Resolve merge conflict and complete PR #594 | Kohei Sawabe |
| Instructor dashboard redesign | Complete remaining review feedback, UI polish, and merge into `dev` | Prashaant Mudgala |
| Remaining Functional Requirement PRs | Rebase PR #587, PR #588, and PR #589 after dashboard merge | Thanmay Gopal |
| Final regression testing | Continue validating backend/frontend workflows, requirements coverage, and release readiness | All members |

---

## Test Report / Testing Status

This short cycle emphasized validating the nearly completed system, reviewing remaining Functional Requirement implementations, rehearsing the final demonstration, and preparing the application for final submission.

| Area | Evidence |
|---|---|
| Historical analysis validation | Reviewed historical performance workflow integration, endpoint connectivity, visualization behaviour, and handling of exams without processed results |
| Question bank testing | Added regression tests for Question Bank History, transactional rollback, import workflows, parser integration, and shared-bank visibility |
| Instructor workspace testing | Verified routing compatibility, breadcrumb navigation, authentication behaviour, QuestionForm functionality, and focused frontend regression tests |
| Requirements verification | Updated the Testing Report, re-tested partially implemented requirements, verified frontend fixes, and validated implementation through focused tests, full test suites, and production builds |
| Workflow & performance validation | Reviewed teammate pull requests, analyzed concurrent-user load-testing results, evaluated authenticated-user performance, and continued workflow and scoped-access validation |
| Pull-request verification | Reviewed implementation correctness, regression impact, mergeability, focused backend/frontend tests, and requested review changes where necessary |
| Presentation & workflow verification | Reviewed instructor workflows, final demonstration sequence, application usability, and outstanding Functional Requirement gaps before final submission |

---

## Overview

This short cycle focused primarily on preparing the project for its final presentation and submission while addressing the remaining Functional Requirement gaps identified during the final requirements review. Rather than introducing major new functionality, the team's effort centered on polishing existing workflows, completing outstanding implementation work, reviewing remaining pull requests, validating application behaviour, and preparing a cohesive demonstration of the finished system.

Khushi concentrated on preparing the final project presentation while continuing work on the remaining Analysis and Visualization functionality. She refined the presentation narrative, coordinated slide content across the team, documented technical challenges and lessons learned, and continued integrating historical course-performance analysis into the instructor-facing analytics dashboard. She also reviewed the remaining frontend analysis workflow, including handling exams without processed results to prevent misleading historical performance trends.

Ishaan concentrated on completing the remaining frontend corrections while verifying the project against the outstanding User Requirements and Functional Requirements. He updated the Testing Report, re-evaluated partially implemented requirements, and performed focused testing, full backend/frontend test-suite verification, and production-build validation. He also reviewed PRs #584, #587, #588, and #589, requesting additional changes where necessary, verifying the corrected implementations, and helping prepare the project's final testing evidence and documentation.

Gabriel focused on final integration quality, workflow validation, and project readiness. He reviewed teammate pull requests, analyzed concurrent-user behaviour through Grafana k6 load-testing results, compared authenticated-user performance under multiple virtual-user loads, and continued planning the simplified instructor workflow spanning course offerings through analytics. He also reviewed scoped-access requirements for teaching assistants, collaborated on the team's final presentation, and analyzed peer-testing observations to support the final demonstration and overall system validation.

Kohei focused on completing the remaining Question Bank functionality identified during the final requirements review. He finished detailed question coverage history, implemented comprehensive Question Bank History with transactional audit records and frontend history views, expanded importing into existing question banks to support AIKEN, Blackboard, and Respondus formats, and continued refining the Question Bank user interface. He also reviewed and approved the redesigned instructor workspace after validating navigation and workflow behaviour.

Prashaant continued refining the redesigned instructor workspace through a large self-review improvement cycle. His work restored semantic navigation links, reorganized the dashboard layout, introduced a resizable workspace, improved breadcrumb consistency, restored QuestionForm functionality, corrected authentication and routing issues, eliminated token exposure during exports, and strengthened session handling across browser tabs. These improvements significantly polished the instructor experience while maintaining compatibility with existing workflows.

Thanmay focused on implementing several remaining Functional Requirement gaps discovered during final verification. He completed the lettered short-answer and cloze editing interface, added administrator audit-log pagination, implemented collaborator membership history within the Courses Dashboard, reviewed multiple teammate pull requests, and validated integration after the redesigned workspace changes. Local end-to-end testing was also performed to verify that the remaining Functional Requirement implementations behaved correctly alongside the new instructor dashboard.

As development neared completion, the team's priorities shifted almost entirely toward integration quality, presentation readiness, regression prevention, and final verification. Considerable effort was spent reviewing outstanding pull requests, validating workflow behaviour, rehearsing the final demonstration, confirming Functional Requirement coverage, and preparing the project for successful final submission.

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-10.png)

---

## Date Range

July 24th, 2026 - July 30th, 2026

---

## Testing Reports

[Backend Testing Report](./Testing_Report/backend-ci-summary.pdf)

[Frontend Testing Report](./Testing_Report/frontend-ci-summary.pdf)

---

## Features in the Project Plan Cycle

This cycle focused on completing the remaining major Feature Set 2 implementations before and immediately after **Peer Testing Event 2 (July 28)**. The team completed the frontend Analysis and Visualization dashboard, finalized major Question Bank functionality, completed Student Reporting, finished remaining question-type work, stabilized OMR/result-import workflows, and continued extensive pull-request review, regression testing, and requirements verification. Following peer testing, the team's focus shifted toward tracing every remaining User Requirement and Functional Requirement, identifying implementation gaps, and addressing the issues discovered during testing and final system validation.

| Team Work Area | Main Contributor / Owner | Focus During This Cycle |
|---|---|---|
| Analysis & Visualization | Khushi Lakshmi Kishan | Frontend analytics dashboard, visualization integration, PDF export, frontend testing, and analysis workflow completion |
| Generated Variants & Integration | Gabriel Sofekun | OMR validation, frontend polish, review coordination, regression testing, and peer-testing support |
| Question Bank & Import Workflows | Kohei Sawabe | Question bank sharing, reuse, Respondus import, archive exports, UI improvements, and parser hardening |
| Student Reporting & Verification | Ishaan Singh Yadav | Student reporting completion, reporting exports, requirements verification, peer-testing follow-up, and frontend refinements |
| Results Import & Workflow Reliability | Thanmay Gopal | Question-type completion, exam coverage improvements, requirements validation, workflow stabilization, and analysis review |
| Exam Workflow & Navigation | Prashaant Mudgala | Continued exam workflow improvements, navigation work, review feedback, and integration support *(individual log pending)* |

---

## Remaining Work / Next Steps

Following **Peer Testing Event 2**, the team's priority shifted from implementing large new features to validating every remaining project requirement, fixing issues identified during testing, improving usability, and preparing the application for final submission.

| Area | Remaining Work | Assigned To |
|---|---|---|
| Analysis dashboard | Address remaining review feedback, polish analysis workflows, and finalize dashboard integration | Khushi Lakshmi Kishan |
| Generated variants & OMR | Continue regression testing, workflow validation, and peer-testing issue resolution | Gabriel Sofekun |
| Question bank | Complete remaining question-bank requirement gaps, history, coverage details, and manual question workflows | Kohei Sawabe |
| Student reporting | Finish remaining reporting refinements, complete verification of partial requirements, and address peer-testing findings | Ishaan Singh Yadav |
| Exam workflow & navigation | Continue workflow refinements, navigation improvements, and peer-testing fixes *(pending updated individual report)* | Prashaant Mudgala |
| Results workflow | Continue workflow stabilization, UI refinements, and requirement-gap implementation | Thanmay Gopal |
| Requirements verification & regression testing | Verify all remaining User Requirements and Functional Requirements, resolve peer-testing issues, and prepare final release | All members |

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Gabriel Sofekun | 25:00:00 |
| Ishaan Singh Yadav | 24:17:00 |
| Kohei Sawabe | 29:11:27 |
| Prashaant Mudgala | *(Individual Clockify report pending)* |
| Khushi Lakshmi Kishan | 30:32:47 |
| Thanmay Gopal | 20:02:10 |

---

## Completed Tasks

| Task / PR | Description | Completed By |
|---|---|---|
| Issue #513 / PR #562 | Completed the frontend Analysis and Visualization dashboard including analysis overview cards, score visualizations, question statistics, variant filtering, similarity analysis, PDF export, workflow integration, and frontend testing | Khushi Lakshmi Kishan |
| PR reviews | Continued reviewing teammate pull requests, validating CI, identifying blocking issues, and supporting final Feature Set 2 integration | Khushi Lakshmi Kishan |
| OMR workflow validation | Continued validating results-import workflows, multiple-answer handling, frontend polish, regression testing, and coordinated peer-testing preparation | Gabriel Sofekun |
| Peer Testing Event 2 support | Participated in group testing, usability observation, requirements discussion, and post-testing integration planning | Gabriel Sofekun |
| Issue #500 / PR #541 | Implemented question-bank export for archiving across AIKEN, Blackboard, Respondus, CSV, DOCX, and RTF with bulk export support and parser improvements | Kohei Sawabe |
| Issue #501 / PR #545 | Added instructor question-bank sharing with permission management, shared-bank discovery, delegated share management, and frontend sharing workflows | Kohei Sawabe |
| Issue #502 / PR #543 | Implemented reusable question-bank duplication across courses with permission-aware copying and workflow improvements | Kohei Sawabe |
| Issue #505 / PR #539 | Completed Respondus question-bank import with automatic format detection, parser improvements, and regression testing | Kohei Sawabe |
| Issue #563 / PR #566 | Improved the Question Bank user interface after integration and peer testing to simplify the overall workflow | Kohei Sawabe |
| Student Reporting | Completed Student-Level Reporting workflows, reporting dashboards, anonymized exports, reporting verification, and reporting pull-request stack (#534–#538) | Ishaan Singh Yadav |
| Issue #576 / PR #579 | Improved Student Reports cohort score-distribution visualization and reporting usability after peer-testing feedback | Ishaan Singh Yadav |
| Issue #503 / PR #556 | Implemented exam coverage frequency for question-bank questions with live coverage counts and workflow improvements | Thanmay Gopal |
| Issue #512 / PR #557 | Completed short-answer and cloze question support with backend/frontend integration and testing | Thanmay Gopal |
| PR #559 | Reviewed, validated, and helped finalize OMR results-import validation improvements | Thanmay Gopal |
| PR #561 | Reviewed and finalized frontend validation and export-icon improvements | Thanmay Gopal |

---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| Analysis dashboard polish | Address remaining review comments and finalize frontend analysis workflows | Khushi Lakshmi Kishan |
| Peer-testing follow-up | Continue validating OMR workflows, regression testing, and addressing usability issues | Gabriel Sofekun |
| Remaining Question Bank requirements | Coverage details, edit history, manual question workflows, and remaining requirement gaps | Kohei Sawabe |
| Requirements verification | Continue validating partial requirements and updating Testing Report evidence | Ishaan Singh Yadav |
| Exam workflow refinements | Continue navigation improvements and remaining workflow polish *(pending updated individual report)* | Prashaant Mudgala |
| Workflow stabilization | Continue addressing remaining requirement gaps identified after peer testing | Thanmay Gopal |
| Final regression testing | Continue backend/frontend testing, workflow verification, CI validation, and release readiness | All members |

---

## Test Report / Testing Status

This cycle emphasized preparing the system for **Peer Testing Event 2** and then validating the implementation against the complete set of project requirements after testing. Significant effort was spent on regression testing, workflow verification, CI validation, manual testing, and reviewing remaining User Requirement and Functional Requirement gaps.

| Area | Evidence |
|---|---|
| Analysis testing | Verified frontend dashboard integration, visualization rendering, PDF export, analysis filtering, and frontend workflow testing |
| Question bank testing | Added parser validation, sharing tests, export verification, reusable-bank workflows, Respondus import validation, and UI regression testing |
| Student reporting verification | Verified reporting dashboards, anonymized exports, CSV/PDF exports, production builds, and complete reporting workflows |
| Workflow regression testing | Verified backend/frontend test suites, production builds, CI status, mergeability, Docker verification, and current-dev integration |
| Requirements verification | Compared completed implementation against User Requirements and Functional Requirements, identified remaining gaps, and created follow-up issues where required |
| Manual workflow verification | Conducted Peer Testing Event 2, verified instructor workflows, analytics, reporting, results import, question-bank workflows, exports, navigation, and overall application usability |

---

## Overview

This cycle centered on completing the remaining major Feature Set 2 implementations before **Peer Testing Event 2 on July 28**, followed by a shift toward validating the system against every project requirement and addressing issues identified during testing.

Khushi completed the frontend implementation of the Analysis and Visualization feature through Pull Request #562, integrating the analytics backend completed in the previous cycle into a complete instructor-facing dashboard. The implementation introduced overview statistics, interactive charts, question-level analysis, variant filtering, similarity visualizations, PDF export, loading and empty states, frontend testing, and integration with the redesigned exam workflow. She also continued reviewing teammate pull requests and helping identify blocking issues during the final integration phase.

Gabriel focused primarily on OMR workflow validation, frontend polish, regression testing, and teammate pull-request reviews. He participated extensively in Peer Testing Event 2, helped validate the integrated application, investigated workflow issues, and supported merge coordination as the project transitioned from feature implementation toward stabilization and final testing.

Kohei completed the remaining major Question Bank feature set, implementing reusable question banks, instructor sharing, Respondus import, archive export workflows, parser hardening, and post-integration UI improvements. He also continued detailed reviews across teammate pull requests and, after comparing the implemented system against the project requirements, identified remaining gaps and created follow-up implementation issues to address them.

Ishaan completed the Student Reporting feature through a series of stacked pull requests, finalizing reporting dashboards, anonymized exports, interactive reporting workflows, and verification of reporting calculations. Following Peer Testing Event 2, he updated the Testing Report, verified remaining project requirements, and implemented additional usability improvements based on testing feedback.

Thanmay completed the remaining work on exam coverage tracking and short-answer/cloze question support while continuing workflow stabilization through extensive pull-request review and requirements verification. He also reviewed analysis, OMR validation, and frontend usability changes to help ensure the integrated system remained stable before and after peer testing.

Prashaant continued supporting the exam workflow, navigation, and overall frontend integration while working on remaining workflow refinements. His detailed individual update was still pending at the time this team log was prepared, so the summary reflects confirmed team activities during the cycle.

Following Peer Testing Event 2, the team's priorities shifted significantly. Rather than beginning additional large features, the focus moved toward comparing the implemented system against every User Requirement and Functional Requirement, identifying remaining implementation gaps, addressing peer-testing feedback, improving usability, and preparing the application for final delivery through comprehensive regression testing and review.


---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-9.png)

---

## Date Range

July 21st, 2026 - July 23rd, 2026

---

## Testing Reports

[Backend Testing Report](./Testing_Report/backend-ci-summary.pdf)

[Frontend Testing Report](./Testing_Report/frontend-ci-summary.pdf)

---

## Features in the Project Plan Cycle

Following completion of the major instructor workflow redesigns, this cycle focused on implementing the remaining Feature Set 2 functionality, expanding analytics capabilities, completing exam workflow stabilization, strengthening question-bank import functionality, improving roster usability, refining generated-variant workflows, and preparing the application for the second peer testing event through extensive regression testing and pull-request review.

| Team Work Area | Main Contributor / Owner | Focus During This Cycle |
|---|---|---|
| Analysis & Visualization | Khushi Lakshmi Kishan | Backend analytics implementation, statistical analysis, cross-exam comparisons, analytics services, and integration testing |
| Generated Variants & Exam Lifecycle | Gabriel Sofekun | Variant editing, draft-copy persistence, exam completion workflow, exclusion handling, and generated-variant improvements |
| Question Bank Import & Student Roster | Kohei Sawabe | AIKEN/Blackboard import workflows, mandatory difficulty validation, roster usability improvements, and parser architecture |
| Exam Workflow Redesign & Lifecycle | Prashaant Mudgala | Exam Details completion, lifecycle redesign, bulk exam management, migration fixes, and workflow stabilization |
| Student Reporting & Requirements Verification | Ishaan Singh Yadav | Student-level reporting implementation, requirements validation, workflow verification, and release readiness |
| Results Import & Workflow Reliability | Thanmay Gopal | Continued Feature Set 2 implementation, results-import improvements, workflow stabilization, and project integration support |

---

## Remaining Work / Next Steps

With the second peer testing event approaching, the team shifted toward completing the remaining Feature Set 2 deliverables, resolving review feedback, performing final regression testing, and preparing the application for release.

| Area | Remaining Work | Assigned To |
|---|---|---|
| Analysis frontend | Complete frontend dashboards and visualizations using the new analytics APIs and address review feedback on PR #515 | Khushi Lakshmi Kishan |
| Generated variants | Finish end-to-end testing of edited draft copies, variant editing workflow, and remaining review feedback | Gabriel Sofekun |
| Question bank implementation | Complete Respondus import, remaining import formats, reusable/shared question-bank functionality, and export support | Kohei Sawabe |
| Student reporting | Complete roster integration, CSV/PDF exports, anonymized reporting, and remaining student-report workflows | Ishaan Singh Yadav |
| Exam workflow | Continue resolving bug backlog, support teammates, and complete remaining exam workflow refinements | Prashaant Mudgala |
| Results workflow | Continue Feature Set 2 implementation, workflow stabilization, and integration testing | Thanmay Gopal |
| PR review & regression testing | Continue reviewing teammate pull requests, validating CI, and preparing for Peer Testing Event #2 | All members |

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Gabriel Sofekun | 18:45:00 |
| Ishaan Singh Yadav | 10:22:46 |
| Kohei Sawabe | 14:21:11 |
| Prashaant Mudgala | *(See individual Clockify report)* |
| Khushi Lakshmi Kishan | 19:01:08 |
| Thanmay Gopal | 15:42:00 |

---

## Completed Tasks

| Task / PR | Description | Completed By |
|---|---|---|
| Issue #513 / PR #515 | Implemented backend Analysis and Visualization including exam summaries, score distributions, item statistics, variant summaries, similarity improvements, cross-exam comparisons, reusable analytics helpers, ownership validation, and comprehensive backend testing | Khushi Lakshmi Kishan |
| PR reviews | Continued reviewing teammate pull requests, verifying CI status, implementation correctness, requirement coverage, and participating in Feature Set 2 planning meetings | Khushi Lakshmi Kishan |
| Generated variant draft copies | Implemented editable draft-copy persistence, cloned edited questions and answers into independent draft records, improved reset behaviour, and stabilized generated-variant editing workflows | Gabriel Sofekun |
| Exam completion workflow | Improved excluded-question handling, finalization guidance, variant previews, answer-key consistency, regression testing, and reviewed AIKEN import implementation | Gabriel Sofekun |
| Issue #493 / PR #495 | Reworked Student Roster usability by introducing contextual validation, bulk student selection and deletion, improved CSV validation, and direct roster navigation | Kohei Sawabe |
| Issue #506 / PR #509 | Implemented AIKEN question-bank import with partial parsing, shared import workflow, skipped-question reporting, course-offering assignment, and review fixes | Kohei Sawabe |
| Issues #504 & #508 / PR #516 | Added Blackboard question-bank import, automatic format detection, mandatory question difficulty validation, database migration, and expanded automated testing | Kohei Sawabe |
| Requirements planning | Planned remaining Question Bank implementation work, created follow-up GitHub issues, and coordinated implementation with teammates | Kohei Sawabe |
| PR #479 | Completed and merged the redesigned Exam Details and Manage Exams workflow, resolving duplicate handling, autosave behaviour, question editing, and review feedback | Prashaant Mudgala |
| PR #494 | Refactored the Exam Details page into reusable components, improved autosave, drag-and-drop behaviour, question selection, and modal lifecycle management | Prashaant Mudgala |
| PR #497 | Redesigned exam parameter editing, simplified lifecycle management, removed the ongoing state, added zero-variant completion protection, and improved calendar validation | Prashaant Mudgala |
| PR #498 | Added bulk exam actions, multi-select workflows, context menus, export label fixes, migration improvements, concurrency protection, and regression tests | Prashaant Mudgala |
| PR #514 | Fixed excluded-question numbering so exam finalization and variant generation remain consistent after exclusions | Prashaant Mudgala |
| Student-Level Reporting | Began implementing backend and frontend student reporting workflows, report statistics, export support, anonymization, and added focused backend/frontend tests | Ishaan Singh Yadav |
| Requirements verification | Continued reviewing teammate pull requests, validating CI, verifying mergeability, testing current branch state, and coordinating remaining Feature Set 2 work | Ishaan Singh Yadav |

---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| Analysis frontend integration | Connect analytics endpoints to frontend dashboards and complete visualization workflows | Khushi Lakshmi Kishan |
| Generated variant workflow | Finish edited draft-copy workflow, address review feedback, and complete integration testing | Gabriel Sofekun |
| Question bank implementation | Complete Respondus import and remaining question-bank import, sharing, reuse, and export features | Kohei Sawabe |
| Student reporting | Finish roster integration, reporting pages, anonymized exports, and bulk reporting workflows | Ishaan Singh Yadav |
| Exam workflow cleanup | Continue resolving remaining bug backlog and supporting final workflow stabilization | Prashaant Mudgala |
| Results workflow | Continue Feature Set 2 implementation and workflow integration | Thanmay Gopal |
| Final regression testing | Continue validating teammate pull requests, workflow correctness, and release readiness | All members |

---

## Test Report / Testing Status

This cycle emphasized completing Feature Set 2 functionality while ensuring implementation quality through extensive regression testing, workflow verification, and CI validation before the second peer testing event.

| Area | Evidence |
|---|---|
| Backend analytics testing | Added unit, route, and real-database integration tests covering statistical calculations, score distributions, similarity analysis, filtering, ownership validation, and empty-result workflows |
| Question bank testing | Added parser validation, import regression tests, difficulty validation, database migration verification, and import workflow testing across AIKEN and Blackboard formats |
| Generated variant testing | Verified edited draft-copy persistence, exclusion workflows, exam completion behaviour, answer-key consistency, and focused regression suites |
| Student reporting verification | Added focused backend and frontend tests, verified reporting workflows, production builds, and current branch integration |
| Workflow regression testing | Verified full backend and frontend test suites, CI status, mergeability, production builds, and exact branch validation before approvals |
| Manual workflow verification | Question-bank imports, analytics, exam lifecycle, generated variants, student roster workflows, reporting, exports, and instructor workflows were manually validated before merge |

---

## Overview

This cycle focused on completing the remaining Feature Set 2 functionality while preparing the application for the second peer testing event. The team's effort shifted away from broad workflow redesign toward implementing the remaining project requirements, strengthening analytics, completing major exam-management improvements, expanding question-bank interoperability, and ensuring integration quality through extensive testing and pull-request review.

Khushi completed the backend implementation for Analysis and Visualization by expanding the original similarity-analysis feature into a comprehensive analytics system. The implementation now computes overall exam performance metrics, score distributions, item-level statistics, discrimination metrics, variant summaries, similarity analysis across generated variants, and course-level performance comparisons with filtering by section, term, year, and exam title. The work introduced reusable analytics services, ownership validation, stable empty-result handling, and comprehensive backend unit, route, and integration tests. Alongside implementation work, she continued reviewing teammate pull requests, verifying requirement coverage, and participating in Feature Set 2 planning.

Gabriel concentrated on strengthening the generated-variant workflow by preserving edited draft copies independently from finalized exams. He implemented cloning of edited questions and answer options, improved draft reset behaviour, strengthened exam completion guidance, ensured excluded questions remain outside generated variants and previews, and continued validating workflow consistency through focused regression testing. He also reviewed the AIKEN question-bank import implementation and supported integration as major Feature Set 2 work progressed.

Kohei focused on completing the remaining Question Bank implementation. He finished the Student Roster usability improvements before implementing instructor-facing AIKEN and Blackboard question-bank import workflows, including automatic format detection, partial import support, mandatory difficulty validation, parser improvements, database migrations, and comprehensive testing. He also planned the remaining Question Bank implementation by identifying outstanding Feature Set 2 requirements and creating follow-up implementation issues while continuing detailed reviews of major teammate pull requests.

Prashaant completed the large Exam Details and Manage Exams redesign carried over from the previous cycle and followed it with several substantial refinement pull requests. These improvements included component refactoring, autosave reliability, drag-and-drop workflow fixes, redesigned exam parameters, lifecycle simplification, bulk exam management, migration improvements, export fixes, concurrency protection, and corrections to excluded-question numbering so finalization and variant generation remain consistent. These changes significantly stabilized one of the largest instructor workflows before the next testing event.

Ishaan began implementing the Student-Level Reporting and Export feature while continuing project-wide requirements verification and pull-request review. His work established the initial reporting workflows, reporting statistics, export support, anonymized reporting, backend and frontend tests, and continued validating current implementation progress against the remaining project requirements. He also continued verifying CI status, branch correctness, workflow behaviour, and merge readiness across teammate pull requests.

Thanmay continued contributing toward Feature Set 2 implementation and workflow stabilization during this cycle. Although an updated individual log was not available, his assigned work remained focused on results-import improvements, workflow integration, regression testing, and supporting the team's final Feature Set 2 implementation efforts.

Throughout the cycle, the team maintained a strong emphasis on integration quality, regression prevention, and release readiness. Extensive pull-request reviews, backend and frontend testing, manual workflow verification, CI validation, and collaborative planning ensured that the remaining Feature Set 2 implementations integrated cleanly with the redesigned instructor workflows while preparing the project for the second peer testing event.

---

## Meeting Notes

### Meeting 1 — July 17, 2026
**Note Takers:** Gabriel Sofekun, Kohei Sawabe

**Agenda**
- Review current project status and plan remaining implementation work.

**Duration**
- 2:00 pm

**Attendance**
- Ishaan Singh Yadav
- Gabriel Sofekun
- Khushi Lakshmi Kishan
- Prashaant Mudgala
- Kohei Sawabe

**Meeting Notes**
- Discussed redesign plans for the Course Design and Exam Construction workflows.
- Agreed that existing issues should be reorganized and consolidated to eliminate overlap.
- Assigned each team member to create a list of remaining unimplemented features in their respective work areas.


---

### Meeting 2 — July 18, 2026
**Note Takers:** Gabriel Sofekun, Kohei Sawabe

**Agenda**
- Compare the current system against the official project requirements.

**Duration**
- 8:00 pm – 11:12 pm

**Attendance**
- Ishaan Singh Yadav
- Prashaant Mudgala
- Kohei Sawabe
- Thanmay Gopal
- Gabriel Sofekun

**Meeting Notes**
- Agreed to temporarily freeze the existing backlog of feature work while the redesign effort stabilized the system.
- Performed team-wide testing to identify bugs, workflow gaps, and missing functionality.
- Compared the implemented system against the official project requirements.
- Created new GitHub issues for missing or incomplete requirements.
- Divided the remaining official requirements into seven major implementation issues and distributed ownership among teammates.

**Next Meeting**
- July 19, 2026, at 7:00 pm

---

### Meeting 3 — July 19, 2026
**Note Takers:** Gabriel Sofekun, Kohei Sawabe

**Agenda**
- Continue comparing the implementation against official project requirements.

**Duration**
- 7:00 pm – 7:55 pm

**Attendance**
- Kohei Sawabe
- Gabriel Sofekun
- Khushi Lakshmi Kishan

**Meeting Notes**
- Discussed code review practices and the appropriate use of AI-assisted review tools.
- Agreed that large backend changes may be reviewed with AI assistance, while frontend changes should always receive manual testing.
- Reminded teammates to complete their individual and team logs before the Tuesday update.
- Agreed that the team dashboard presentation should summarize completed work, current challenges, and next-cycle goals.
- Planned to split the team into two groups to complete the final presentation and project documentation.
- Assigned reviews for PR #479 (Prashaant's first redesign PR) to Khushi, Kohei, and Thanmay.
- Continued implementation work on:
  - Exam Details page
  - Generate Variants workflow
  - Export functionality
  - Results Upload workflow
  - Student Roster improvements

**Next Meeting**
- Tuesday, July 21, 2026, at 8:00 am

---

### Meeting 4 — July 21, 2026
**Note Taker:** Gabriel Sofekun

**Agenda**
- Compare the current implementation with official project requirements.

**Duration**
- 9:30 am – 11:00 am

**Attendance**
- Ishaan Singh Yadav
- Prashaant Mudgala
- Kohei Sawabe
- Thanmay Gopal
- Gabriel Sofekun
- Khushi Lakshmi Kishan

**Meeting Notes**
- Reviewed each teammate's current workload and implementation progress.
- Agreed to prioritize completing the remaining bugs and workflow gaps before starting new work.
- Planned to transition to implementing the remaining eight official Feature Set 1 and Feature Set 2 requirements after stabilization.
- Continued planning the implementation schedule for the remaining official project requirements.

**Next Meeting**
- Wednesday, July 22, 2026, at 10:00 am

---

### Meeting 5 — July 22, 2026
**Note Takers:** Gabriel Sofekun, Kohei Sawabe

**Agenda**
- Compare the current implementation with official project requirements.

**Duration**
- 10:00 am

**Attendance**
- Ishaan Singh Yadav
- Prashaant Mudgala
- Kohei Sawabe
- Gabriel Sofekun
- Khushi Lakshmi Kishan

**Meeting Notes**
- Continued reviewing open pull requests and addressing requested review changes.
- Focused on completing review feedback so that the remaining official requirements, organized into eight implementation issues, could be completed.
- Coordinated the remaining implementation work and reviews to prepare for final project completion.

--- 

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-8.png)

---

## Date Range

July 17th, 2026 - July 20th, 2026 

---

## Features in the Project Plan Cycle

Following the completion of the initial peer-testing fixes, this cycle focused on completing the remaining Feature Set 2 workflows, improving instructor usability, strengthening results-import and export functionality, refining question-bank workflows, redesigning core exam management pages, and verifying that implemented features satisfied the official project requirements before final stabilization.

| Team Work Area | Main Contributor / Owner | Focus During This Cycle |
|---|---|---|
| Variant Export Workflow | Khushi Lakshmi Kishan | Complete variant export controls, export workflow usability, multiple export formats, frontend testing, and workflow refinement |
| Generate Variants & Results Import | Gabriel Sofekun | Generate Variants page improvements, editable previews, answer-key consistency, variant-label handling, and frontend validation |
| Question Bank Workflow & Feature Verification | Kohei Sawabe | Shared question bank redesign planning, workflow reviews, remaining requirement identification, and project stabilization |
| Exam Workflow & Results Reliability | Thanmay Gopal | Exam finalization, variant metadata, results-import validation, question-bank integration, and Feature 13 improvements |
| Instructor Workspace Redesign | Prashaant Mudgala | Course offering integration, CSV import improvements, Exam Details redesign, workflow cleanup, and manual requirements validation |
| Requirements Verification & Workflow Integration | Ishaan Singh Yadav | Requirements traceability, workflow verification, backend/frontend integration review, planning, and pull-request reviews |

---

## Remaining Work / Next Steps

As the project approaches its final development stage, the remaining work focuses on completing the redesigned instructor workflows, resolving review feedback, integrating remaining Feature Set 2 functionality, and stabilizing the application before release.

| Area | Remaining Work | Assigned To |
|---|---|---|
| Variant export | Complete Issue #488, frontend tests, and merge remaining export workflow improvements. Start working on Analysis and Visualization for Feature Set 2 | Khushi Lakshmi Kishan |
| Generate Variants workflow | Finish preview editing improvements, validation updates, and pending local integration. Start working on Optical Mark Recognition (OMR) and Results Import for Feature Set 2 | Gabriel Sofekun |
| Question bank redesign | Work on Question Banks, Templates, Sharing, Reuse, and Interoperability for Feature Set 2 | Kohei Sawabe |
| Results import | Merge validation-summary improvements and continue question-bank sharing/interoperability work. Start working on Authentication, Role Management, and Auditing as well as Course Collaboration and Roster Management for Feature Set 2 | Thanmay Gopal |
| Exam workflow redesign | Finish and merge the Exam Details and Manage Exams redesign, continue bug-fix backlog, and complete final requirements verification. Start working on Exam Configuration, Construction, Variants, and Answer Keys for Feature Set 2 | Prashaant Mudgala |
| Requirements verification | Continue validating remaining requirements, exam export functionality, and release readiness. Start working on Student-Level Reporting and Export for Feature Set 2 | Ishaan Singh Yadav |
| PR review & integration | Continue reviewing teammate pull requests, regression testing, and merge verification | All members |

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Gabriel Sofekun | 14:45:00 |
| Ishaan Singh Yadav | 10:25:00 |
| Kohei Sawabe | 08:03:56 |
| Prashaant Mudgala | *(See individual Clockify report)* |
| Khushi Lakshmi Kishan | 05:52:07 |
| Thanmay Gopal | *(Clockify screenshot pending)* |

---

## Completed Tasks

| Task / PR | Description | Completed By |
|---|---|---|
| Issue #488 (in progress) | Began implementing the complete Variant Export Controls workflow, including individual exports, Download All Variants, multiple export formats, improved export actions, loading states, descriptive filenames, and frontend regression tests | Khushi Lakshmi Kishan |
| PR reviews | Reviewed teammate pull requests, verified CI status, implementation correctness, and requirement coverage | Khushi Lakshmi Kishan |
| Generate Variants workflow | Improved Generate Variants page with editable preview content, viewport-friendly previews, parameter explanations, undo controls, and shared edit state | Gabriel Sofekun |
| Issue #12 | Implemented ambiguous variant-label handling for results imports with generation-aware validation, updated CSV guidance, and expanded automated tests | Gabriel Sofekun |
| PR #469 / PR #470 reviews | Performed repeated review cycles, verified requested changes, CI status, merge compatibility, and frontend/backend consistency | Gabriel Sofekun |
| Issue #464 | Implemented shared question-bank viewing with read-only instructor access and ownership-aware UI before closing the PR pending a larger question-bank redesign | Kohei Sawabe |
| Issue #473 | Implemented question-bank duplication workflow allowing instructors to duplicate accessible banks into their own courses before pausing implementation for the redesign | Kohei Sawabe |
| PR #469 | Took over the stalled correct-answer label implementation, corrected the UI behaviour, completed review feedback, and merged the feature into `dev` | Kohei Sawabe |
| PR #449 review | Performed multiple review rounds on exam finalization and pool feedback, identifying workflow, lifecycle, validation, and UI issues before approving the implementation | Kohei Sawabe |
| PR #479 review | Reviewed the redesigned Exam Details workflow, identified lifecycle bypasses, maintainability concerns, UI issues, and implementation risks, and requested changes | Kohei Sawabe |
| Requirements review | Led team discussions comparing the application against the official requirements, identified remaining missing functionality, and helped divide the remaining work into seven major implementation areas | Kohei Sawabe |
| PR #460 | Integrated question banks and exams into course offerings, completing the offering-navigation workflow from the previous cycle | Prashaant Mudgala |
| PR #466 | Simplified roster actions, improved question-bank eligibility logic, fixed Docker setup documentation, and added integration/regression tests for bank assignment workflows | Prashaant Mudgala |
| PR #470 | Added CSV import preview for question banks and student rosters, standardized shared CSV parsing, validation, preview components, and redesigned the Student Roster page | Prashaant Mudgala |
| Exam Details redesign | Continued redesigning Exam Details and Manage Exams by unifying metadata and question builder, improving exam parameter editing, archived-exam workflows, exam duplication, lifecycle handling, and backend/frontend consistency | Prashaant Mudgala |
| Requirements verification | Manually validated user and functional requirements against the redesigned workflow, fixing regressions while achieving passing backend (774) and frontend (662) test suites | Prashaant Mudgala |
| PR reviews | Reviewed and merged approved teammate pull requests (#459, #465, #463) and continued collaborating on exam workflow and CSV import review feedback | Prashaant Mudgala |
| Issue #399 | Completed exam finalization workflow on the exam detail page, allowing instructors to finalize exams directly through the UI | Thanmay Gopal |
| Issue #458 / PR #459 | Added Variant Generation Metadata showing generation information, strategy, and batch size in the variant panel | Thanmay Gopal |
| Issue #468 / PR #469 | Added live correct-answer summaries, consistent answer labels, preview improvements, and frontend workflow enhancements | Thanmay Gopal |
| Issue #482 / PR #483 | Implemented structured Results Import Validation Summary with accepted/rejected counts, warnings, and frontend/backend validation support (awaiting review) | Thanmay Gopal |
| PR reviews | Reviewed and approved multiple workflow, navigation, results-upload, breadcrumbs, and variant-management pull requests while identifying workflow blockers where necessary | Thanmay Gopal |
| Requirements audit | Performed project-wide requirements traceability review to identify implemented, partial, and remaining functionality | Ishaan Singh Yadav |
| Workflow verification | Reviewed redesigned exam workflows, verified branch state, mergeability, backend/frontend tests, CI status, and implementation readiness | Ishaan Singh Yadav |
| PR reviews | Continued reviewing teammate pull requests using branch verification, CI validation, and manual workflow verification | Ishaan Singh Yadav |

---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| Variant Export Controls | Complete export workflow implementation, frontend tests, and merge review feedback | Khushi Lakshmi Kishan |
| Generate Variants improvements | Finish pending local workflow enhancements and integrate with teammate changes | Gabriel Sofekun |
| Shared Question Banks | Resume read-only sharing and duplication features after the question-bank redesign | Kohei Sawabe |
| Results Import Validation | Land PR #483 following review and continue question-bank sharing work | Thanmay Gopal |
| Exam Details redesign | Finish the redesigned Exam Details and Manage Exams workflow, complete bug-fix backlog, and revalidate requirements before the next testing cycle | Prashaant Mudgala |
| Requirements verification | Continue validating remaining requirements and exam export functionality | Ishaan Singh Yadav |
| Feature Set 2 stabilization | Continue regression testing, PR review, workflow verification, and remaining bug fixes | All members |

---

## Test Report / Testing Status

This cycle emphasized workflow verification, requirements validation, integration quality, regression prevention, and ensuring that Feature Set 2 functionality behaves consistently before final release.

| Area | Evidence |
|---|---|
| Frontend workflow testing | Added and expanded tests covering variant generation, export workflows, editable previews, correct-answer summaries, CSV import previews, roster workflows, and results-upload validation |
| Backend validation | Added validation for ambiguous variant labels, generation-aware imports, structured validation summaries, exam lifecycle workflows, and export behaviour |
| Requirements verification | Compared the implemented application against the official project requirements, identified remaining functionality gaps, manually tested redesigned workflows, and reorganized the remaining work into seven major implementation areas |
| Pull-request verification | All reviewed pull requests included branch validation, CI verification, mergeability checks, regression testing, and manual workflow review |
| Full regression testing | Backend test suite (774 tests) and frontend test suite (662 tests) passed following redesign validation and regression fixes |
| Manual workflow verification | Variant generation, export, results import, question-bank workflows, exam redesign, navigation, instructor workflows, and CSV import flows were manually reviewed and validated |

---

## Overview

This cycle represented the team's transition from addressing individual peer-testing issues to completing the remaining Feature Set 2 functionality while preparing the application for final stabilization. Rather than introducing major new features, the focus shifted toward strengthening instructor workflows, improving export and results-import reliability, redesigning core instructor pages, refining question-bank functionality, validating project requirements, and maintaining integration quality through extensive pull-request review.

Khushi focused on implementing the Variant Export Controls workflow by integrating export functionality directly into generated variant management. Her work added support for exporting individual variants, downloading complete variant sets, providing multiple export formats, improving loading and error feedback, generating meaningful filenames, and expanding frontend regression coverage. She also continued reviewing teammate pull requests and participated in planning sessions coordinating the remaining Feature Set 2 work.

Gabriel concentrated on improving the Generate Variants workflow by refining preview usability, allowing instructors to edit preview content, adding undo functionality, clarifying finalized-exam behaviour, and improving answer-key consistency. He also completed generation-aware variant-label handling for results imports, expanded automated testing, and repeatedly reviewed teammate pull requests to ensure smooth integration as multiple workflows evolved simultaneously.

Kohei focused on evaluating the long-term maintainability of the question-bank workflow. After implementing shared question-bank viewing and duplication functionality, he determined that the existing architecture was not suitable for extension and intentionally paused both implementations pending a broader redesign. Alongside implementation work, he performed detailed reviews of major workflow pull requests, identified several lifecycle and usability issues before they reached the development branch, and helped lead a project-wide review comparing the implemented application against the official requirements.

Prashaant concentrated on redesigning the instructor workspace and exam management experience. He completed the remaining course-offering integrations, introduced reusable CSV import previews across student rosters and question banks, simplified roster workflows, improved question-bank eligibility logic, and continued a major redesign of the Exam Details and Manage Exams pages. Extensive manual validation against the project's functional and user requirements helped identify and resolve regressions while maintaining fully passing backend and frontend test suites. He also continued reviewing teammate pull requests and coordinating large workflow changes with Kohei throughout the cycle.

Thanmay continued strengthening the exam workflow by completing exam finalization, exposing variant-generation metadata, improving correct-answer labelling, and implementing a structured results-import validation summary providing detailed warnings and validation feedback. He also reviewed numerous workflow redesigns, navigation improvements, results-upload features, and variant-management pull requests while coordinating merge order for remaining Feature Set 2 work.

Ishaan primarily focused on project-wide requirements verification, backend/frontend workflow integration, and release readiness. He audited completed and remaining requirements, reviewed redesigned workflows, verified branch state, CI status, mergeability, backend/frontend tests, and continued providing detailed pull-request reviews to ensure implemented functionality aligned with project requirements.

Throughout the cycle, the team emphasized communication, review quality, workflow verification, and architectural stability over feature volume. Regular planning meetings, extensive pull-request reviews, manual requirements validation, and project-wide workflow audits helped identify architectural weaknesses early, reduce integration risks, and establish a clear roadmap for completing the remaining Feature Set 2 work before the project's final testing and release.

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-7.png)

---

## Date Range

July 10th, 2026 - July 16th, 2026

---

## Features in the Project Plan Cycle

Following the MVP milestone and the first peer testing event, this cycle focused on improving the overall usability, navigation, workflow consistency, and reliability of the ExamForge application. Rather than implementing major new features, the team concentrated on fixing workflow problems discovered during peer testing, strengthening existing functionality, improving instructor guidance, and preparing the application for the remaining testing events and final demonstration.

| Team Work Area | Main Contributor / Owner | Focus During This Cycle |
|---|---|---|
| Workflow Navigation & Validation | Khushi Lakshmi Kishan | Workflow breadcrumbs, exam auto-generation guidance, backend/frontend validation improvements, peer-testing issue consolidation |
| Exam Construction & Finalization | Gabriel Sofekun | Exam finalization workflow, parametric controls, auto-generation improvements, variant history, lifecycle safeguards |
| Navigation & UI Workflow Cleanup | Kohei Sawabe | Contextual back navigation, workflow consistency, navigation endpoints, peer-testing workflow improvements |
| Workflow Integration & Review | Ishaan Singh Yadav | Backend/frontend workflow cleanup, data-flow verification, issue implementation, extensive PR review and integration support |
| Results Upload & Workflow Reliability | Prashaant Mudgala | Results upload improvements, CSV validation, workflow reliability fixes, backend cleanup, and peer-testing issue resolution |

---

## Remaining Work / Next Steps

Following the first peer testing event, the remaining work shifted almost entirely toward usability improvements and bug fixing. The team agreed to prioritize issues discovered during testing and complete them before the remaining demonstration milestones.

| Area | Remaining Work | Assigned To |
|---|---|---|
| Workflow usability improvements | Continue implementing the prioritized peer-testing bug backlog | All members |
| Navigation consistency | Complete remaining contextual navigation and workflow improvements | Shared |
| Exam workflow | Finalize remaining exam construction, finalization, and variant-generation improvements | Gabriel Sofekun |
| Instructor workflow | Continue improving workflow connectivity, usability guidance, and navigation | Khushi Lakshmi Kishan / Kohei Sawabe |
| Workflow integration | Continue backend/frontend cleanup, data-flow verification, and regression testing | Ishaan Singh Yadav |
| PR review & integration | Continue reviewing teammate pull requests and maintain stable integration branches | All members |
| Results workflow | Continue improving results upload reliability, validation, backend cleanup, and remaining peer-testing fixes | Prashaant Mudgala |

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-6.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Gabriel Sofekun | 46:15:00 |
| Ishaan Singh Yadav | 22:52:27 |
| Kohei Sawabe | 18:34:56 |
| Khushi Lakshmi Kishan | 17:48:29 |
| Prashaant Mudgala | 36:55:34 |
| Thanmay Gopal | Individual log not submitted |

---

## Completed Tasks

| Task / PR | Description | Completed By |
|---|---|---|
| Issue #442 | Added dynamic workflow breadcrumbs across instructor pages with automatic course, offering, question bank, and exam resolution | Khushi Lakshmi Kishan |
| Issue #453 | Improved exam auto-generation workflow by replacing backend errors with user-friendly guidance and configuration prompts | Khushi Lakshmi Kishan |
| Peer usability testing | Participated in peer testing, analyzed feedback, consolidated duplicate observations, and helped create a prioritized backlog of 51 independent bug-fix issues | Khushi Lakshmi Kishan |
| Issue #333 follow-up | Completed backend/frontend validation improvements including duplicate prevention, CSV validation, exact backend error handling, and regression testing | Khushi Lakshmi Kishan |
| PR #449 | Completed the remaining exam finalization workflow including status display, requirements checklist, preview/finalization flow, pool availability improvements, and frontend regression coverage | Gabriel Sofekun |
| Parametric exam controls | Preserved shuffle strategy, randomization seed, improved preset handling, and expanded backend/frontend coverage | Gabriel Sofekun |
| Variant history preservation | Completed generation-session tracking, lifecycle safeguards, activation/deletion behavior, and regression testing | Gabriel Sofekun |
| Issue #441 / PR #450 | Implemented contextual workflow navigation across instructor pages using horizontal breadcrumbs and removed duplicated navigation elements | Kohei Sawabe |
| Navigation endpoint improvements | Extended backend endpoints so breadcrumbs correctly resolve course and offering information from direct URLs | Kohei Sawabe |
| Workflow review | Reviewed and approved multiple teammate PRs covering workflow redesign, frontend foundation, automatic variant refresh, and finalization improvements | Kohei Sawabe |
| Backend/frontend workflow cleanup | Continued refactoring connected instructor workflow and backend/frontend data-flow behavior | Ishaan Singh Yadav |
| Issue #444 & #446 | Worked on workflow improvements related to results upload and connected instructor workflows | Ishaan Singh Yadav |
| PR reviews | Performed extensive teammate PR reviews using branch verification, test verification, build validation, and CI verification | Ishaan Singh Yadav |
| Workflow verification | Performed manual workflow verification across navigation, exam context, results upload, and instructor workflows | Ishaan Singh Yadav |
| Results upload improvements | Improved results upload workflow, CSV validation, backend reliability, and instructor usability following peer testing | Prashaant Mudgala |
| Backend cleanup | Continued backend cleanup, workflow stabilization, and regression support across instructor workflows | Prashaant Mudgala |
| Peer usability testing | Participated in peer testing, reviewed participant feedback, reproduced reported issues, and contributed to prioritizing workflow improvements | Prashaant Mudgala |
| PR reviews | Reviewed teammate pull requests, verified functionality, and supported integration throughout the usability-improvement cycle | Prashaant Mudgala |

---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| Peer-testing bug backlog | Continue implementing remaining usability improvements identified during peer testing | All members |
| Workflow breadcrumbs | Complete remaining navigation improvements after review feedback | Khushi Lakshmi Kishan / Kohei Sawabe |
| Exam workflow | Finish integration of remaining finalization, auto-generation, and variant-generation improvements | Gabriel Sofekun |
| Workflow cleanup | Continue backend/frontend workflow refactoring and data-flow cleanup | Ishaan Singh Yadav |
| PR review | Continue reviewing teammate pull requests before merge | All members |
| Results upload | Continue improving upload reliability, validation, workflow stability, and remaining peer-testing fixes | Prashaant Mudgala |

---

## Test Report / Testing Status

This cycle emphasized workflow verification, usability improvements, regression prevention, and integration stability following peer testing.

| Area | Evidence |
|---|---|
| Frontend regression testing | Added comprehensive tests for breadcrumbs, exam workflow, validation feedback, auto-generation, pool availability, and finalization workflows |
| Backend regression testing | Added validation, configuration, lifecycle, variant-history, and workflow tests for newly implemented functionality |
| Full test suites | Multiple backend and frontend full-suite executions completed before publishing implementation branches |
| Production build verification | Frontend production builds verified after major workflow changes |
| Manual workflow verification | Navigation, exam construction, auto-generation, finalization, variant management, results upload, and analysis workflows manually tested |
| Peer usability testing | Observed external users completing instructor workflows, collected structured feedback, and converted findings into a prioritized implementation backlog |

---

## Overview

This cycle marked the team's transition from feature completion into usability refinement following the first peer testing event. Rather than implementing large new functionality, the focus shifted toward making the existing instructor workflow easier to understand, more reliable, and better connected.

Khushi concentrated on improving the instructor workflow through dynamic breadcrumbs and clearer workflow guidance. She implemented navigation that automatically resolves course, offering, question bank, and exam context throughout the application, while also replacing technical exam-generation failures with actionable configuration guidance. In addition to implementation work, she participated in peer usability testing, consolidated participant feedback, and helped organize the resulting observations into a prioritized backlog of 51 independent bug-fix issues. She also completed the remaining validation work by strengthening backend validation, frontend error handling, CSV validation, duplicate prevention, and regression coverage.

Gabriel focused on strengthening the exam construction workflow. He completed the remaining exam finalization requirements by adding clearer workflow guidance, status visibility, preview and confirmation improvements, pool availability feedback, and lifecycle safeguards. He also continued improving parametric exam controls by preserving configuration state, refining preset management, expanding regression coverage, and completing the remaining variant-history functionality. Extensive frontend, backend, and production-build verification accompanied each implementation.

Kohei concentrated on workflow navigation and usability improvements identified during peer testing. He replaced several inconsistent navigation mechanisms with a unified breadcrumb-based workflow across the instructor application, extended backend endpoints so navigation remains correct even when pages are accessed directly, and added comprehensive navigation tests. Alongside implementation work, he reviewed multiple teammate pull requests covering workflow redesign, frontend foundations, automatic variant refresh, and exam finalization, providing requested changes before approving completed work. Following peer testing, he also helped establish new team processes to stabilize builds before future demonstrations.

Ishaan primarily focused on workflow integration, connected data-flow cleanup, and project stabilization. His work emphasized ensuring backend and frontend workflows remained consistent after the growing number of usability improvements. He continued implementing workflow fixes related to instructor navigation and results-upload behavior while performing extensive pull request reviews. Each review included branch verification, focused testing, production builds, CI verification, manual workflow testing, and follow-up reviews after requested changes were addressed. This review process helped maintain integration quality while multiple usability fixes were being developed simultaneously.

Prashaant focused on improving the reliability of the results-upload workflow and strengthening backend stability following peer usability testing. His work centered on refining CSV validation, improving upload reliability, addressing workflow issues discovered during testing, and continuing backend cleanup to support a smoother instructor experience. Alongside implementation work, he participated in peer usability testing, helped reproduce reported issues, reviewed teammate pull requests, and contributed to stabilizing the application as the team shifted from feature development toward usability refinement.

The team also completed its first formal peer usability testing event during this cycle. Observations collected from participants revealed several navigation and workflow issues that had not appeared during internal testing. After reviewing all participant feedback, the team consolidated duplicate observations into a single prioritized backlog of 51 independent bug-fix issues. Rather than permanently assigning remaining issues to specific members, the team adopted a rolling ownership model where available members claim the next highest-priority issue. To improve demonstration stability, the team also introduced a merge freeze before future demos, requiring all branches intended for demonstrations to be merged by noon on the previous day, allowing sufficient time for integration verification before testing.

---

## Meeting Notes

### Meeting 1 - July 10th, 2026

| | |
|---|---|
| **Date** | July 10th, 2026 |
| **Agenda** | Meeting with Jasper |
| **Duration** | 9:25 am - 11:00 am |
| **Attendance** | Ishaan Singh Yadav, Gabriel Sofekun, Khushi Lakshmi Kishan, Kohei Sawabe, Prashaant Mudgala, Thanmay Gopal |

**Notes:**
- Reminder that log pull requests should be merged before scheduled meetings.
- Discussed preparation of peer-testing questionnaires and instructor workflows.
- Reviewed the testing plan for the upcoming peer usability event.
- Confirmed responsibilities for preparing testing material before Tuesday.

**Bug Fix / Action Items**
- Merge outstanding log PRs before meetings.
- Finalize peer-testing questionnaires and workflow instructions.

---

### Meeting 2 - July 15th, 2026

| | |
|---|---|
| **Date** | July 15th, 2026 |
| **Agenda** | Peer testing review, PR review process, remaining implementation planning |
| **Duration** | 10:30 am - *End not recorded* |
| **Attendance** | Ishaan Singh Yadav, Gabriel Sofekun, Khushi Lakshmi Kishan, Kohei Sawabe, Prashaant Mudgala, Thanmay Gopal |

**Notes:**
- Reviewed observations collected during the July 14 peer testing session.
- Agreed that no code should be merged on presentation days.
- Established a merge freeze requiring all demonstration branches to be merged by **12:00 pm on the previous day** so the team has time to verify the integrated application.
- Discussed accessibility scenarios including DRC accommodations, ensuring DRC students receive the same exam variant, and allowing instructors to quickly preview, edit, and export DRC exams from the dashboard.
- Agreed to identify additional special-case workflows such as deferred exams and extra-time exams.
- Added all peer-testing feedback and usability observations to the project backlog.
- Consolidated duplicate observations into a prioritized list of bug-fix issues.
- Changed the team's workflow so remaining issues are claimed by available team members rather than being permanently assigned.

### Upcoming Internal Deadlines

| Event | Due Date | Demo Merge Deadline | Branch |
|---|---|---|---|
| Testing Event #2 | Tuesday, July 28th, 2026 | July 27th, 2026 — 12:00 pm | `demo-testing-event2` |
| Project Knowledge & Design Quiz #2 | Friday, August 7th, 2026 | August 6th, 2026 — 12:00 pm | N/A |
| Final Live Demo | Friday, August 7th, 2026 | August 6th, 2026 — 12:00 pm | `final-demo` |
| Final Project Submission | Tuesday, August 11th, 2026 | August 10th, 2026 — 12:00 pm | `final-project` |

**Next Steps**
- Continue implementing the prioritized usability bug backlog.
- Maintain the new rolling issue assignment workflow.
- Ensure demonstration branches are stabilized before each milestone.
- Continue regression testing following every merged usability improvement.

---

## Date Range

July 7th, 2026 - July 9th, 2026

---

## Features in the Project Plan Cycle

This short cycle began immediately after the Feature Set #1 MVP deadline and focused on consolidation rather than broad new feature development. The team moved from the final MVP implementation push into post-MVP verification, bug discovery, workflow review, validation improvements, integration cleanup, and preparation for peer testing.

The main goal of the cycle was to identify where the application was technically implemented but still incomplete as a connected product. The team reviewed the instructor workflow across authentication, courses, course offerings, student rosters, question banks, exams, variants, result uploads, exports, and analysis. Remaining work was grouped into requirement-level fixes, workflow and data-connectivity fixes, interface cleanup, and user-feedback improvements.

| Team Work Area | Main Contributor / Owner | Focus During This Cycle |
|---|---|---|
| Authentication, Authorization, and User Management | Prashaant Mudgala | Password-reset email delivery, clearer authentication errors, and preventing conflicting simultaneous frontend sessions |
| Exam Generation and Variant Management | Gabriel Sofekun | Variant-history preservation, configurable exam generation, generator controls, and exam/answer-key export page breaks |
| Data Validation and Domain Rules | Khushi Lakshmi Kishan | Duplicate prevention, stricter backend validation, exact frontend validation messages, CSV validation, and regression tests |
| History, Auditing, and Version Control | Thanmay Gopal | Full audit history, changed-value tracking, undo considerations, and question version history |
| Data Architecture, Analytics, and Student Tracking | Kohei Sawabe | Archived-data rules, real upload history, multi-offering student membership, and removal of integration-test data leakage |
| UI/UX Cleanup, Testing, and Content Counts | Ishaan Singh Yadav | End-to-end workflow connectivity, student-version tracking, connected data updates, UI consistency, and cleanup planning |

---

## Remaining Work / Next Steps

The major Feature Set #1 components now exist, but several workflows are still only partially complete when tested across the full application. The next cycle should prioritize connected behaviour, data integrity, historical consistency, and peer-testing readiness before smaller visual polish.

| Area | Remaining Work | Assigned To |
|---|---|---|
| Authentication and password recovery | Add a real email service for password-reset delivery, improve deactivated-user and authentication error messages, and prevent conflicting simultaneous sessions in one frontend browser state | Prashaant Mudgala |
| Exam generation and variants | Preserve generated variant history, support parameter-based exam generation, add randomize/edit/manage controls, and improve export page breaks | Gabriel Sofekun |
| Backend and frontend validation | Prevent duplicate courses, offerings, exams, and question banks; validate all inputs; and display exact backend validation messages in the frontend | Khushi Lakshmi Kishan |
| Audit and question history | Extend audit logging into a full changed-value history with timestamps, users, old/new values, possible undo support, and question version records | Thanmay Gopal |
| Data architecture and student tracking | Make archived records read-only, replace dummy upload history with real data, allow students in multiple offerings, and prevent integration tests from leaving demo data | Kohei Sawabe |
| End-to-end workflow cleanup | Strengthen bidirectional connectivity across roster, courses, offerings, banks, exams, variants, results, and analysis; track which student completed which version | Ishaan Singh Yadav |
| UI and workflow consistency | Standardize empty states, loading states, confirmations, retry actions, navigation, colors, statuses, shared CSS variables, spacing, and card/button behaviour | Shared cleanup work, coordinated through Ishaan Singh Yadav's workflow review |
| Peer-testing readiness | Complete assigned bug fixes, review changes, merge fixes by the internal deadline, and verify a clean end-to-end demo path | All members |

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-5.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Ishaan Singh Yadav | 08:58:00 |
| Khushi Lakshmi Kishan | 07:55:59 |
| Kohei Sawabe | 06:11:07 |
| Thanmay Gopal | 04:11:00 |
| Gabriel Sofekun | Individual log not submitted for this cycle |
| Prashaant Mudgala | Individual log not submitted for this cycle |
| **Confirmed Total** | **27:16:06** |


---

## Completed Tasks

| Task / PR | Description | Completed By |
|---|---|---|
| MVP review and presentation follow-up | Reviewed the post-MVP state, supported presentation and test-report preparation, and reassessed whether requirements were fully or only partially met | Ishaan Singh Yadav |
| Test report preparation | Prepared and reviewed MVP test evidence for the July 8 meeting and used the report to identify remaining workflow and validation gaps | Ishaan Singh Yadav |
| Communication log update | Updated project communication and documentation records after the post-MVP review meetings | Ishaan Singh Yadav |
| End-to-end workflow planning | Traced the expected Course → Offering → Question Bank → Exam → Variant → Result Upload → Analysis flow and identified where application pages still behave as disconnected features | Ishaan Singh Yadav |
| Backend/frontend connectivity review | Identified stale, hardcoded, misleading, or disconnected frontend data and backend relationships requiring stronger validation and propagation | Ishaan Singh Yadav |
| Requirement-status cleanup | Reframed partially implemented workflows as partially met rather than fully complete and grouped remaining work into requirements, workflow fixes, UI cleanup, and feedback improvements | Ishaan Singh Yadav |
| Team coordination and issue planning | Met with the team and Kohei to divide connected cleanup work and clarify the scope of backend bidirectional data connectivity | Ishaan Singh Yadav |
| Issue 333 and PR 334 | Implemented broad backend validation improvements across courses, course offerings, exams, question banks, results upload, authentication, admin management, and roster handling | Khushi Lakshmi Kishan |
| PR 351 | Added follow-up backend validation fixes, stricter schemas, input normalization, null-field handling, and additional regression coverage | Khushi Lakshmi Kishan |
| PR 335 | Added frontend support for exact backend validation messages through a shared helper and updated multiple workflows to surface those messages | Khushi Lakshmi Kishan |
| Duplicate domain validation | Prevented duplicate active course codes, duplicate offering details, duplicate exam titles within an offering, and duplicate question bank names within a course | Khushi Lakshmi Kishan |
| CSV result-upload hardening | Added invalid UTF-8 rejection, empty-upload checks, required-field validation, email validation, blank-answer rejection, and transactional import protection | Khushi Lakshmi Kishan |
| Backend regression coverage | Added tests for duplicate records, invalid updates, null fields, normalization, authentication/admin validation, roster validation, and result-upload edge cases | Khushi Lakshmi Kishan |
| Frontend validation coverage | Added tests confirming backend validation messages appear correctly in Courses, Offerings, Exams, Question Banks, Results Upload, and Student Roster pages | Khushi Lakshmi Kishan |
| Issue 338 and PR 344 | Added scoped cleanup for integration-test data so seeded records do not leak into later test runs or demo views | Kohei Sawabe |
| Integration-test cleanup reliability | Moved teardown into try/finally with rollback handling so cleanup still runs when assertions fail; all 54 integration tests passed | Kohei Sawabe |
| Feature verification pass | Ran the application end-to-end and checked implemented behaviour against the intended feature set rather than relying only on code inspection | Kohei Sawabe |
| Bug triage and issue creation | Helped group discovered bugs by category and convert them into trackable GitHub issues for assignment | Kohei Sawabe |
| Data-architecture scope coordination | Met with Ishaan to divide issues and clarify the large backend connectivity task involving related data updates after results and analysis uploads | Kohei Sawabe |
| Issue 258 and PR 262 | Added navigation from course and offering workflows to roster management, closing the final Feature 5 navigation gap | Thanmay Gopal |
| Issue 283 and PR 289 | Implemented a real password-recovery workflow with reset-token schema, request/confirm endpoints, forgot-password page, reset-password page, and tests | Thanmay Gopal |
| Issue 286 and PR 294 | Expanded analysis beyond similarity by adding summary statistics, score distribution, question performance, variant comparison, and frontend visualizations | Thanmay Gopal |
| Issue 308 and PR 314 | Opened exam-builder, numeric-variant, assignment-UX, and export-navigation fixes; the PR was later closed after overlapping fixes landed through PR 315 and PR 318 | Thanmay Gopal |
| Feature 5 and Feature 13 verification | Tested roster and variant workflows end-to-end on the latest development branch and identified remaining demo blockers | Thanmay Gopal |
| Bug-hunt and issue creation support | Participated in the team bug-hunt meeting and helped turn pooled findings into assigned issues | Thanmay Gopal |
| Peer log review | Reviewed and approved Kohei, Gabriel, and Ishaan's individual log PRs | Thanmay Gopal |
| MVP presentation preparation | Prepared demo talking points and PR traceability for student roster management and exam variant generation/assignment | Thanmay Gopal |


---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| End-to-end data-flow cleanup | Clean the connected instructor workflow across courses, offerings, question banks, exams, variants, results, and analysis | Ishaan Singh Yadav |
| Backend bidirectional connectivity | Ensure related records and views update correctly when data changes or results are uploaded | Ishaan Singh Yadav |
| Student-version tracking | Track which students completed which generated exam version and keep labels consistent through assignment, upload, and analysis | Ishaan Singh Yadav |
| Frontend workflow cleanup | Remove hardcoded or misleading data, improve linked navigation, and make the instructor workflow behave as one connected product | Ishaan Singh Yadav |
| UI consistency planning | Standardize global fonts, colors, spacing, buttons, icons, hover states, status labels, modals, and page-specific styles | Ishaan Singh Yadav / shared frontend cleanup |
| Issue 338 | Complete review and merge integration-test data cleanup | Kohei Sawabe |
| Issue 339 | Make archived data read-only across archived courses, offerings, question banks, and questions | Kohei Sawabe |
| Issue 337 | Replace hardcoded result-upload history with real backend data | Kohei Sawabe |
| Issue 336 | Allow one student to belong to multiple course offerings of the same course | Kohei Sawabe |
| Audit-history expansion | Extend audit logging into a full history model that records timestamps, user, old value, new value, and possible undo support | Thanmay Gopal |
| Question version history | Preserve earlier question versions so edits do not silently alter questions used by historical exams | Thanmay Gopal |
| Finalize-exam UI | Add a visible frontend action for finalizing exams so variant generation and assignment do not require manual API calls | Thanmay Gopal / Feature 13 follow-up |
| Variant assignment UX | Continue improving assignment refresh behaviour and local state updates during peer testing | Thanmay Gopal |
| Password-reset email delivery | Replace development-only reset URLs with an actual email-delivery service | Prashaant Mudgala |
| Authentication error cleanup | Improve deactivated-user and server error messages | Prashaant Mudgala |
| Session isolation | Prevent conflicting simultaneous instructor/admin or multi-instructor sessions in the same frontend session | Prashaant Mudgala |
| Variant-history preservation | Preserve generated variants instead of regenerating them each time they are accessed | Gabriel Sofekun |
| Parameter-based exam generation | Allow configured generation based on saved parameters rather than manual selection only | Gabriel Sofekun |
| Generator controls | Add randomize, edit, and manage-parameter actions to the exam generator | Gabriel Sofekun |
| Export page breaks | Separate exam questions and answer keys cleanly during export | Gabriel Sofekun |
| Gabriel cycle details | Placeholder: replace with submitted individual-log details when available | Gabriel Sofekun |
| Prashaant cycle details | Placeholder: replace with submitted individual-log details when available | Prashaant Mudgala |

---

## Test Report / Testing Status

This cycle concentrated on evidence review, targeted regression testing, integration-test reliability, and end-to-end workflow verification. It was not primarily a new full-suite testing cycle for every member.

| Area | Evidence |
|---|---|
| Validation regression testing | Backend and frontend tests were added for duplicate records, invalid fields, null updates, normalization, CSV validation, transaction safety, and exact error-message display |
| Integration-test cleanup | Kohei confirmed all 54 integration tests passed after adding reliable test-data cleanup |
| End-to-end workflow review | Ishaan, Kohei, and Thanmay manually reviewed connected application behaviour and compared it against the intended Feature Set #1 workflows |
| Feature 5 verification | Thanmay checked course → offering → roster navigation, roster CRUD, and CSV import behaviour |
| Feature 13 verification | Thanmay checked exam → variant generation → student assignment → export/results flow and noted remaining finalization and results-history gaps |
| MVP evidence review | Ishaan reviewed existing backend/frontend test evidence and used the MVP report to identify partially met workflows |
| Validation-response consistency | Khushi updated failed test expectations after CSV and numeric-variant validation messages changed |
| Known verification still required | Re-run full backend and frontend suites after all validation, cleanup, and workflow-fix PRs merge |
| Known workflow checks | Verify archived records are read-only, upload history is real, students can join multiple offerings, generated variants remain stable, and analysis uses consistent assigned variant labels |
| Known frontend checks | Verify exact backend messages, loading states, retry actions, destructive confirmations, empty states, dashboard links, and navigation across the instructor workflow |

---

## Overview

This cycle marked the transition from Feature Set #1 MVP delivery into post-MVP consolidation. The team reached the MVP deadline on July 7, but the final implementation pace created a large number of bugs, overlapping fixes, workflow inconsistencies, and areas where isolated features passed tests without behaving correctly as one connected product. Instead of immediately beginning another large feature-development phase, the team used July 7 to July 9 to review the MVP honestly, identify gaps, group defects, assign ownership, and begin the most urgent fixes before peer testing.

A major theme of the cycle was the difference between a feature existing and a workflow being complete. The application now contains authentication, courses, offerings, rosters, question banks, exams, variants, exports, results upload, and analysis. However, the team found that these pieces do not always share data, preserve history, or communicate state changes consistently. The Course → Offering → Question Bank → Exam → Variant → Result → Analysis flow therefore became the main reference point for the cleanup work. The team agreed that remaining gaps should be treated as partially met requirements when connectivity, validation, history, or interface behaviour is still incomplete.

Ishaan focused heavily on post-MVP evidence, review, planning, and end-to-end workflow analysis. His work this cycle was less about one isolated feature and more about identifying where the application still behaves like separate pages. He reviewed backend relationships, frontend data sources, dashboard counts, navigation paths, result uploads, variant labels, archived states, and analysis behaviour. He also helped divide the next cleanup work and clarified that changes to results and analysis must update or preserve connected data correctly. His planning work created the foundation for the large data-connectivity and UI/UX cleanup tasks.

Khushi completed and strengthened backend validation across many existing areas, prevented duplicate domain records, tightened schemas, improved normalization, hardened result-upload validation, and wrapped imports in transactions to avoid partial writes. She then connected the frontend to these improvements through a shared backend-error helper and updated the major instructor workflows to display exact server messages. Although the work was divided into three PRs, it represented one connected validation effort spanning backend rules, frontend feedback, and regression testing.

Kohei focused on system verification, integration-test reliability, issue creation, and the data-architecture cleanup backlog. He added cleanup logic so integration tests no longer leave dummy data in the database, then improved the cleanup after review so it runs even when a test fails. He also tested the running application feature by feature, helped organize the bug-hunt findings, created trackable issues, and coordinated with Ishaan on the boundary between smaller data fixes and the broader backend connectivity task. His next assigned items directly address archived-data rules, upload-history data, student membership across offerings, and test-data leakage.

Thanmay completed and verified work across roster navigation, password recovery, richer analysis, exam-builder integration, variant labels, and presentation preparation. He closed the final Feature 5 navigation gap, delivered the password-reset request/confirmation workflow, and expanded the analysis page beyond similarity into class-level, question-level, and variant-level results. He also tested the roster and variant flows end-to-end and identified important remaining blockers such as the missing finalize-exam action and hardcoded upload history. His audit and version-control responsibilities for the next phase build on the audit logging work he completed in the previous cycle.

Gabriel owns exam generation and variant-management cleanup, including stable variant history, configurable generation, generator controls, and export formatting. Prashaant owns authentication and user-management cleanup, including password-reset email delivery, clearer authentication errors, and frontend session isolation. Their completed hours, implementation details, testing evidence, and progress statuses should be added when their individual logs become available.

The team process also changed during this cycle. The July 8 bug-hunt meeting created a shared backlog instead of allowing each member to fix isolated problems independently. Bugs were grouped into requirement gaps, workflow fixes, duplicated visual/interface tasks, and user-feedback issues. This grouping helped avoid duplicate GitHub issues and allowed related changes to be assigned to one owner. The team set an internal target of opening assigned fix PRs by Friday at 7:00 pm and merging them by Saturday at 3:00 pm so the build would be more stable before Tuesday peer testing.

Overall, the project is no longer in the same state as the initial MVP push. The major workflows exist, but this cycle made it clear that correctness now depends on preserving relationships, keeping generated data stable, applying consistent validation, cleaning test/demo records, improving historical traceability, and presenting accurate feedback in the frontend. The next cycle should therefore prioritize integration and reliability over adding unrelated new functionality.

---

## Meeting Notes

### Meeting 1 - July 8th, 2026

| | |
|---|---|
| **Date** | July 8th, 2026 |
| **Agenda** | Discuss the new team workflow, review current bugs, group defects, assign cleanup tasks, and prepare for peer testing |
| **Duration** | 10:40 am - 11:40 am and 12:40 pm - 1:20 pm |
| **Attendance** | Ishaan Singh Yadav, Gabriel Sofekun, Khushi Lakshmi Kishan, Thanmay Gopal, Kohei Sawabe, Prashaant Mudgala |
| **Minutes Takers** | Khushi Lakshmi Kishan and Thanmay Gopal |

**Notes:**
- Reviewed the MVP after the July 7 deadline and agreed that the next phase should focus on consolidation, bug fixing, and connected workflow behaviour.
- Each member brought bugs found during testing and demonstration preparation.
- Grouped bugs into four main categories:
  - Requirement-level fixes that must be completed for the intended functionality.
  - Workflow and data-connectivity fixes.
  - Repeated page-specific UI, navigation, styling, and content-count issues.
  - Repeated user-feedback issues such as errors, confirmations, loading states, and retry actions.
- Agreed that partially implemented or disconnected workflows should be reported honestly as partially met.
- Discussed the importance of checking the running product rather than assuming a feature is complete because its endpoint or page exists.
- Divided the requirement-level bug backlog by feature area and owner.
- Set an internal target for assigned fixes to have a PR open by Friday at 7:00 pm and be merged by Saturday at 3:00 pm before Tuesday peer testing.

### Requirement-Level Bug Fixes

| Work Area | Required Fixes | Assigned To |
|---|---|---|
| Authentication, Authorization, and User Management | Add email delivery for password-reset OTP or reset links; improve deactivated-user and authentication server errors; prevent conflicting simultaneous instructor/admin or multi-instructor sessions | Prashaant Mudgala |
| Exam Generation and Variant Management | Preserve generated variant history; support configured exam generation; add randomize, edit, and manage-parameter controls; insert page breaks between exam questions and answer keys during export | Gabriel Sofekun |
| Data Validation and Domain Rules | Prevent duplicate courses and offerings; validate all backend inputs; display exact backend messages in the frontend; prevent duplicate exam names | Khushi Lakshmi Kishan |
| History, Auditing, and Version Control | Add a full changed-action history with timestamps, user, old value, new value, and possible undo; add question version history | Thanmay Gopal |
| Data Architecture, Analytics, and Student Tracking | Make archived data read-only; replace hardcoded upload history with real data; allow students to belong to multiple offerings; clean integration-test data after tests | Kohei Sawabe |
| UI/UX Cleanup, Testing, and Content Counts | Strengthen backend bidirectional connectivity after results/analysis uploads; track which students completed which exam version; coordinate the larger connected workflow cleanup | Ishaan Singh Yadav |

### Workflow and Data-Connectivity Fixes

| Area | Follow-Up Work |
|---|---|
| Shared error handling | Create reusable frontend error functions for distinct error purposes and use them consistently |
| Variant assignment | Improve assignment behaviour so student and variant updates do not require confusing refreshes |
| Connected instructor workflow | Show a clear Course → Offering → Exam → Variant → Result connection through tabs or another consistent workspace |
| Frontend organization | Clean and organize the full instructor workflow as one connected task instead of independent page fixes |
| Question bank assignment | Allow instructors to choose which question banks belong to which course offerings |
| Question bank ownership | Treat original banks as non-editable, allow instructors to duplicate them, and allow other instructors to duplicate shared copies into their own editable copies |

### UI, Navigation, and Aesthetic Cleanup

| Area | Follow-Up Work |
|---|---|
| Archive organization | Move archived records into a shared archive area instead of separate archive sections on every page |
| Empty states | Add useful empty states for courses, banks, exams, variants, results, and other workflow pages |
| Dashboard links | Fix question-bank cards and other dashboard items so they navigate to the corresponding records |
| Import preview | Add CSV previews before saving roster, question, or result imports |
| Dashboard content | Remove placeholder arrows, statements, and checkboxes from dashboard stat cards |
| Status colors | Use grey for archived courses and distinct labels/colors for draft, finalized, exported, archived, and results-uploaded exams |
| Shared design variables | Centralize fonts, shapes, buttons, icons, spacing, and other reusable design tokens |
| Question-bank cards | Fix delete-button overflow and card-layout issues |
| Back navigation | Add back-to-dashboard and back-to-page navigation across workflow screens |
| Sidebar | Replace hardcoded gradients and improve the sidebar blue |
| Spacing | Introduce a consistent spacing scale |
| Product naming | Standardize use of ExamForge instead of mixing names such as MCQ Exam Management |
| Hover feedback | Darken clickable cards, tabs, and buttons on hover |
| Page CSS | Stop unrelated pages from sharing page-specific CSS files |

### User Feedback and Error-Handling Cleanup

| Area | Follow-Up Work |
|---|---|
| Loading states | Add loading indicators for slow pages instead of blank content |
| Destructive actions | Add consistent confirmation modals for archive, delete, finalize, and roster removal |
| Confirmation consistency | Replace mixed native confirm dialogs, custom modals, and missing confirmations with one pattern |
| Result-upload feedback | Warn about missing roster students, invalid variant labels, and incomplete answers |
| Retry actions | Add Retry buttons to failed states instead of only static error messages |
| Login feedback | Add a loading state to the login button |

**Next Steps:**
- Create or update GitHub issues for the assigned cleanup areas.
- Complete assigned PRs according to the Friday/Saturday internal schedule.
- Re-run backend and frontend tests after merges.
- Verify the clean database setup and remove test/demo data leakage.
- Prepare a stable end-to-end workflow for Tuesday peer testing.
- Update this log with Gabriel and Prashaant's individual-cycle details when they are submitted.

---

## Date Range

June 26th, 2026 - July 6th, 2026

---

## Features in the Project Plan Cycle

This cycle focused on finishing the MVP implementation for Feature Set #1 and bringing the major ExamForge workflows together before the project demo. Most of the remaining work was not brand-new feature planning, but integration, bug fixing, PR review, test verification, and cleanup across features that were already close to completion.

| Team Feature | Owner / Main Contributors | Official Feature Set #1 Category | Official Requirement Mapping |
|---|---|---|---|
| 1. Authentication & Roles | Prashaant Mudgala | Authentication & Roles | UR1.1, UR2.1, FR1.1, FR1.2, FR1.3, FR1.4 |
| 2. Basic Dashboards | Prashaant Mudgala, Ishaan Singh Yadav | Basic Dashboards | UR2.3, UR2.5, FR10.1 |
| 3. Export Functionality | Prashaant Mudgala | Export Functionality | UR2.11, UR2.23, FR4.2, FR4.3 |
| 4. Course & Term Management | Khushi Lakshmi Kishan, Ishaan Singh Yadav | Course & Term Management | UR2.5, UR2.18, FR2.1, FR12.1 |
| 5. Student Roster Management | Thanmay Gopal | Course & Term Management / Student Roster | UR2.8, UR2.13, UR2.16, FR2.1, FR6.2 |
| 6. Question Banks & Tagging | Kohei Sawabe | Instructor Input / Question Bank Management | UR2.2, UR2.4, UR2.27, FR3.1, FR3.3, FR3.5, FR3.9 |
| 7. Question Creation | Ishaan Singh Yadav | Question Creation | UR2.3, UR2.4, FR3.3, FR3.4, FR5.1 |
| 8. Question Import | Gabriel Sofekun | Question Import | UR2.4, UR2.25, FR3.2, FR3.3, FR3.4, FR3.5 |
| 9. Answer Key Management | Gabriel Sofekun / Ishaan Singh Yadav | Answer Key Management | UR2.14, FR4.2, FR5.1, FR6.2 |
| 10. Exam Construction | Ishaan Singh Yadav | Exam Construction | UR2.6, UR2.9, FR4.1, FR4.2, FR5.1 |
| 11. Exam Management | Gabriel Sofekun / Ishaan Singh Yadav | Exam Management | UR2.7, UR2.13, UR2.16, FR4.1, FR6.2 |
| 12. Exam Variant Generation | Thanmay Gopal | Exam Variant Generation | UR2.10(a), UR2.10(b), UR2.13, UR2.16, FR4.1, FR4.2, FR6.2 |
| 13. Analysis Tools and Results Upload | Khushi Lakshmi Kishan, Ishaan Singh Yadav | Analysis Tools | UR2.12, UR2.24, FR7.1, FR7.2, FR7.3 |

---

## Remaining Work / Next Steps

The team is now very close to the MVP. There is not much core Feature Set #1 implementation left. The remaining work for the next few days is mainly bug fixing, integration cleanup, database/schema verification, and final demo readiness.

| Area | Remaining Work | Assigned To |
|---|---|---|
| MVP cleanup | Fix small bugs found during final testing and PR review | All members |
| Integration issues | Confirm that the merged features work together cleanly on `dev` | All members |
| Database/schema setup | Verify SQL init scripts and make sure all required tables are created correctly in local, CI, and deployment environments | All members |
| CI/test evidence | Re-run backend and frontend test suites after final merges | All members |
| Dashboard / question bank cleanup | Finish dashboard navigation, question bank count, CSV-only import, and tag/history review cycle | Prashaant Mudgala, reviewed by Ishaan Singh Yadav |
| Exam builder/export follow-up | Finish remaining exam builder export and variant-output cleanup | Assigned team member / reviewers |
| Analysis/results workflow | Verify results upload, similarity analysis, and dashboard integration after final merges | Khushi Lakshmi Kishan, supported by Ishaan Singh Yadav |
| PR review | Continue strict PR reviews so broken or incomplete changes do not enter `dev` before demo | All members |

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-4.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Gabriel Sofekun | 33:58:00 |
| Ishaan Singh Yadav | 36:38:36 |
| Kohei Sawabe | 23:00:30 |
| Prashaant Mudgala | 31:35:00 |
| Khushi Lakshmi Kishan | 14:03:04 |
| Thanmay Gopal | 24:27:37 |
| **Total** | **163:42:47** |

---

## Completed Tasks

| Task ID / PR | Description | Completed By |
|---|---|---|
| Feature 11 / #222 | Available questions for exam construction backend support | Ishaan Singh Yadav |
| Feature 11 / #223 | Attach, list, and remove exam questions from exams | Ishaan Singh Yadav |
| Feature 11 / #224 | Update marks and reorder exam questions | Ishaan Singh Yadav |
| Feature 11 / #225 | Manual builder question selection workflow | Ishaan Singh Yadav |
| Feature 11 / #226 | Order questions, assign marks, and save exam drafts | Ishaan Singh Yadav |
| Feature 11 / #227 | Frontend/API integration and exam builder tests | Ishaan Singh Yadav |
| Feature 11 / #238-#242 | Construction configuration, marking, question pools, and builder controls | Ishaan Singh Yadav |
| #147 | Frontend course management including listing, create/edit/archive/unarchive, and course detail navigation | Khushi Lakshmi Kishan |
| #148 | Frontend course offering management with reusable components and backend integration | Khushi Lakshmi Kishan |
| #149 | Course offering workspace navigation for roster, question banks, exams, analytics, and results | Khushi Lakshmi Kishan |
| #150 | Course archive cascade behavior and backend regression coverage | Khushi Lakshmi Kishan |
| #206 | Analysis base page, CSV result upload, and exam similarity analysis flow | Khushi Lakshmi Kishan, supported/reviewed by Ishaan Singh Yadav |
| #285 | Question import support and related cleanup during this cycle | Khushi Lakshmi Kishan / Gabriel Sofekun |
| #290 | Exam construction configuration frontend and saved configuration defaults | Khushi Lakshmi Kishan, supported/reviewed by Ishaan Singh Yadav |
| Feature 6 / #114, #118, #120, #181 | Question bank CRUD, archive/unarchive, stats, and filter backend work | Kohei Sawabe |
| Feature 6 / #116, #250 | Question bank filter/stats UI and course-scoped bank navigation | Kohei Sawabe |
| Feature 13 / PRs #230, #234, #261-#263, #279 | Exam variant generation pipeline, shuffle/persistence, and student variant assignment wiring | Thanmay Gopal |
| PR #293 | Audit logging for authentication and privileged/destructive actions | Thanmay Gopal |
| PR #299 | Documented UR2.7 variant management MVP scope and added related tests | Thanmay Gopal |
| #288 / PR #298 | Answer key validation workflow, frontend modal, backend endpoint, and validation tests | Gabriel Sofekun |
| #287 / #291 | Variant assignment frontend review/support and implementation support | Gabriel Sofekun |
| N/A | Basic dashboard implementation for instructor/admin workflows | Prashaant Mudgala, reviewed/supported by Ishaan Singh Yadav |
| N/A | Exam DOCX/PDF export and answer key export functionality | Prashaant Mudgala |
| N/A | Authentication and role-based access-control implementation support | Prashaant Mudgala |
| N/A | Cross-feature PR reviews, requested-change follow-ups, CI checks, and MVP readiness review | All members |
| N/A | Reviewed teammates’ PRs and helped identify bugs, missing tests, integration gaps, and data integrity issues before merge | Ishaan Singh Yadav |

---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| Final MVP stabilization | Resolve remaining bugs and integration issues discovered during final testing | All members |
| PR review and merge readiness | Continue reviewing open PRs carefully before approving them into `dev` | All members |
| Dashboard/question bank cleanup | Finish review and bug-fix cycle for dashboard cards, question bank counts, CSV-only import, and tags/history | Prashaant Mudgala, reviewed by Ishaan Singh Yadav |
| Analysis/results workflow | Verify analysis and result upload behavior after integration with other MVP features | Khushi Lakshmi Kishan, supported by Ishaan Singh Yadav |
| Exam construction/export | Confirm exam builder, variant, answer key, and export flows work cleanly together | Ishaan Singh Yadav / Thanmay Gopal / Prashaant Mudgala |
| Database setup | Confirm schema init scripts work from a clean setup | All members |
| Demo readiness | Make sure the MVP can be demonstrated without broken navigation, missing data, or failing tests | All members |

---

## Test Report / Testing Status

The team continued validating the MVP through backend, frontend, CI, and manual workflow checks.

| Area | Evidence |
|---|---|
| Backend full-suite evidence | Full backend suites were repeatedly run during review and integration checks, with hundreds of backend tests passing on the latest reviewed states |
| Backend coverage | Backend coverage remained around the mid-90% range during the final MVP review cycle |
| Frontend full-suite evidence | Full frontend suites were repeatedly run during review, with all frontend test files passing on the latest reviewed states |
| Frontend build evidence | Frontend production builds were also checked during PR review |
| Manual workflow checks | Instructor dashboard/navigation, course and offering flows, question bank and question creation/import, exam builder navigation, exam construction settings, question pools, manual question selection, marks, reorder, draft saving, variant generation/assignment, exports, results upload, and analysis pages |
| PR review checks | Multiple PRs were reviewed strictly for missing tests, broken integration, schema setup issues, stale assumptions, and incomplete edge-case handling |

---

## Overview

This cycle was one of the most intense cycles of the project. The team was very close to the MVP deadline, so the work shifted from isolated feature development into integration, testing, bug fixing, and reviewing each other’s PRs under time pressure. A large amount of work happened in the final few days before the MVP, especially after earlier project planning turned out to be too optimistic and some dependencies became clearer only once features started being integrated.

One challenge this cycle was that parts of the original project plan did not fully match the real implementation order. Several features depended on each other more than expected, so the team had to adjust quickly. Exam construction depended on question banks, question creation, exam management, answer keys, variants, and exports. Analysis depended on results upload, exams, variants, and working dashboard navigation. Because of these dependencies, some members had to help across feature boundaries instead of only working on their originally assigned features.

Ishaan put in a particularly large amount of work this cycle. In addition to owning and implementing major parts of Feature 11 exam construction, he spent long hours reviewing teammate PRs, checking backend and frontend test evidence, reproducing issues locally, and helping identify missing edge cases before merge. He also supported work connected to Prashaant’s dashboard/export features and Khushi’s analysis/course-management-related workflows, especially where integration issues affected the overall MVP. This included reviewing dashboard behavior, question bank count cleanup, analysis/result workflow behavior, exam construction configuration, and cross-feature integration risks. A lot of this work was not just writing code in one feature, but making sure other implementations were safe to merge and would not break the MVP.

Khushi completed a large amount of frontend integration and analysis work, including Course Management, Course Offering Management, offering workspace navigation, results upload, exam similarity analysis, and exam construction configuration support. These workflows were important for making the instructor-side application feel connected instead of like separate pages.

Kohei completed the main Question Bank workflow, including CRUD, archive/unarchive, stats, filters, and question bank UI integration. This work became a core dependency for exam construction, question selection, imports, and dashboard counts.

Thanmay completed major Feature 13 exam variant work, including variant generation, shuffle and persistence, variant UI work, and student variant assignment. Thanmay also added audit logging and clarified MVP scope for variant management.

Gabriel completed and reviewed answer key validation, question import, analytics, and variant-assignment-related work. His reviews helped identify transaction safety, parser validation, performance, and error-handling concerns that improved reliability.

Prashaant worked on dashboard, export, authentication, and role-management functionality. Dashboard and export were especially important near the MVP deadline because they affect the instructor’s main workflow and how completed work is presented during the demo.

Overall, this cycle involved long hours, especially in the final two days before the MVP. The team had to compensate for planning gaps, unexpected integration complexity, and review bottlenecks. However, the major MVP workflows are now mostly complete. The remaining work is mainly bug fixing, schema/database verification, final integration cleanup, and making sure the demo path works cleanly from start to finish.

---

## Meeting Notes

### Meeting 1 - July 6, 2026

| | |
|--|--|
| **Date** | July 6, 2026 |
| **Agenda** | MVP readiness, final Feature Set #1 verification, CI/test evidence, and team log collection |
| **Duration** | Team sync / async check-ins |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:**
- Reviewed the current MVP readiness of the main ExamForge workflows.
- Confirmed that most Feature Set #1 areas were completed, merged, in final review, or being cleaned up.
- Discussed how the final cycle became more integration-heavy than expected because earlier planning underestimated feature dependencies.
- Reviewed the long final push before MVP, including bug fixing, PR reviews, test runs, and cross-feature support.
- Reviewed backend and frontend test evidence for the current `dev` state.
- Discussed remaining cleanup PRs around dashboard behavior, question bank counts, imports, tags, analysis, and exam builder/export flow.
- Continued teammate PR reviews and requested-change follow-ups.
- Collected individual log and Clockify evidence for the team log cycle.

**Bug fix / follow-up items:**
- Continue verifying schema/database initialization because new tables and setup scripts must be present in local, CI, and deployed database environments.
- Continue strict review of dashboard/question bank cleanup and exam builder variant export follow-up PRs.
- Fix remaining small bugs and integration issues found during final testing.
- Keep test evidence current after each merge into `dev`.

**Next Steps:**
- Complete final MVP cleanup and PR reviews.
- Re-run full backend and frontend suites after final merges.
- Confirm database/schema setup before deployment/demo usage.
- Verify that the core demo flow works cleanly end-to-end.
---
## Date Range

June 12th, 2026 - June 18th, 2026

---

## Features in the Project Plan Cycle

| Team feature | Owner | Official Feature Set #1 category | Official requirement mapping |
|---|---|---|---|
| 1. Authentication & Roles | Prashaant Mudgala | Authentication & Roles | UR1.1, UR2.1, FR1.1, FR1.2, FR1.3, FR1.4 |
| 2. Basic Dashboards | Prashaant Mudgala | Basic Dashboards | UR2.3, UR2.5, FR10.1 |
| 3. Export Functionality | Prashaant Mudgala | Export Functionality | UR2.11, UR2.23, FR4.2, FR4.3 |
| 4. Course & Term Management | Khushi Lakshmi Kishan | Course & Term Management | UR2.5, UR2.18, FR2.1, FR12.1 |
| 5. Student Roster Management | Thanmay Gopal | Course & Term Management includes student roster management. Official mapping: UR2.8. | UR2.8, UR2.13, UR2.16, FR2.1, FR6.2 |
| 6. Question Banks & Tagging | Kohei Sawabe | Instructor Input | UR2.2, UR2.4, UR2.27, FR3.1, FR3.3, FR3.9 |
| 7. Question Bank Management | Kohei Sawabe | Question Bank Management | UR2.2, UR2.27, FR3.1, FR3.5 |
| 8. Question Creation | Ishaan Singh Yadav | Question Creation | UR2.3, UR2.4, FR3.3, FR3.4, FR5.1 |
| 9. Question Import | Gabriel Sofekun | Question Import | UR2.4, UR2.25, FR3.2, FR3.3, FR3.4, FR3.5 |
| 10. Answer Key Management | Ishaan Singh Yadav | Answer Key Management | UR2.14, FR4.2, FR5.1, FR6.2 |
| 11. Exam Construction | Ishaan Singh Yadav | Exam Construction | UR2.6, UR2.9, FR4.1, FR4.2, FR5.1 |
| 12. Exam Management | Gabriel Sofekun | Exam Management | UR2.7, UR2.13, UR2.16, FR4.1, FR6.2 |
| 13. Exam Variant Generation | Thanmay Gopal | Exam Variant Generation | UR2.10(a), UR2.10(b), UR2.13, UR2.16, FR4.1, FR4.2, FR6.2 |
| 14. Analysis Tools | Khushi Lakshmi Kishan | Analysis Tools | UR2.12, UR2.24, FR7.1, FR7.2, FR7.3 |

---


## Tasks for Next Cycle

| Issue ID | Description | Assigned To |
|---------|-------------|-------------|
| #114 | Complete the question bank CRUD work | Kohei Sawabe |
| #116 | Question bank list, details, and filters UI | Kohei Sawabe |
| #118 | Question bank stats and move | Kohei Sawabe |
| #120 | Question bank archive and delete | Kohei Sawabe |
| #121 | Question bank controls UI | Kohei Sawabe |
| #123 | Question coverage stats | Kohei Sawabe |
| #181 | Question bank filter | Kohei Sawabe |
| PR#179, PR#180 | Get PR#179 reviewed and merged, then rebase and merge PR#180 | Thanmay Gopal |
| #157, #160, #162 | Open PR for CSV roster import and roster UI (#162 closes #155) | Thanmay Gopal |
|  | Hit M1 deadline (June 19) for Feature 5 | Thanmay Gopal |
|  | Continue teammate PR reviews (2 approvals required for dev) | Thanmay Gopal |
|  | Track all sessions in Clockify from the start of each work block | Thanmay Gopal |
|  | Respond to review feedback on the Feature 8 PR | Ishaan Singh Yadav |
|  | Merge the Feature 8 backend create endpoint after approval | Ishaan Singh Yadav |
|  | Start the next Feature 8 sub-issue for editing and archiving questions | Ishaan Singh Yadav |
|  | Begin planning Feature 10 Answer Key Management | Ishaan Singh Yadav |
|  | Continue reviewing teammate PRs before approving | Ishaan Singh Yadav |
|  | Open and merge PR feature/fr12.1-exam-management | Gabriel Sofekun |
|  | Continue UR12.1 variant management or FR12.4 duplicate exam after team sync | Gabriel Sofekun |
|  | Feature 3: Export Functionality | Prashaant Mudgala |
|  | Feature 14: Analysis Tools | Khushi Lakshmi Kishan |

For the next cycle, the team will work toward Milestone 2 (due June 23rd) and Milestone 3 (due June 30th). By the Milestone 3 deadline, the team plans to finish implementing all of the Feature Set #1 features required for the MVP. Issue IDs below are taken from each member's individual log; where a sub-issue has not been created yet, the ID is left blank.

Prashaant and Khushi did not submit an individual log this cycle, so specific tasks and goals could not be captured for them. For this section, they are expected to complete the features assigned to them in the feature distribution table above: Export Functionality (Prashaant) and Analysis Tools (Khushi).

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-4.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|-------------|-------------|
| Gabriel Sofekun | 13:06:00 |
| Ishaan Singh Yadav | 14:23:08 |
| Kohei Sawabe | 16:52:26 |
| Prashaant Mudgala | 6:53:00 |
| Khushi Lakshmi Kishan | 5:15:52 |
| Thanmay Gopal | 11:23:12 |



---

## Completed Tasks

| Task ID | Description | Completed By |
|---------|-------------|-------------|
| N/A | Finalized the database stack and access pattern: PostgreSQL with parameterized SQL via SQLAlchemy and a repository/DAO pattern | All members |
| N/A | Split Feature Set #1 across the team and set M1, M2, and M3 milestone deadlines | All members |
| N/A | Created milestones, main issues, and sub-issues on the project board with assignees and descriptions | Prashaant Mudgala, Gabriel Sofekun, Kohei Sawabe |
| N/A | Exchanged feature ownership so Features 8, 10, 11 go to Ishaan and Features 9, 12 go to Gabriel | Ishaan Singh Yadav, Gabriel Sofekun |
| N/A | Reviewed the design document against the ER diagram, DFD, and charter | Thanmay Gopal |
| N/A | Reviewed open teammate PRs for Feature 1 authentication and admin instructor accounts | Kohei Sawabe, Khushi Lakshmi Kishan, Gabriel Sofekun, Prashaant Mudgala |
| N/A | Refactored database access to a get_db dependency, decoupling exams.py and updating the exam tests | Gabriel Sofekun |
| N/A | Removed an accidentally committed .env file from the dev branch | Prashaant Mudgala |
| N/A | Merged the Feature 6 question bank schema PR (#139) with a UNIQUE (bank_id, question_id) constraint; closed #113 | Kohei Sawabe |
| N/A | Implemented the Feature 8 backend create-question endpoint (POST /api/v1/banks/{bank_id}/questions) with creation/answer-option schemas, multi-correct-answer support, instructor and bank-ownership checks, and tests; opened the PR | Ishaan Singh Yadav |
| N/A | Reviewed and tested Thanmay's Feature 5 roster API PR | Ishaan Singh Yadav |
| N/A | Implemented the FR12.1 exam view/edit/archive API with unit and integration test coverage (13 unit, 6 integration) | Gabriel Sofekun |
| N/A | Reviewed Ishaan's Feature 8 backend create-question PR (#182) | Thanmay Gopal |
| N/A | Created the Feature 5 parent issue (#155) and sub-issues (#156-#162) on the project board | Thanmay Gopal |

---


## In Progress Tasks / To Do

| Issue ID | Description | Assigned To |
|---------|-------------|-------------|
| #114 | Feature 6: Question bank CRUD and filter, in progress | Kohei Sawabe |
| #116, #118, #120, #121, #123, #181 | Feature 6 and 7: Remaining question bank sub-issues, to do | Kohei Sawabe |
| PR#179, PR#180 | Feature 5: Roster schema and API PRs, in review | Thanmay Gopal |
| #157, #160, #162 | Feature 5: CSV roster import and roster UI, to do | Thanmay Gopal |
| N/A | Feature 13: Exam variant generation, local WIP (M2) | Thanmay Gopal |
| #182 | Feature 8: Backend create-question PR, addressing review feedback | Ishaan Singh Yadav |
| N/A | Feature 10: Answer Key Management and Feature 11: Exam Construction, planning | Ishaan Singh Yadav |
| N/A | Feature 12: Exam management (fr12.1) PR review and merge, awaiting CI fix | Gabriel Sofekun |

---

## Test Report / Testing Status

Testing this cycle was limited, since most of the cycle was spent on Feature Set #1 planning and issue breakdown rather than implementation.

| Team Member | Testing Completed |
|-------------|------------------|
| Kohei Sawabe | Ran the question bank schema tests with `docker compose exec backend pytest tests/`. SQL text tests verify the required columns and FK references in 04_question_bank.sql, and integration tests confirm both question_bank and question_bank_question tables are created with the expected columns. |
| Gabriel Sofekun | Updated the test_exams.py mock class to match the get_db dependency refactor so the exam tests run against the decoupled database access. |
| Ishaan Singh Yadav | Ran the Feature 8 backend tests (8 passed) and a wider backend check (42 passed, 2 skipped, 2 warnings). Also ran the Feature 5 roster schema/API review tests (16 passed) and a wider review check (46 passed, 3 warnings) before approving Thanmay's roster PR. |
| Thanmay Gopal | Ran the roster tests in Docker (4 schema tests and 12 API tests passed) and the full backend suite (100 tests passed with no regressions). |
---

## Overview

This week the team transitioned from the shared Feature 1 authentication work into individual ownership of Feature Set #1. After completing and demoing the login feature, the team finalized its database stack, choosing PostgreSQL with parameterized SQL via SQLAlchemy and a repository/DAO pattern, split Feature Set #1 into 14 features across the 6 members, and set milestone deadlines for M1 (June 19), M2 (June 23), and M3 (June 30).

Most of the cycle went into planning and issue breakdown. The team broke their assigned features into main issues and sub-issues on the project board, with Prashaant, Kohei, and Gabriel setting up the issues, milestones, and assignments for their areas, and Thanmay creating the Feature 5 parent issue (#155) and its sub-issues (#156 to #162). Ishaan and Gabriel exchanged feature ownership, so Ishaan now owns question creation, answer key management, and exam construction, while Gabriel owns question import and exam management; Ishaan also worked out the dependency order and a personal implementation schedule for his features. Thanmay reviewed the design document against the ER diagram, DFD, and charter and supported the Proof of Life demo, Prashaant removed an accidentally committed .env file from the dev branch and reviewed open PRs, and Khushi planned her course management feature while preparing for the June 16 knowledge assessment.

Implementation began toward the end of the cycle. Kohei merged the question bank schema PR (#139), which adds the question_bank and question_bank_question tables along with a UNIQUE (bank_id, question_id) constraint, and moved on to the CRUD work. Ishaan implemented the Feature 8 backend create-question endpoint and opened its PR (#182), Gabriel implemented the FR12.1 exam view/edit/archive API and refactored database access to a get_db dependency, and Thanmay opened the roster schema (#179) and roster API (#180) PRs, both now in review. Several members ran and reviewed tests against these changes, including a full backend suite of 100 passing tests. The next cycle will focus on finishing the remaining M1 work so the dependent M2 and M3 features can follow, keeping the team on track for the June 30 completion deadline ahead of the MVP presentation on July 7.

---

## Meeting Notes

### Meeting 1 - June 12th, 2026

| | |
|--|--|
| **Date** | June 12th, 2026 |
| **Agenda** |  |
| **Duration** | 11:30 am - 1:17 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- The group decided to use PostgreSQL with parameterized SQL via SQLAlchemy and a repository/DAO pattern for managing database access. This protects against SQL injection while keeping the database layer organized and maintainable.
- Using AI to distribute the features. Make minimal dependencies for each feature per student.

**Bug fix:** 
- database testing bug: instructor accounts are hard-coded and the test cases depend on them, so deleting an instructor account makes the tests fail.

**Next Steps:** (To be done by )
- Check progress on kanban board
- Agenda for next meeting

---

### Meeting 2 - June 13th, 2026

| | |
|--|--|
| **Date** | June 13th, 2026 |
| **Agenda** | Decide on project break-down, Fill up the Kanban board, AOB |
| **Duration** | 1:00 pm - 3:10 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- Decided to create issues based on the allocated features and user requirements, and break them down into sub-issues. Each team member is responsible for creating the sub-issues for their assigned feature, with each sub-issue corresponding to a PR.
- Naming convention: Based on the document provided on Canvas, main issue titles will follow the format "Feature [number]: [description of the new functionality or major update]."
- PR rule: PRs should be limited to at most 500 lines of code to keep them reviewable.
- Milestones: Features that other milestones depend on (M1) must be reviewed and merged by June 19th. All M2 features by June 23rd. All M3 features by June 30th.
- Team deliberates on distributing the tasks to ensure teammates are not just busy during some milestones.
- Whenever someone pushes a PR, they should also review another open PR.

**Bug fix:** 


**Next Steps:** (To be done by )
- Create sub issues that are derived from Main issue and add: Milestone, Assignee, Kanban board, and Description

---

### Meeting 3 - June 15th, 2026

| | |
|--|--|
| **Date** | June 15th, 2026 |
| **Agenda** | Preparation for quiz |
| **Duration** | 11:00 am - 11:56 am |
| **Attendance** | Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Thanmay Gopal |

**Notes:** 
- Create individual log and push to personal branch by 5pm June 15th.
- Discussed the questions for tomorrow's quiz.

**Bug fix:** 

**Next Steps:** (To be done by )

### Meeting 4 - June 16th, 2026

| | |
|--|--|
| **Date** | June 16th, 2026 |
| **Agenda** | Naming convention discussion |
| **Duration** | 10:55 am - 11:45 am |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- Naming convention for subissues. Concluded following:
  - Main issue: Feature [feature number] : functionality
  - Sub-issue: Feature [feature number] : functionality
    - Description: Include corresponding FR, UR from the requirements in Draft Plan tab + acceptance criteria
- Remind creating main issues and sub-issues.

**Bug fix:** 

**Next Steps:** (To be done by )

### Meeting 5 - June 19th, 2026

| | |
|--|--|
| **Date** | June 19th, 2026 |
| **Agenda** | Naming convention discussion |
| **Duration** | 3:00 pm - 4:00 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Khushi Lakshmi Kishan |

**Notes:** 
- Implementation updates from team members:
  - Ishaan Singh Yadav: currently working on Feature 13, has one sub-task left to implement.
  - Kohei Sawabe: left with two sub-issues to complete Feature 6, and has added two additional sub-issues.
  - Gabriel Sofekun: worked on two subtasks of Feature 12.
  - Khushi Lakshmi Kishan: currently working on Feature 8 subtasks.
- Everyone should check the official feature set and make sure they focus on the subtasks in the feature set before implementing the rest of the subtasks the team came up with. The team agreed to focus on the official feature set first, then work on the document.

**Bug fix:** 
- N/A

**Next Steps:** (To be done by )
- Check in on Tuesday, June 23rd, 2026.

---

## Date Range

June 5th, 2026 - June 11th, 2026

---

## Features in the Project Plan Cycle

1. Completing Feature 1: Shared Login, Authentication, and Role-Based Access Control.
2. Implementing backend login, JWT utilities, RBAC helpers, and authentication database support.
3. Connecting frontend authentication to backend login endpoints.
4. Adding authentication test coverage for login, JWTs, RBAC helpers, and database seed validation.
5. Preparing the login feature for the proof-of-life demo.

---

## Associated Tasks from Project Board

| Task ID | Description | Feature | Assigned To | Status |
|---------|-------------|---------|-------------|--------|
| #60 | Frontend authentication and API integration | Login / Auth | Prashaant Mudgala | Completed |
| #80 | JWT utility functions and tests | Login / Auth | Kohei Sawabe | Completed |
| #82 | Backend RBAC route protection helpers | Login / Auth | Ishaan Singh Yadav | Completed |
| #84 | Authentication testing suite and API documentation validation | Login / Auth | Gabriel Sofekun | Completed |
| #87 | User/authentication database schema and seed users | Login / Auth | Thanmay Gopal | Completed |
| #90 | Real backend login API and integration tests | Login / Auth | Khushi Lakshmi Kishan | Completed |

---

## Tasks for Next Cycle

| Task ID | Description | Assigned To |
|---------|-------------|-------------|
| N/A | Create roadmap, milestones, and critical path for Feature Set #1 | All members |

The team has already divided Feature Set #1 Tasks into 13 major features so that each individual member can own up one entire feature. For the Proof of Life demo, everyone contributed to working towards Feature 1 which was Login (Authentication and Authorization). For next cycle, we have decided to meet up after our presentation to create a roadmap with milestones and determine critical path for our project and plan in a way where each team member takes up 2 Features with all functional requirements under that feature to do entirely which will cover Backend, Frontend, and Database for that entire feature. This way, work will be divided equally among 6 members and with a milestone plan ahead, it will be much more neater to keep track of all issues and tasks in the future. 

As of now, we don't have allocated Task IDs for the tasks we will be working on, so that is kept blank until we discuss during the meeting and create all issues and take up responsibilities for the first set of tasks from Feature Set #1. 

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-3.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|-------------|-------------|
| Gabriel Sofekun | 16:57:58 |
| Ishaan Singh Yadav |  15:46:13 |
| Kohei Sawabe | 18:38:08 |
| Prashaant Mudgala | 16:42:39 |
| Khushi Lakshmi Kishan | 13:52:47 |
| Thanmay Gopal | 10:13:12 |


---

## Completed Tasks

| Task ID | Description | Completed By |
|---------|-------------|-------------|
| #60 | Frontend authentication and API integration | Prashaant Mudgala |
| #80 | JWT utility functions and tests | Kohei Sawabe |
| #82 | Backend RBAC route protection helpers | Ishaan Singh Yadav |
| #84 | Authentication testing suite and API documentation validation | Gabriel Sofekun |
| #87 | User/authentication database schema and seed users | Thanmay Gopal |
| #90 | Real backend login API and integration tests | Khushi Lakshmi Kishan |
| N/A | Fix login UI so users do not select separate Instructor/Admin login buttons | Prashaant Mudgala |
| N/A | Add admin ability to create instructor accounts after login | Prashaant Mudgala |

---

## In Progress Tasks / To Do

The following are bug fixes.

| Task ID | Description | Assigned To |
|---------|-------------|-------------|
| N/A | Create roadmap, milestones, and critical path for Feature Set #1 | All members |

---

## Test Report / Testing Status

Authentication testing was completed across backend utilities, database schema validation, login API integration, and frontend authentication support.

| Team Member | Testing Completed |
|-------------|------------------|
| Ishaan Singh Yadav | Tested RBAC helpers locally using Docker. `docker compose run --rm backend pytest tests/test_auth_utils.py -v` passed with 19 auth utility tests. Full backend test run also passed with 23 total tests. |
| Gabriel Sofekun | Ran `pytest -v tests/test_auth.py`, with 6/6 tests passing. Also ran `pytest --cov=app tests/` and reported 95% application logic coverage. |
| Kohei Sawabe | Ran JWT utility tests using `docker compose exec backend pytest tests/test_jwt_utils.py`. Tests covered valid token creation, invalid inputs, valid decoding, malformed tokens, and expired token rejection. |
| Thanmay Gopal | Ran `python3 -m pytest tests/test_auth_database.py -v` to validate authentication database schema, seed users, bcrypt usage, inactive user flag, and SQL compatibility. |
| Khushi Lakshmi Kishan | Ran Docker-based integration tests against the real PostgreSQL database using `docker compose exec backend pytest tests/test_login.py -v`. Tests covered admin login, instructor login, unknown email, incorrect password, deactivated user, invalid email format, and missing required fields. |

---

## Overview

This week, the team focused on completing Feature 1, which was the shared login, authentication, and role-based access control feature for the proof-of-life demo. The feature was divided so that each member could work on a separate part without blocking the others.

Thanmay completed the database foundation by creating the shared user table, adding role validation, seeding active admin and instructor users, and adding an inactive user for testing. Kohei added the JWT helper functions for creating and decoding tokens. Ishaan added backend authorization helpers for instructor-only access, owner-only access, and admin-or-owner access. Khushi implemented the real backend login route, password verification, request/response schemas, database connection helper, and integration tests. Gabriel added the authentication testing suite and validation coverage. Prashaant completed the frontend login flow, AuthContext, protected route setup, API client, localStorage session handling, and automatic logout behavior.

By the end of the cycle, the main authentication pieces were completed separately and tested. The next cycle will focus on the Proof of Life demo, fixing remaining login UI/authentication issues, adding admin account creation, and planning the next Feature Set #1 roadmap.

---

## Meeting Notes

### Meeting 1 - June 5th, 2026

| | |
|--|--|
| **Date** | June 5th, 2026 |
| **Agenda** | Finalize Design video submission + First coding phase work breakdown |
| **Duration** | 10:16 am - 11:43 am |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- Discussed to not merge individual and team logs to dev branch and create a new branch called logs branch just for all logs.
- Divide work into respective features and set internal deadlines to start development by the next meeting.
- Prioritize Feature setup (choose which to do first) and create issues in order.

**Additional Tasks:**
- Finish video  - Ishaan
- Set up a logs branch as the main branch for individual and team logs. - ishaan
- Code review Docker setup branch (Kohei and Gabi)
- Complete PR split (backend bootstrap) - Prashaant
- Edit database schema Saturday night (6th June, 2026) - Khushi and Ishan
- Complete feature list below - Thanmay
- Automation agent to create log PR’s - Ishaan

**Bug fix:** 
- frontend port is doesn’t fetch data

**Next Steps:** (To be done by 3:30 pm on 7th June, 2026)
- Clean and split up the Docker PR
- Create logs branch and move every individual and team log from dev branch to logs branch
- Manually add the schema structure

**Feature list**

1. Authentication and Role-Based Access Control: Users need to log in securely, and the system must separate instructor and administrator permissions.
2. Administrator Dashboard: Admins need a dashboard to manage instructor accounts, permissions, and platform access.
3. Instructor Dashboard: Instructors need a main hub to view courses, exams, results, analytics, and quick actions.
4. Course Management: Instructors should be able to create, edit, view, and organize courses.
5. Course Offering Management: The system should track specific course runs, such as term, year, and section.
6. Question Bank Management: Instructors need reusable question banks organized by course, topic, difficulty, and source.
7. Question Creation and Editing: The system should allow instructors to create MCQs, edit question text, set difficulty, topic, and learning outcomes.
8. Answer Option Management: Each question needs answer choices, correct answer marking, and default labels like A, B, C, and D.
9. Exam Builder: Instructors should be able to build exams by selecting questions from question banks.
10. Exam Question Ordering and Marks: The system should let instructors reorder questions and assign marks for each question.
11. Exam Variant Generation: The system should generate multiple shuffled versions of the same exam.
12. Answer Key Generation: Each variant needs its own correct answer key because question and option order may change.
13. Exam Preview: Instructors should be able to preview exams and variants before exporting them.
14. PDF Export: The system should export printable exam PDFs and separate answer key PDFs.
15. Result CSV Upload: Instructors should upload marked-result CSV files from an external scanner or marking process.
16. CSV Validation and Error Handling: The system should check uploaded files for missing columns, invalid variants, duplicate students, or formatting errors.
17. Student Record Storage: Student information should be stored from result files, but students should not log into the system.
18. Student Exam Result Storage: The system should store each student’s total score, percentage, exam, and variant written.
19. Student Question Response Storage: The system should store each student’s selected answer, correctness, and marks for every question.
20. Analytics Dashboard: Instructors should see class average, median, highest score, lowest score, and score distributions.
21. Question Performance Analysis: The system should identify weak questions by showing how students performed on each question.
22. Grade and Report Export: Instructors should export results and analysis as CSV or report files for records.
23. Testing Suite: The project should include backend and frontend tests for login, exams, variants, CSV uploads, scoring, analytics, and exports.

---

### Meeting 2 - June 7th, 2026

| | |
|--|--|
| **Date** | June 7th, 2026 |
| **Agenda** | Proof of Life planning and work division |
| **Duration** | 3:30 pm - 5:54 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- Discussed how to divide the feature set and proceed with the application - Iterative vs Incremental development.
- Decided to create files inside the skeleton folder set as we need while developing.
- Work on different branches at the same time.
- Discussed and worked on a basic plan to divide work in pairs as following:
  - Pair 1 - Prashaant + Kohei
  - Pair 2 - Ishan + Gabi
  - Pair 3 - Khushi + Thanmay
- Each pair has to deliver the deliverables in 3 pre-planned phases.

**Bug fix:** 
- N/A

**Next Steps:** (To be done by )
- Start with Phase 1 as follows by Tuesday morning before meeting with Scott:

**Pair 1 (Auth & App Shell)**
- Set up authentication (login/register).
- Create a user/course database schema.
- Add React routing, protected routes, and login page.

**Pair 2 (Question Banks)**
- Create a question bank database schema.
- Implement basic question bank create/list APIs.
- Build question banks page.

**Pair 3 (Exams)**
- Create exam database schema.
- Implement basic exam create/list APIs.
- Build exams page.

**Phase 1 Goal**
- Users can log in.
- Question Banks page loads.
- Exams page loads.
- End-to-end "proof of life" working in Docker.

- Update the individual log accordingly after working on phase 1 and keep it ready and merged before the meeting with Scott.

---

### Meeting 3 - June 9th, 2026

| | |
|--|--|
| **Date** | June 9th, 2026 |
| **Agenda** | Review of Current Progress |
| **Duration** | 10:00 am - 12:31 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- Update the Kanban board and ClickUp based on the current progress.
- Talk to the professor about whether we can re-design the design documents based on the feedback and rubric.
- Auth Utils get_current_user done by Kohei needs to be modified and Exam and Result tests done by Khushi needs to reflect those changes once done.
- Review the new Feature Set #1 posted by the professor and match it to ours based on whatever might be missing and also review the Requirements list posted by the professor to do the same.
- Update team logs regularly not just once a week. It needs to be updated after every PR merge and every task done by members.
- Try exploring YouTrack for tracking instead of duplicating tasks.
- Make sure the plan connects everything within the phase and subtasks clearly.
- Focus on thinking about the requirements and deliverables. Only user requirements are listed but there are more on the requirements list that we can refer to.
- Make sure everyone owns a feature and not like there are half the people just doing backend and half just doing frontend.

**Bug fix:** 
- Fix requested review on PRs and re-request for review.
- Delete the tests file that is inside the app folder and move it to the outside app.

**Next Steps:** 
- Work on the Proof of Life presentation until Friday from Tuesday onwards.
- Re-design the design documents after Friday.
- Test the schemas that we worked on as it is important to deploy.
- Connect sql tables to the database as they are not connected as of now.
- Plan to build feature set #1 by July 7th by dividing work equally among all 6 members.

---

### Meeting 4 - June 10th, 2026

| | |
|--|--|
| **Date** | June 10th, 2026 |
| **Agenda** | Prepare for Proof of Life |
| **Duration** | 7:00 pm - 7:50 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- Checked on everyone’s progress and set an internal deadline of 11:59 pm on June 10th, 2026 so that in the next meeting we can check up everyone’s workflow. This is for the Proof of Life presentation on Friday.
- Review everyone’s PRs by 10 am on June 11th, 2026 and make all requested changes by 12 pm so that we can have a final walkthrough at 3:30 pm.

**Bug fix:** 
- N/A

**Next Steps:**
- Complete the current assigned tasks for Feature 1 by 11:59 pm.

---

### Meeting 5 - June 11th, 2026

| | |
|--|--|
| **Date** | June 11th, 2026 |
| **Agenda** | Finalizing workflow for Proof of Life |
| **Duration** | 3:30 pm - 5:43|
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** 
- Discussed the changes made after changes were requested on backend PRs which were then made and merged accordingly.
- Frontend was worked to integrate with the backend functionality and call the endpoints upon clicking the button.
- Admin should be able to create instructor accounts after login. Right now, we only have functionality for logging in as an instructor/ admin but an admin should be able to create an account as well for the demo.
- No forgot password option available for instructors right now. That should be available.

**Bug fix:** 
- Instructor and Admin have different login on the UI but the login with the right credentials work anywhere instead of just role specific login. Therefore, remove the option to click on the role in the UI.
- Exams endpoint is not authenticated.

**Next Steps:**
- Work on admin being able to create an instructor account as well.

---

## Date Range

May 30th, 2026 - June 4th, 2026

---

## Features in the Project Plan Cycle

1. Finalizing design documentation and architecture diagrams.
2. Reviewing and updating ER, UML, DFD, Use Case, System Architecture and Prototypes.
3. Preparing and recording the design document video presentation.
4. Setting up Docker infrastructure and shared development environment.
5. Cleaning and standardizing individual/team logs and GitHub workflow.

---

## Associated Tasks from Project Board

| Task ID | Description | Feature | Assigned To | Status |
|---------|-------------|---------|-------------|--------|
| #11 | Create ER Diagram | Design documentation | Khushi Laskhmi Kishan, Ishan Singh Yadav | Completed |
| #12 | Create UML Diagram | Design documentation | Khushi Laskhmi Kishan, Ishan Singh Yadav | Completed |
| #13 | Create System Architecture Diagram | Design documentation | Khushi Laskhmi Kishan, Ishan Singh Yadav | Completed |
| #7 | Create Data Flow Diagram Level 0 | Design documentation | Kohei Sawabe, Thanmay Gopal | Completed |
| #8 | Create Data Flow Diagram Level 1 | Design documentation | Kohei Sawabe, Thanmay Gopal | Completed |
| #10 | Create Use Case | Design documentation | Prashaant Mudgala, Gabriel Sofekun | Completed |
| #9 | Create Figma Prototype (Mock ups) | Design documentation | Prashaant Mudgala, Gabriel Sofekun | Completed |
| #29 | Design Documentation | Design documentation | All members | Completed |
| PR #34 | Docker Infrastructure setup | Docker | Prashaant Mudgala | Completed |
| # N/A | Cleaning and splitting up the Docker PR | Docker | Prashaant Mudgala | In Progress |
| #46 | Setting up the schemas | Docker | Ishan Singh Yadav, Khushi Lakshmi Kishan | To Do |

---

## Tasks for Next Cycle

| Task ID | Description | Estimated Time (hrs) | Assigned To |
|---------|-------------|----------------------|-------------|
| # N/A | Cleaning and splitting up the Docker PR | 2 hours | Prashaant Mudgala |
| #46 | Setting up the schemas | 2 - 3 hours | Ishan Singh Yadav, Khushi Lakshmi Kishan | 


---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-2.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|-------------|-------------|
| Gabriel Sofekun | 18:45:00 |
| Ishaan Singh Yadav | 07:35:00  |
| Kohei Sawabe | 18:49:20 |
| Prashaant Mudgala | 6:22:00 |
| Khushi Lakshmi Kishan | 13:37:53 |
| Thanmay Gopal | 01:51:01 |


---

## Completed Tasks

| Task ID | Description | Completed By |
|---------|-------------|-------------|
| #11 | Create ER Diagram | Khushi Laskhmi Kishan, Ishan Singh Yadav 
| #12 | Create UML Diagram | Khushi Laskhmi Kishan, Ishan Singh Yadav 
| #13 | Create System Architecture Diagram | Khushi Laskhmi Kishan, Ishan Singh Yadav 
| #7 | Create Data Flow Diagram Level 0 | Kohei Sawabe, Thanmay Gopal 
| #8 | Create Data Flow Diagram Level 1 | Kohei Sawabe, Thanmay Gopal
| #10 | Create Use Case | Prashaant Mudgala, Gabriel Sofekun 
| #9 | Create Figma Prototype (Mock ups) | Prashaant Mudgala, Gabriel Sofekun 
| #29 | Design Documentation | All members 
| PR #34 | Docker Infrastructure setup | Prashaant Mudgala 

---

## In Progress Tasks / To Do

| Task ID | Description | Assigned To |
|---------|-------------|-------------|
| # N/A | Cleaning and splitting up the Docker PR | Prashaant Mudgala 
| #46 | Setting up the schemas | Ishan Singh Yadav, Khushi Lakshmi Kishan 

---

## Test Report / Testing Status

N/A

---

## Overview

This week, the team focused on completing the design phase of the project. The ER diagram, UML diagram, system architecture, DFD Level 0, DFD Level 1, Use Case Diagram, and prototype mockups were reviewed, corrected, and aligned with one another. A major focus was making sure that the diagrams reflected the same system workflow and data model, especially around exam creation, variants, result uploads, question banks, analytics, and user roles.

The team also met with Scott and received feedback on improving the clarity of the UML and written documentation. Based on this feedback, the team added explanations for the purpose of the ER entities, UML classes, and relationships so the design document would be easier for professors and TAs to understand.

The design document was finalized and submitted. After submission, the team shifted focus toward preparing the design video. Slides were created, sections were divided among members, and the final video was recorded. GitHub workflow improvements, duplicate cleanup, log naming conventions, and Docker infrastructure setup were also completed or moved into review.

The next cycle will focus on completing Docker/environment setup, starting feature development, continuing PR reviews, maintaining logs, and addressing any feedback from the design document or video submission.

---

## Meeting Notes

## Meeting Notes

### Meeting 1 - May 30, 2026

| | |
|--|--|
| **Date** | May 30, 2026 |
| **Agenda** | Design planning discussion |
| **Duration** | 3:00 pm - 4:21 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan |

**Notes:**
- Reviewed the current progress of everyone's design documents.
- Discussed how the first drafts would be completed and how future meetings would be structured.
- Established the Team Log cycle:
  - Cycle structure: Friday → Thursday.
  - Create Team Log PR by Friday 11:59 pm in `team-logs.md`.
  - Update new date ranges above previous logs.
  - Merge Team Log by Friday 11:59 pm.
- Established the Personal Log cycle:
  - Update logs regularly in the same markdown file.
  - Push updates twice per week to dev:
    - Friday → Monday:
      - Create PR by Monday 11:59 pm.
      - Merge by Tuesday 11:59 pm.
    - Tuesday → Thursday:
      - Create PR by Thursday 11:59 pm.
      - Merge by Friday 12:00 pm.

**Additional Tasks:**
- Complete the first draft of all design documents by 12:00 pm on Sunday, May 31, 2026.

**Next Steps / Action Items:**
- Give individual feedback for every draft by 4:00 pm on Sunday, May 31, 2026.
- Complete the final draft of all design documents by 3:00 pm on Monday, June 1, 2026.

---

### Meeting 2 - June 1, 2026

| | |
|--|--|
| **Date** | June 1, 2026 |
| **Agenda** | Design planning draft evaluation |
| **Duration** | 4:00 pm - 5:51 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:**

- **DFD Level 1 Changes**
  - Add External Authentication using JWT.
  - Use strict DFD symbols instead of arrows.

- **Use Case Diagram Changes**
  - Merge Export Exam and Export PDF.
  - Instructor should review imported results, including imported marked results.
  - Swap incorrect <<include>> and <<extend>> relationships.
  - Connect Instructor to primary use cases rather than extended use cases.

- **Prototype Changes**
  - Make login/sign-up larger and centered.
  - Apply blue colour theme.

- **Admin Changes**
  - Add written logout button.

- **Dashboard Changes**
  - Add hide/show functionality for each section.
  - Implement Spotify Wrapped style exam statistics.
  - Reflect ER diagram workflow within the dashboard.
  - Make pages less busy and easier to use.
  - Maintain consistent page margins.

- **Question Bank Changes**
  - Add tags showing which previous exams questions belong to.
  - Allow instructors to archive question banks instead of deleting them.
  - Keep difficulty as instructor-assigned metadata.
  - Analytics should display student performance rather than question difficulty.

- **ER Diagram Changes**
  - Add score and percentage fields for grades to match the prototype.

- **Questions for Scott**
  - Does the UML diagram look acceptable despite being visually complex?
  - Does the DFD use every component represented in the ER Diagram?
  - If new features are added later, do all diagrams need to be updated?

- **Scott's Feedback**
  - UML is acceptable.
  - Document the purpose of every table and relationship.
  - Use a 3×3 or 4×4 presentation layout or dashboard during meetings.
  - Documentation must always reflect the implemented system; diagrams should be updated whenever features change.

**Additional Tasks:**
- Complete all design revisions by 9:00 am on June 2, 2026.

**Next Steps / Action Items:**
- Meet with Scott at 9:50 am.
- Hold a team meeting after the Scott meeting.
- Build Docker so all team members share the same development environment by Friday.

---

### Meeting 3 - June 2, 2026

| | |
|--|--|
| **Date** | June 2, 2026 |
| **Agenda** | Design discussion final phase |
| **Duration** | 10:28 am - 2:50 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:**

- **Completed Design Documentation Tasks**
  - Explained ER entities and UML classes within the documentation for easier understanding by professors and TAs (Khushi and Ishaan).
  - Matched the Use Case Diagram and Prototype mockups to the ER Diagram (Prashaant, Thanmay, Gabriel, Khushi).
  - Matched DFDs to the ER Diagram (Kohei).
  - Updated document log information based on Scott's feedback (Prashaant).
  - Created mockup images and workflow descriptions (Gabriel).
  - Prepared the final submission document (Khushi).

- **Additional Completed Tasks**
  - Planned the design video and divided responsibilities.
  - Completed GitHub workflow fixes.
  - Identified and removed duplicate content (Prashaant).
  - Cleaned up existing logs (Khushi and Prashaant).
  - Created individual log labels, team log labels, and a consistent naming convention (Prashaant).
  - Completed Docker infrastructure setup (Prashaant).

**Next Steps / Action Items:**
- Prepare video slides (Gabriel).
- Record the design video before Friday.
- Ishaan will edit and compile the final video.
- Entire team will participate in recording.

---

## Date Range

May 24, 2026 - May 29, 2026

---

## Features in the Project Plan Cycle

1. Establishing repository architecture and workflow (dev branch, PR template, merge rules)
2. Finalizing project planning documentation and requirements
3. Defining UI/system constraints and creating design diagrams (UML, ER, DFD, Use Case, Mockups)
4. Project planning video presentation and script
5. Setting up project management infrastructure (Kanban board, GitHub Issues)

---

## Associated Tasks from Project Board

| Task ID | Description | Feature | Assigned To | Status |
|---------|-------------|---------|-------------|--------|
| N/A | Repository architecture and workflow setup (dev branch, PR template, merge rules) | Establishing repository architecture | Gabriel Sofekun | Completed |
| N/A | Finalize planning document | Finalizing project planning | All members | Completed |
| #12 | Create UML Diagrams | Defining UI/system constraints | Ishaan Singh Yadav | In Progress |
| #11 | Create ER Diagram | Defining UI/system constraints | Ishaan Singh Yadav / Khushi Lakshmi Kishan | In Progress |
| #7 | Create Data Flow Diagram Level 0 | Deployment architecture | Kohei Sawabe | In Progress |
| #8 | Create Data Flow Diagram Level 1 | Deployment architecture | Kohei Sawabe / Thanmay Gopal | In Progress |
| N/A | Use Case Diagram and Prototype (Figma mockups) | Defining UI/system constraints | Prashaant Mudgala / Gabriel Sofekun | In Progress |
| N/A | Video Presentation and Script Creation | Project planning | All members | Completed |

*Alternatively, include image of the project board with tasks and status:*

---

## Tasks for Next Cycle

| Task ID | Description | Estimated Time (hrs) | Assigned To |
|---------|-------------|----------------------|-------------|
| #12 | Continue and finalize UML Diagrams | TBD | Ishaan Singh Yadav / Khushi Lakshmi Kishan |
| #11 | Continue and finalize ER Diagram | TBD | Ishaan Singh Yadav / Khushi Lakshmi Kishan |
| #7 | Complete and finalize DFD Level 0 | TBD | Kohei Sawabe / Thanmay Gopal |
| #8 | Complete and finalize DFD Level 1 | TBD | Kohei Sawabe / Thanmay Gopal |
| #10 | Complete and finalize Use Case Diagram | TBD | Prashaant Mudgala / Gabriel Sofekun |
| #9 | Complete and finalize Figma Mockups (Prototype) | TBD | Prashaant Mudgala / Gabriel Sofekun |
| N/A | Create system testing using GitHub Actions | TBD | Gabriel Sofekun |
| N/A | GitHub repository documentation and diagrams | TBD | Gabriel Sofekun |
| N/A | Review teammates' PRs and provide feedback | TBD | All members |
| N/A | Set up dashboard and maintain individual log branches | TBD | All members |


---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|-------------|-------------|
| Gabriel Sofekun | See individual Clockify report (gabriel_clockify_0524.jpg) |
| Ishaan Singh Yadav | 2:25:01 |
| Kohei Sawabe | See individual Clockify report (kohei-1-clockify.png) |
| Prashaant Mudgala | 4:16:00 |
| Khushi Lakshmi Kishan | 9:15:00 |
| Thanmay Gopal | N/A |

Prashaant Clockify Report (May 24 - May 29, 2026): [prashaant_clockify image - to be added]

Additional individual Clockify reports: `docs/weekly logs/Clockify/` [see individual log files]

---

## Completed Tasks

| Task ID | Description | Completed By |
|---------|-------------|-------------|
| N/A | Created merge rules for main (5 approvals) and dev (2 approvals) | Gabriel Sofekun |
| N/A | Created dev branch and PR template | Gabriel Sofekun |
| N/A | Finalized the planning document | All members |
| N/A | Group meeting to define strengths, skills, and work areas | All members |
| N/A | Set up individual git branches and Clockify logging | Gabriel Sofekun |
| N/A | Set up Kanban project board and created GitHub Issues for all design deliverables | Kohei Sawabe |
| N/A | Reviewed and approved PR: dev branch setup and PR template | Kohei Sawabe |
| N/A | Contributed to project planning video and requirements discussion | All members |
| N/A | Team Log Creation - Week 1 | Prashaant Mudgala |
| N/A | Completed Project Planning Video | All members |

---

## In Progress Tasks / To Do

| Task ID | Description | Assigned To |
|---------|-------------|-------------|
| #12 | Create UML Diagrams | Ishaan Singh Yadav / Khushi Lakshmi Kishan |
| #11 | Create ER Diagram | Ishaan Singh Yadav / Khushi Lakshmi Kishan |
| #7 | Create Data Flow Diagram Level 0 | Kohei Sawabe / Thanmay Gopal |
| #8 | Create Data Flow Diagram Level 1 | Kohei Sawabe / Thanmay Gopal |
| #10 | Use Case Diagram| Prashaant Mudgala / Gabriel Sofekun |
| #9 | Prototype (Figma mockups) | Prashaant Mudgala / Gabriel Sofekun |

---

## Test Report / Testing Status

N/A

---

## Overview

The team focused on establishing the technical and organizational foundation of the project. Repository workflow was put in place with a dev branch, PR template, and merge approval rules (5 approvals for main, 2 for dev). The planning document was finalized, and a project planning video was recorded and completed. Design work is underway across all pairs: Prashaant and Gabriel are working on the Use Case Diagram and Figma Prototype, Ishaan and Khushi are working on UML and ER diagrams, and Kohei and Thanmay are working on DFD Level 0 and Level 1. The Kanban board has been populated with GitHub Issues for all design deliverables.

The next cycle will focus on completing and finalizing all design architecture diagrams, setting up system testing via GitHub Actions, continuing GitHub repository documentation, and ensuring all individual and team logs are maintained consistently (team log pushed 2x/week to dev, individual logs pushed 1x/week).

---

## Meeting Notes

### Meeting 1 - May 20, 2026

| | |
|--|--|
| **Date** | May 20, 2026 |
| **Agenda** | Work on Team Charter and Requirements Brainstorming |
| **Duration** | 3:00 pm - 5:30 pm |
| **Attendance** | Ishaan Singh Yadav, Thanmay Gopal, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan |

**Notes:** Everyone agreed to the set of rules discussed before putting on the team charter. Everyone contributed towards the team charter. Everyone collectively worked on listing the functional and non-functional requirements for the requirements listing brainstorming assignment.

**Next Steps / Action Items:** Finalize team charter; continue requirements brainstorming.

---

### Meeting 2 - May 23, 2026

| | |
|--|--|
| **Date** | May 23, 2026 |
| **Agenda** | Project Planning |
| **Duration** | 3:35 pm - 5:50 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan (Thanmay Gopal absent) |

**Notes:** Worked and discussed: project purpose, UVP, high-level risks, technical requirements, user requirements, non-functional requirements, functional requirements, assumptions and constraints. Project Planning Video next steps discussed: teamwork planning and anticipated hurdles, summary milestones schedule, recording the video.

**Next Steps / Action Items:** Create Kanban and issues. Create necessary active branches. Plan design architecture (system context diagram, component diagram, class diagram, sequence diagram, activity diagram, deployment diagram, DFD, user flow). Create Discord bot to track meeting minutes. Prototype the web interface.

---

### Meeting 3 - May 25, 2026

| | |
|--|--|
| **Date** | May 25, 2026 |
| **Agenda** | Project Planning |
| **Duration** | 9:00 am - 11:40 am |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** Discussed meetings vs. work sessions. Completed draft project planning requirements. Project Planning Video next steps: meet and record video on May 26 at 9am. Set up Clockify and GitHub individual time logs.

**Next Steps / Action Items:** Create Kanban and issues. Create necessary active branches. Plan design architecture. Ask Scott how individual time logs can be tracked without creating a branch per week.

---

### Meeting 4 - May 26, 2026

| | |
|--|--|
| **Date** | May 26, 2026 |
| **Agenda** | Project Planning |
| **Duration** | 9:00 am - 11:50 am (TA meeting 11:55 am - 12:15 pm) |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** Decided to create 1 branch per week for individual logs with the whole team pushing into it, and 1 branch per week for team logs. Decided to use a branch per person for individual logs (reuse and re-merge the same branch weekly). Agreed to add comments to code and follow log templates for PRs and team logs. Decided not to use randomness for variant question generation. Noted standard exam format requirement.

**Next Steps / Action Items:** Create Kanban and issues. Design architecture assignments: Gabriel and Prashaant (Figma Prototype and Use Cases), Khushi and Ishaan (ER, UML, and System Architecture), Thanmay and Kohei (DFD 0 and DFD 1). Record planning video on May 26.

---

### Meeting 5 - May 29, 2026

| | |
|--|--|
| **Date** | May 29, 2026 |
| **Agenda** | Meeting with Scott (TA meeting 11:55 am - 12:15 pm) |
| **Duration** | 9:00 am - 1:00 pm |
| **Attendance** | Ishaan Singh Yadav, Kohei Sawabe, Gabriel Sofekun, Prashaant Mudgala, Khushi Lakshmi Kishan, Thanmay Gopal |

**Notes:** Update team log regularly (mandatory, push 2x/week to dev). Update personal log regularly (suggested, push 1x/week). Video is targeted at users, 10-12 min, do not read off notes or slides directly. Go into detail about how system architecture is coupled (frontend, backend, db, worker for exam generation). Containers: db, frontend and backend as 2 delivery services, and exam generation as a 3rd. System is in the instructional perspective. Closed format and response format. Exam generation: (1) generate so 2 people next to each other do not get same questions or same answer letter, and this should be tracked; (2) generate as doc or PDF; (3) track what version each exam and answer key is. Exam results come back as a CSV with student ID, version, etc. Versions given out in order (1, 2, 3, 4, 1, 2, 3, 4, ...). Completed Project Planning Video. Discussed future Clockify usage: every member tracks individually, members take turns each week for team minutes.

**Next Steps / Action Items:** Complete design architecture diagrams: Gabriel and Prashaant (Figma Prototype and Use Cases), Khushi and Ishaan (ER, UML, and System Architecture), Thanmay and Kohei (DFD 0 and DFD 1).

# Weekly Team Log

**Project:** 499-capstone-team6


## Date Range

July 7th, 2026 - July 9th, 2026

---

## Features in the Project Plan Cycle

Following completion of the MVP, this cycle shifted away from implementing new Feature Set #1 functionality and focused on post-MVP stabilization. The team reviewed the current implementation against the official requirements, identified workflow and integration gaps, created follow-up GitHub issues, and began assigning ownership for bug fixes and cleanup work before peer testing.

| Cleanup Area | Owner / Main Contributor | Scope |
|---|---|---|
| Authentication, Authorization & User Management | Prashaant Mudgala | Password reset workflow, authentication improvements, login/session handling, user management cleanup |
| Exam Generation & Variant Management | Gabriel Sofekun | Variant history preservation, configurable exam generation, generator improvements, export cleanup |
| Data Validation & Domain Rules | Khushi Lakshmi Kishan | Backend validation, duplicate prevention, frontend validation integration, regression testing |
| History, Auditing & Version Control | Thanmay Gopal | Audit trail, question version history, historical data preservation |
| Data Architecture, Analytics & Student Tracking | Kohei Sawabe | Archived-data behaviour, student tracking, upload history, demo-data cleanup |
| UI/UX Cleanup & Workflow Integration | Ishaan Singh Yadav | End-to-end workflow connectivity, frontend cleanup, instructor workflow consistency |

---

## Remaining Work / Next Steps

The team completed MVP delivery during the previous cycle. Work now focuses on improving reliability, usability, and maintaining data consistency throughout the instructor workflow before peer testing and final delivery.

| Area | Remaining Work | Assigned To |
|---|---|---|
| Authentication | Implement password-reset email service, improve login/session behaviour, and strengthen authentication error handling | Prashaant Mudgala |
| Exam Generation | Preserve generated variant history, support parameter-driven exam generation, improve variant management and exports | Gabriel Sofekun |
| Validation | Complete remaining backend validation rules, duplicate prevention, and frontend validation integration | Khushi Lakshmi Kishan |
| Audit & Version History | Implement audit trail and question version history | Thanmay Gopal |
| Student Data & Analytics | Complete archived-data behaviour, upload history integration, demo-data cleanup, and student tracking improvements | Kohei Sawabe |
| Workflow Integration | Strengthen Course → Offering → Question Bank → Exam → Variant → Result → Analysis connectivity across backend and frontend | Ishaan Singh Yadav |
| Testing | Continue regression testing after cleanup PRs are merged | All members |
| Documentation | Update project documentation, communication logs, and test evidence as fixes are completed | All members |

---

## Burn-up Chart (Velocity)

![Burn-up Chart](./Burn_Up_Charts/burn-up-chart-5.png)

---

## Times for Team / Individual

| Team Member | Logged Hours |
|---|---:|
| Gabriel Sofekun | *Pending individual log* |
| Ishaan Singh Yadav | 08:58:00 |
| Kohei Sawabe | 06:11:07 |
| Prashaant Mudgala | *Pending individual log* |
| Khushi Lakshmi Kishan | 07:55:59 |
| Thanmay Gopal | *Pending individual log* |
| **Total (currently reported)** | **23:05:06 + pending members** |

---

## Completed Tasks

| Task / PR | Description | Completed By |
|---|---|---|
| PR #334 | Backend validation improvements across Course Management, Course Offerings, Exam Management, Question Banks, Authentication, Student Roster, and Results Upload | Khushi Lakshmi Kishan |
| PR #351 | Additional backend validation improvements, duplicate prevention, schema validation, CSV validation, and regression coverage | Khushi Lakshmi Kishan |
| PR #335 | Frontend integration of backend validation messages with shared validation helper and component tests | Khushi Lakshmi Kishan |
| PR #344 | Integration-test cleanup to remove seeded demo data after tests and prevent contamination of development/demo environments | Kohei Sawabe |
| N/A | MVP validation review and requirement verification | Ishaan Singh Yadav |
| N/A | Test report preparation for July 8 review meeting | Ishaan Singh Yadav |
| N/A | Communication log and documentation updates | Ishaan Singh Yadav |
| N/A | Full instructor workflow review from Course → Offering → Question Bank → Exam → Variant → Result Upload → Analysis | Ishaan Singh Yadav |
| N/A | Team bug hunt, issue categorization, and GitHub issue creation | All members |
| N/A | Assigned ownership of post-MVP cleanup work across the team | All members |
| N/A | Cross-feature planning for workflow integration and future cleanup | All members |

---

## In Progress Tasks / To Do

| Area | Description | Assigned To |
|---|---|---|
| Authentication improvements | Password reset emails, login improvements, deactivated-user messaging, session restrictions | Prashaant Mudgala |
| Exam generation improvements | Variant history preservation, configurable generation, generator controls, export cleanup | Gabriel Sofekun |
| Validation improvements | Continue validation enhancements and regression testing after integration | Khushi Lakshmi Kishan |
| Audit trail | Historical change tracking and question version history | Thanmay Gopal |
| Student tracking & analytics | Archived-data behaviour, upload history, student tracking improvements, demo-data cleanup | Kohei Sawabe |
| End-to-end workflow cleanup | Backend bidirectional data connectivity and frontend workflow consistency | Ishaan Singh Yadav |
| UI consistency | Empty states, navigation improvements, styling cleanup, loading/error states, reusable components | All members |
| Peer-testing preparation | Continue bug fixing, testing, and documentation before peer testing | All members |

---

## Test Report / Testing Status

This cycle focused primarily on validating the completed MVP implementation rather than introducing significant new feature work.

| Area | Evidence |
|---|---|
| Backend validation | New regression tests were added for duplicate validation, schema validation, CSV validation, authentication validation, roster validation, and result upload validation. |
| Frontend validation | Component tests were added verifying that frontend pages display exact backend validation messages across Course Management, Course Offerings, Question Banks, Exams, Results Upload, and Student Roster. |
| Integration testing | Integration tests were updated to clean up seeded demo data after execution, preventing test artifacts from appearing in normal application views. |
| MVP review | Existing backend/frontend test evidence and MVP validation results were reviewed to identify partially met requirements and remaining workflow gaps. |
| Workflow verification | Manual review of Course → Offering → Question Bank → Exam → Variant → Result Upload → Analysis identified remaining data-flow and workflow consistency issues. |
| Bug triage | Team-wide bug hunting resulted in categorized GitHub issues that now drive post-MVP stabilization work. |

---

## Overview

With the MVP completed, the team's focus shifted from implementing new functionality to stabilizing the product before peer testing and final delivery. Rather than adding major new features, this cycle concentrated on validating the existing implementation, identifying integration problems, strengthening validation, and organizing the remaining work into well-defined GitHub issues.

Khushi completed validation-focused effort through three stacked pull requests. The backend now performs significantly stronger validation across Course Management, Course Offerings, Exam Management, Question Banks, Authentication, Student Roster, and Results Upload. Duplicate records are prevented before reaching the database, CSV validation was expanded considerably, database transactions now prevent partial result imports, and frontend pages display the exact validation messages returned by the backend instead of generic errors. Extensive backend and frontend regression tests were added alongside these improvements.

Ishaan concentrated on reviewing the product from a workflow perspective rather than implementing isolated features. He reviewed the complete instructor workflow—from Courses through Analysis—to identify where data relationships, validation, navigation, and historical behaviour still require improvement. He also prepared the MVP validation report, updated communication documentation, coordinated planning meetings, and worked with Kohei to define the scope of future workflow-integration issues. This review resulted in a structured breakdown of remaining work into requirement gaps, workflow fixes, UI cleanup, and user-feedback improvements.

Kohei focused on post-MVP stabilization by preventing integration tests from polluting development data through automated cleanup after test execution. He also participated in systematic feature verification, helped categorize bugs discovered after the MVP, created GitHub issues from the team's findings, and coordinated with Ishaan to divide ownership of the larger post-MVP workflow cleanup tasks.

Prashaant, Gabriel, and Thanmay continued participating in planning discussions, bug triage, and issue assignment. Individual implementation details for this reporting period will be incorporated once their personal logs are available.

A major outcome of this cycle was the team's realization that the remaining work is largely integration-focused rather than feature-focused. Many individual features satisfy their own requirements but still require stronger interaction with related components. As a result, the team reorganized the remaining work around broader cleanup themes such as workflow connectivity, validation consistency, historical data preservation, auditability, and user experience rather than treating each page as an isolated feature.

---

## Meeting Notes

### Meeting 1 - July 8, 2026

| | |
|--|--|
| **Date** | July 8, 2026 |
| **Agenda** | Review MVP feedback, identify remaining bugs, assign post-MVP cleanup work, and plan workflow integration improvements |
| **Duration** | 10:40 am - 11:40 am & 12:40 pm - 1:20 pm |
| **Attendance** | Ishaan Singh Yadav, Gabriel Sofekun, Khushi Lakshmi Kishan, Thanmay Gopal, Kohei Sawabe, Prashaant Mudgala |

**Notes:**

The team reviewed feedback received after the MVP and agreed that the next development cycle should focus on stabilization rather than adding new features. Bugs discovered during review were categorized into requirement gaps, workflow issues, UI/UX improvements, and user-feedback consistency.

The team assigned ownership of major cleanup areas:

- **Prashaant Mudgala**
  - Password-reset email service.
  - Authentication/session improvements.
  - Login error handling improvements.

- **Gabriel Sofekun**
  - Variant history preservation.
  - Parameter-driven exam generation.
  - Exam generator improvements.
  - Export formatting cleanup.

- **Khushi Lakshmi Kishan**
  - Duplicate prevention.
  - Backend validation.
  - Frontend validation integration.
  - Domain-rule improvements.

- **Thanmay Gopal**
  - Audit trail implementation.
  - Question version history.

- **Kohei Sawabe**
  - Archived-data behaviour.
  - Student tracking improvements.
  - Upload history integration.
  - Demo-data cleanup.

- **Ishaan Singh Yadav**
  - Backend bidirectional data connectivity.
  - End-to-end workflow cleanup.
  - Student-version tracking.
  - Overall instructor workflow integration.

The team also agreed that future work should prioritize making the application behave as a single connected workflow rather than a collection of independent feature pages.

**Major discussion topics**

- Backend relationship consistency across Courses, Offerings, Question Banks, Exams, Variants, Results, and Analysis.
- Validation improvements and consistent frontend error handling.
- Historical preservation of generated variants and edited questions.
- Archived-data behaviour.
- Dashboard and navigation improvements.
- Removal of placeholder/demo content.
- UI consistency, loading states, confirmation dialogs, and workflow usability.

**Next Steps**

- Complete assigned cleanup issues before peer testing.
- Continue regression testing after each merge.
- Verify end-to-end workflow behaviour after integration.
- Keep documentation, communication logs, and test evidence updated throughout the stabilization phase.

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

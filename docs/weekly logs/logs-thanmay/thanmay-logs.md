# 5th June, 2026 (Friday) - 11th June, 2026 (Thursday)

## 7th June, 2026 (Sunday) - 11th June, 2026 (Thursday)

### Timesheet
![alt text](thanmay-3-clockify.png)
- Total hours this cycle: 04:59:01

### Current Tasks
  * Review [PR #53](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/53): Phase 1 exams backend (`p3/phase1/exams-backend`)
    * Reviewed Khushi's `03_exams_results.sql` against the approved ER diagram and confirmed exam statuses (`draft`, `finalized`, `archived`), result upload statuses, and exam question fields (`question_number`, `marks`)
    * Reviewed `GET /api/v1/exams` and `POST /api/v1/exams` endpoints and confirmed the response shape: `exam_id`, `offering_id`, `created_by_user_id`, `exam_title`, `exam_date`, `instructions`, `total_marks`, `status`, `created_at`
    * Noted merge-order dependencies: exams SQL references `course_offering`, `user`, `question`, and `answer_option` from Pair 1 and Pair 2 SQL files
    * Noted runtime dependency on Pair 1 adding `request.app.state.pool` in `backend/app/main.py`
    * Left approval feedback on GitHub
  * Review Pair 1 auth / database / app-shell dependencies
    * Reviewed current `dev` state: Docker compose with 4 services merged, backend stub routers for `auth`, `exams`, `questions`, and `results`, and worker polling loop present
    * Tracked that Pair 1 still needs auth/course SQL and database pool setup before live API integration is possible
    * Confirmed frontend on `dev` is still the backend status placeholder, not the full app shell yet
  * Review [PR #57](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/57): Kohei auth utility work
    * Reviewed `auth_utils.py` relevance for future route protection
    * Confirmed my Phase 1 frontend work does not require full auth yet because mock data can be used first
    * Noted that Kohei's app shell / router registration is still needed before `/exams` can be wired cleanly
  * Plan and set up Phase 1 Exams List Page (`feature/<issue-number>-exams-list-page`)
    * Confirmed my owned files: `frontend/src/pages/exams/ExamsListPage.jsx` and `frontend/src/api/exams.js`
    * Planned page requirements: title, subtitle, exams table, status badges, exam date, offering/course placeholder, total marks, loading/error/empty states, and placeholder Create Exam action
    * Planned mock-first approach using Khushi's confirmed API response shape while backend dependencies are pending
    * Confirmed I should not edit Pair 1 files (`App.jsx`, `Layout.jsx`, `package.json`) or Khushi's backend files without coordination
  * ClickUp: Build Phase 1 Exams List Page
    * Updated task status to In Progress
    * Added notes that API response shape was confirmed with Khushi and implementation will start with mock data
  * Team workflow review
    * Reviewed branching expectations: code branches off `dev`, feature branches named `feature/<issue-number>-description`, logs kept on separate logs branch
  * Individual log update
    * Prepared Week 3 individual log entry and Clockify evidence

### Progress Update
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
        <td>Review [PR #53](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/53): Phase 1 exams backend
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review [PR #57](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/57): Kohei auth utility work
        </td>
        <td>Completed
        </td>
        <td>S
        </td>
    </tr>
    <tr>
        <td>Review Pair 1 auth/database/app-shell dependencies
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>Review `dev` branch state and team workflow conventions
        </td>
        <td>Completed
        </td>
        <td>S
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

### Cycle Goal Review (Retrospective)
* **What went well:**
    * Reviewing Khushi's PR #53 went well. The exams/results schema aligns with the ER diagram and the basic list/create endpoints give me a clear API contract for the exams list page.
    * I was able to review team workflow conventions and confirm my file ownership boundaries before starting frontend work.
    * Coordinating with Khushi on the API response shape helped me plan the exams list page without blocking her backend work.
* **What was done:**
    * Reviewed the current `dev` branch state, including Docker compose, backend stub routers, and worker polling loop.
    * Reviewed PR #53 and PR #57 and left approval feedback on GitHub.
    * Tracked Pair 1 and Pair 2 dependencies affecting live API integration and SQL merge order.
    * Planned the Phase 1 Exams List Page scope, mock-first approach, and owned frontend files.
    * Updated ClickUp task status and notes for the exams list page work.
    * Prepared this Week 3 individual log entry and Clockify evidence.
* **What didn't go well:**
    * My implementation branch for the exams list page is not complete yet because this cycle focused on review, dependency tracking, and planning.
    * Live API integration is still blocked by Pair 1 database pool setup in `main.py`, upstream SQL from Pair 1 and Pair 2, and Kohei's app shell/router work for `/exams`.
* **Process Retrospective:**
    * This cycle shifted from design work into Phase 1 implementation planning. The process is going in the right direction, but cross-pair dependencies need to stay visible so we merge in the right order. Building with mock data first is a reasonable way to keep frontend progress moving while backend dependencies are still pending.

### Next Cycle Goals (Personal plan for next week)
  * Create the GitHub issue and branch `feature/<issue-number>-exams-list-page` from `dev`
  * Implement `ExamsListPage.jsx` and `frontend/src/api/exams.js` with mock data first
  * Open a draft PR into `dev` once the page is ready for review
  * Switch from mock data to live `GET /api/v1/exams` once Pair 1 pool setup and related SQL are merged
  * Coordinate with Kohei on `/exams` route registration when the app shell is ready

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

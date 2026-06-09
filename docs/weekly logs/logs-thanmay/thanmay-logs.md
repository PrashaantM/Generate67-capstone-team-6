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

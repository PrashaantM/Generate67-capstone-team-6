## 6/26 - 7/6

### Timesheet
Clockify report
![alt text](kohei-8-clockify.png)
![alt text](kohei-8-clockify.png)
- Total hours this cycle: 23:00:30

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


## 6/18 - 6/25

### Timesheet
Clockify report
![alt text](kohei-8-clockify.png)
- Total hours this cycle: 03:32:09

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



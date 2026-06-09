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



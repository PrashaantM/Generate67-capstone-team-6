# Individual Log - Ishaan Singh Yadav

## Feature 8 Backend Work and PR Review Cycle: June 15 - June 18, 2026

### Timesheet

Clockify report:

![Clockify report](ishaan-clockify-june18.png)

New tracked time since last log: **05:23:08**

| Date | Task / Activity | Related Feature / Issue | Time |
|---|---|---|---:|
| Wed, June 17 | Feature planning | Feature 8 planning and dependency review | 01:45:08 |
| Thu, June 18 | Feature work | Feature 8 backend question creation endpoint and testing | 03:38:00 |
| Total |  |  | **05:23:08** |

---

### Current Tasks / Features Worked On

- Feature 8: Question Creation
  - Worked on the backend create question endpoint.
  - Added schemas for question creation and answer options.
  - Added support for question text, answer options, correct answer marking, difficulty, topic, learning outcome, and status.
  - Added instructor authentication and question bank ownership checking.
  - Added backend tests for the create question endpoint.

- PR Review
  - Reviewed Thanmay’s Feature 5 roster schema PR.
  - Reviewed Thanmay’s Feature 5 roster API PR on a local review branch.
  - Ran Docker tests before approving the roster API PR.

---

### Progress Update Since Last Reporting Date

| Task / Area | Status | Size | Notes |
|---|---|---|---|
| Feature 8 Backend Create Question Endpoint | Complete / PR Opened | M | Implemented backend endpoint for adding questions to a question bank. |
| Feature 8 Tests | Complete | M | Added and ran tests for question creation, validation, auth, and ownership checks. |
| Feature 5 PR Review | Complete | S | Reviewed roster schema and API PRs. |
| Feature 10 Planning | Not Started | M | Planned after Feature 8 create endpoint is reviewed. |
| Feature 11 Planning | Not Started | L | Planned after question and offering dependencies are stable. |

---

### Completed Since Last Reporting Date

- Implemented `POST /api/v1/banks/{bank_id}/questions`.
- Added question creation request/response schemas.
- Added answer option request/response schemas.
- Added support for one or more correct answers.
- Added instructor-only access and bank ownership checks.
- Added tests for the Feature 8 backend create question endpoint.
- Opened the Feature 8 backend question creation PR.
- Reviewed and tested Thanmay’s roster API PR.

---

### Testing / Verification

Feature 8 focused backend test:

```text
8 passed
```

Feature 8 wider backend check:

```text
42 passed, 2 skipped, 2 warnings
```

Feature 5 roster API/schema review test:

```text
16 passed, 1 warning
```

Feature 5 wider backend review check:

```text
46 passed, 3 warnings
```

---

### Work In Progress

Current WIP: **2**

- Feature 8 PR review / feedback
- Planning for Feature 10 Answer Key Management

---

### Cycle Goal Review / Reflection

This cycle focused on moving Feature 8 from planning into backend implementation. I kept the scope limited to the create question endpoint so the PR would be easier to test and review. I also reviewed teammate roster work locally and ran Docker tests before approving.

---

### Next Cycle Goals

- Respond to review feedback on the Feature 8 PR.
- Merge the Feature 8 backend create endpoint after approval.
- Start the next Feature 8 sub-issue for editing and archiving questions.
- Begin planning Feature 10 Answer Key Management.
- Continue reviewing teammate PRs before approving.

## Feature Reassignment and Feature Set #1 Planning Cycle: June 12 - June 15, 2026

### Timesheet

Clockify report:

![Clockify report](ishaan-clockify-june15.png)

Total tracked time: **09:00:00**

| Date | Task / Activity | Related Feature / Issue | Time |
|---|---|---|---:|
| Fri, June 12 | Team meeting | Feature Set #1 planning, task exchange, and June 30 completion planning | 04:00:00 |
| Sat, June 13 | Meeting / feature planning | Feature reassignment discussion and dependency review | 02:00:00 |
| Mon, June 15 | Feature work | Planning for Feature 8, Feature 10, and Feature 11 implementation | 03:00:00 |
| Total |  |  | **09:00:00** |

---

### Current Tasks / Features Worked On

- Feature Set #1 transition planning
  - Reviewed the updated Feature Set #1 split after the team completed the main shared Feature 1 authentication work.
  - Discussed how the team will now move from shared authentication/database work into separate feature ownership.
  - Exchanged tasks with Gabriel so my assigned work is now focused on Feature 8, Feature 10, and Feature 11.
  - Reviewed the order that my assigned features should be completed in so the team can finish Feature Set #1 by June 30.

- Feature 8: Question Creation
  - Reviewed the requirement for instructors to create MCQ questions inside a question bank.
  - Planned the backend and frontend work needed for question creation.
  - Identified required fields: question text, answer options, correct answer marking, difficulty, topic, learning outcome, and question status.
  - Noted that this feature depends on Kohei’s question bank table and question bank endpoints being available first.
  - Planned to begin with the form structure and backend route shell if the question bank work is not fully merged yet.

- Feature 10: Answer Key Management
  - Reviewed the answer key management requirements.
  - Planned the bank-level answer key view, where instructors can view questions and correct answers in a question bank.
  - Noted that Feature 10 depends on Feature 8 because answer keys require created questions and correct answer options.
  - Identified that exam-variant answer keys may also depend on later variant generation work, so the first version should focus on bank-level answer keys.

- Feature 11: Exam Construction
  - Reviewed the exam construction requirements after the task exchange.
  - Planned the exam builder workflow: create draft exam, link it to a course offering, add questions, set marks, reorder questions, remove questions, and finalize the exam.
  - Noted that this feature depends on Khushi’s course offering work, Kohei’s question bank work, and my Feature 8 question creation work.
  - Planned to start with the exam draft shell first, including title, date, instructions, and total marks, then connect real question selection once the dependency branches are merged.

---

### Progress Update Since Last Reporting Date

| Task / Area | Status | Size | Notes |
|---|---|---|---|
| Feature 1 Authentication Work | Complete | M | The shared login, JWT, RBAC, database, and testing work was completed/reviewed enough for the team to move forward. |
| Feature Reassignment | Complete | S | Exchanged tasks with Gabriel and confirmed my new assigned features. |
| Feature 8: Question Creation Planning | In Progress | M | First priority because Feature 10 and Feature 11 both depend on question data. |
| Feature 10: Answer Key Management Planning | In Progress | M | Planned as a follow-up after question creation is stable. |
| Feature 11: Exam Construction Planning | In Progress | L | Planned as a larger workflow that depends on offerings, question banks, and created questions. |
| June 30 Completion Planning | In Progress | M | Reviewed dependency order and set personal target dates to stay within the team deadline. |

---

### Completed Since Last Reporting Date

- Completed the previous Feature 1 review/testing cycle with the team.
- Confirmed the transition from shared authentication work into separate feature ownership.
- Reviewed the updated Feature Set #1 split.
- Exchanged tasks with Gabriel.
- Confirmed that my assigned features are now:
  - Feature 8: Question Creation
  - Feature 10: Answer Key Management
  - Feature 11: Exam Construction
- Reviewed the dependencies for each assigned feature.
- Identified that Feature 8 should be started first because answer key management and exam construction both need question data.
- Identified that Feature 10 should be built after question creation is working.
- Identified that Feature 11 can begin with an exam draft shell, but full question selection depends on course offerings, question banks, and question creation.
- Reviewed the June 30 target and created a rough personal implementation order.

---

### Work In Progress

Current WIP: **3**

- Feature 8: Question Creation
- Feature 10: Answer Key Management
- Feature 11: Exam Construction

---

### Dependency Notes

| My Feature | Dependency | Reason | Plan |
|---|---|---|---|
| Feature 8: Question Creation | Kohei’s question bank table and bank endpoints | Questions must belong to a question bank. | Start the UI/form and route shell first; connect fully once the bank endpoints are stable. |
| Feature 10: Answer Key Management | Feature 8 question creation | Answer keys need questions and correct answer options. | Build after question creation is working. Start with bank-level answer keys before variant-level answer keys. |
| Feature 11: Exam Construction | Khushi’s course offerings | Exams must be linked to a course offering. | Build exam draft UI first, then connect offering selection after course/offering endpoints are ready. |
| Feature 11: Exam Construction | Kohei’s question banks and my Feature 8 questions | Exam builder needs questions to add to the exam. | Build metadata and exam shell first; connect question picker after question endpoints are merged. |
| Feature 11: Exam Construction | Gabriel’s exam management coordination | Exam construction and exam management need consistent status and endpoint behaviour. | Coordinate on exam status names, draft/finalized rules, and shared exam routes. |

---

### Personal Deadline Plan

To support the team goal of completing Feature Set #1 by **June 30**, I should follow this order:

| Date Target | Goal |
|---|---|
| June 16 | Start Feature 8 branch and create the question creation backend/frontend shell. |
| June 18 | Have the basic question creation form and backend route structure working with the agreed question bank route contract. |
| June 20 | Finish the main Feature 8 create/edit/delete question workflow and open PR. |
| June 21 | Review and fix Feature 8 based on feedback so it can be merged before dependent work continues. |
| June 22 | Start Feature 10 answer key management using the completed question creation work. |
| June 24 | Start Feature 11 exam construction shell with exam title, date, instructions, total marks, and draft creation. |
| June 26 | Connect exam construction to course offerings and real question selection if dependency branches are merged. |
| June 28 | Finish the core exam construction workflow: add questions, set marks, reorder/remove questions, and finalize exam. |
| June 29 | Run Docker/backend tests and frontend build checks for my feature branches. |
| June 30 | Final bug fixes, PR cleanup, screenshots, and documentation updates. |

---

### Cycle Goal Review / Reflection

This cycle was mostly a transition from the shared Feature 1 authentication work into the next set of individual features. Not much new implementation was completed during this period, but the team finished the earlier authentication-related work and clarified how the remaining Feature Set #1 work will be divided.

The main change for me was the task exchange with Gabriel. My new assigned work is more connected to the core instructor workflow: creating questions, managing answer keys, and constructing exams. These features are connected in a chain, so the order matters. Question creation comes first because answer key management depends on correct answer data, and exam construction depends on being able to choose questions from question banks.

One thing that went well was that the team clarified the dependencies before starting the next feature branches. This should reduce overlap because each student now has clearer ownership. One challenge is that my features are not fully independent, so I need to avoid blocking myself. I can start with route shells, frontend forms, and exam metadata first, then connect the final data flow once the question bank and course offering work is merged.

---

### Next Cycle Goals

- Start the Feature 8 Question Creation implementation.
- Create the backend route and frontend form for adding questions to a question bank.
- Coordinate with Kohei so the question bank table and route contract are clear.
- Keep Feature 10 Answer Key Management planned but avoid final backend logic until question creation is stable.
- Start the Feature 11 Exam Construction shell if blocked on question dependencies.
- Coordinate with Gabriel on exam status names and exam management behaviour.
- Keep the June 30 completion target in mind and avoid adding optional scope before the required workflow works.
- Continue tracking time in Clockify and linking work to the assigned features.

---

## Feature 1 Review and Authentication Testing Cycle: June 9 - June 11, 2026

### Timesheet

Clockify report:

![Clockify report](ishaan-clockify-june11.png)

Total tracked time: **10:30:00**

| Date | Task / Activity | Related Feature / Issue | Time |
|---|---|---|---:|
| Tue, June 9 | Team meeting | Feature 1 planning and authentication/backend coordination | 03:00:00 |
| Wed, June 10 | Feature work | Feature 1 authentication, RBAC, and backend review work | 03:00:00 |
| Thu, June 11 | Team meeting | Coordination on overlapping login, JWT, database, and testing work | 02:30:00 |
| Thu, June 11 | PR review | Feature 1 PR review for auth database, login API, JWT, RBAC, and Docker tests | 02:00:00 |
| Total |  |  | **10:30:00** |

---

### Current Tasks / Features Worked On

- Feature 1 authentication and RBAC review
  - Reviewed authentication-related backend work for Feature 1.
  - Checked how login, JWT utilities, database seed users, and RBAC helpers connect together.
  - Verified that role values and JWT payload fields match the RBAC route protection helpers.
  - Tested protected-route and role-based access helper behaviour through the backend test suite.

- User/auth database and seed user review
  - Reviewed the shared user/auth database schema and seed user setup.
  - Checked that the schema includes required fields such as user id, email, password hash, role, and active status.
  - Verified that seeded admin, instructor, and deactivated users support login and inactive-account testing.
  - Helped identify and verify fixes for Docker path issues involving database init files.

- Login API review
  - Reviewed the login backend branch after it was updated to use the shared user table and seeded accounts.
  - Tested successful admin and instructor login.
  - Tested invalid credentials, deactivated user handling, invalid email format, and missing required fields.
  - Verified that the login tests pass after updating the local Docker database URL and rebuilding the database volume.

- Docker and integration testing
  - Ran backend tests inside Docker after rebuilding the backend image and resetting the PostgreSQL volume.
  - Checked merge behaviour between Feature 1 branches to catch integration issues early.
  - Verified that the full backend test suite passed after the latest database and login changes.

---

### Progress Update Since Last Reporting Date

| Task / Area | Status | Size | Notes |
|---|---|---|---|
| Feature 1 RBAC Review | Complete | M | Verified RBAC/auth utility tests still pass with merged Feature 1 work. |
| User/Auth Database Review | Complete | M | Reviewed schema, seed users, Docker mount fix, and database tests. |
| Login API Review | Complete | M | Re-tested updated login branch with shared DB seed users. |
| Docker Integration Testing | Complete | M | Rebuilt backend, reset DB volume, and ran login/full backend test suites. |
| PR Review Coordination | In Progress | S | Continued coordinating with teammates on overlapping auth work. |

---

### Completed Since Last Reporting Date

- Reviewed Feature 1 user/auth database schema and seed user PR.
- Verified Docker test failures related to the infrastructure folder mount and confirmed the fix.
- Re-tested the database branch after updates and confirmed the backend suite passed.
- Reviewed the login API branch after it was updated to use the shared database work.
- Updated local `.env` database connection settings for Docker testing.
- Reset the PostgreSQL Docker volume so the latest schema and seed files were loaded.
- Ran login-specific tests and the full backend test suite in Docker.
- Confirmed that login, auth database, JWT, RBAC, and exam tests passed together.
- Communicated review findings and integration issues to teammates.

---

### Work In Progress

Current WIP: **2**

- Continuing Feature 1 PR review and integration testing.
- Preparing to move from authentication review work back into assigned implementation tasks.

---

### Cycle Goal Review / Reflection

This cycle focused on reviewing and testing the overlapping Feature 1 authentication work. The main work was not only checking individual pull requests, but also making sure the login API, JWT utilities, RBAC helpers, database schema, and seed users worked together after merging with the latest development branch.

One thing that went well was that testing through Docker helped catch real integration issues early. Some problems only appeared after resetting the database volume and running the backend inside the container, such as missing infrastructure mounts, mismatched seed users, and table-name differences. Verifying these issues step by step made the review comments more specific and useful.

A challenge was that multiple teammates were working on connected authentication pieces at the same time. Login depended on seeded users, JWT utilities depended on shared token fields, and RBAC depended on consistent roles and user ids. Because of that, reviewing one branch often required checking how it behaved with another branch already merged into `dev`.

---

### Next Cycle Goals

- Finish any remaining Feature 1 PR reviews.
- Continue checking that login, JWT, database, and RBAC work stay consistent after merges.
- Start shifting back toward implementation work assigned to my next feature area.
- Keep testing with Docker before approving backend changes.
- Keep Clockify updated while doing review and implementation work.

---

## Implementation Planning and Schema Review Cycle: June 5 - June 8, 2026

### Timesheet

Clockify report:

![Clockify report](ishaan-clockify-june8.png)

Total tracked time: **05:45:31**

| Date | Task / Activity | Related Feature / Issue | Time |
|---|---|---|---:|
| Fri, June 5 | Design video work | Design video preparation / final design explanation | 01:00:00 |
| Fri, June 5 | Team meeting | Implementation planning and task split discussion | 00:45:31 |
| Sun, June 7 | Team meeting | Phase planning, pair assignments, and backend/frontend coordination | 02:30:00 |
| Sun, June 7 | Schema review | DB schema review and ERD/schema alignment | 01:30:00 |
| Total |  |  | **05:45:31** |

---

### Current Tasks / Features Worked On

- Design video preparation
  - Worked on preparing and refining the design video content.
  - Focused on explaining the project overview and ER model clearly.
  - Helped make sure the design explanation matched the final design artifacts.

- Implementation planning
  - Participated in team planning for the next implementation phase.
  - Helped review the team work split across three pairs.
  - Reviewed the phase-based plan for backend, frontend, database, worker, and analytics work.
  - Confirmed that each pair has clear file ownership to reduce merge conflicts.

- Database schema and ERD alignment
  - Reviewed the database schema plan against the finalized ER diagram.
  - Checked differences between the implementation plan and the ERD.
  - Identified areas where the ERD should be treated as the main source of truth.
  - Reviewed status enums, foreign keys, table ownership, and naming consistency.

- Pair 2 future work planning
  - Reviewed my upcoming responsibilities under Pair 2 with Gabriel.
  - Pair 2 is responsible for Questions and Question Banks.
  - My planned frontend work includes question bank pages, question forms, import page, question usage panels, and question analytics UI.

---

### Progress Update Since Last Reporting Date

| Task / Area | Status | Size | Notes |
|---|---|---|---|
| Design Video Work | Complete | S | Helped prepare design video explanation and speaker content. |
| Team Implementation Planning | Complete | M | Reviewed phase plan, team pairs, branches, and file ownership. |
| Schema / ERD Review | Complete | M | Compared implementation schema plan against the final ER diagram. |
| Pair 2 Planning | Complete | M | Reviewed upcoming frontend work for question banks and questions. |
| Phase 1 Preparation | In Progress | M | Preparing to begin Pair 2 frontend work for the question bank list page. |

---

### Completed Since Last Reporting Date

- Worked on the design video preparation.
- Participated in team meetings for implementation planning.
- Reviewed the three-phase implementation plan.
- Reviewed branch assignments for all pairs.
- Reviewed the file ownership rules for backend, frontend, SQL schema, and worker files.
- Checked the database schema plan against the finalized ER diagram.
- Flagged schema mismatches such as enum differences, missing fields, and naming differences.
- Reviewed my future Pair 2 responsibilities for question bank and question frontend work.

---

### Work In Progress

Current WIP: **2**

- Preparing for Phase 1 Pair 2 frontend implementation.
- Continuing to check schema/design consistency before coding begins.

---

### Cycle Goal Review / Reflection

This cycle moved the project from design work into implementation planning. The design video work helped summarize the system clearly, while the team meetings helped divide the implementation into smaller phases and pair responsibilities. The work split is now more structured because each pair has a clear area of ownership and each phase has specific branches and files.

One thing that went well was that the team created a detailed phase plan before starting implementation. This should reduce confusion because each pair knows which files they own and which features they are responsible for. I also reviewed the schema plan against the final ER diagram, which helped catch mismatches before they become backend bugs.

One challenge was that the implementation plan and ER diagram were not perfectly identical. Some names, statuses, and fields were different, so it took extra time to compare them carefully. This was useful because the schema needs to be consistent before the backend and frontend are built on top of it.

---

### Next Cycle Goals

- Start Phase 1 frontend work for Pair 2.
- Create the question banks list page.
- Connect the frontend page to the question bank API once the backend endpoint is ready.
- Coordinate with Gabriel on question bank backend schema and endpoints.
- Continue checking that implementation follows the final ER diagram.
- Keep Clockify updated during coding work.

---
## Design Follow-up Cycle: June 1 - June 4, 2026

### Timesheet

Clockify report:

![Clockify report](ishaan-clockify-june4.png)

Total tracked time: **07:35:00**

| Date | Task / Activity | Related Feature / Issue | Time |
|---|---|---|---:|
| Mon, June 1 | Team meeting and design review | Design document review / professor preparation | 01:40:00 |
| Tue, June 2 | Team meeting after professor/TA feedback | Design document finalization / use case review | 02:30:00 |
| Thu, June 4 | Communication log documentation | Communication logs / Discord export documentation | 01:55:00 |
| Thu, June 4 | Design video planning | Design video preparation | 01:30:00 |
| Total |  |  | **07:35:00** |

---

### Current Tasks / Features Worked On

- Design document final review
  - Participated in team meetings to review the design document after professor/TA feedback.
  - Discussed final improvements for the design artifacts and checked that the diagrams and written explanations were consistent.
  - Reviewed the use case model more deeply as part of the final design cleanup.

- Communication logs
  - Worked on documenting the team communication process.
  - Added communication README information explaining how the team uses Discord.
  - Documented the main Discord channels used for project discussion, meetings, PR review, and informal communication.
  - Added Discord user mapping so the exported communication logs are easier to understand.

- Design video planning
  - Started planning how to explain the design work in the upcoming design video.
  - Focused on how to present the ERD, UML, DFD, use case diagram, and overall system workflow clearly.

---

### Progress Update Since Last Reporting Date

| Task / Issue | Status | Size | Notes |
|---|---|---|---|
| Design Document Review | Complete / Final Review | M | Reviewed design artifacts after team/professor feedback. |
| Use Case Review | Complete / Reviewed | M | Reviewed use case model for consistency with system workflow. |
| Communication Logs Documentation | Complete / Final Review | M | Updated communication README and documented Discord channel usage. |
| Design Video Planning | In Progress | M | Started planning video explanation and design walkthrough. |
| Team Meetings | Complete | M | Participated in team meetings on June 1 and June 2. |

---

### Completed Since Last Reporting Date

- Participated in team meetings for design review and feedback discussion.
- Reviewed the design document after professor/TA feedback.
- Helped review the use case model and how it connects to the rest of the system design.
- Worked on the communication logs documentation.
- Added explanation of the Discord server communication structure.
- Documented the main communication channels used by the team.
- Added Discord user mapping to make the exported CSV communication logs easier to read.
- Started planning the design video and how to explain the system workflow clearly.

---

### In Progress

- Design video planning and preparation.
- Preparing a clear explanation of the final system design for the video.
- Final checking of documentation before submission.

---

### WIP Count

Current WIP: **2**

- Design video planning
- Final documentation checking

---

### Cycle Goal Review / Reflection

This cycle was focused more on review, documentation cleanup, and preparing for the next deliverable. After the professor/TA feedback, the team met to go through the design document and check whether the main design artifacts still made sense together. This included reviewing the ERD, UML, DFDs, and use case model as connected parts of the same system rather than separate diagrams.

One thing that went well was that the team had clearer agreement on the final design direction. The core design decisions around exam variants, shuffled answer options, result uploads, and communication records are now easier to explain. I also worked on the communication README so that the project repository shows how our team communicates and tracks Discord discussions.

One challenge was that the design document has many connected artifacts, so small changes in one part can affect the others. This made it important to keep checking consistency across diagrams, written explanations, and repository documentation.

---

### Next Cycle Goals

- Continue working on the design video due June 5, 2026.
- Help prepare a clear and simple explanation of the system workflow for the video.
- Make any final documentation updates needed before submission.
- Keep Clockify updated for the next work cycle.
- Continue connecting time entries to project tasks and documentation updates.

---

## Design Cycle: May 29 - June 1, 2026

### Timesheet

Clockify report:

![Clockify report](ishaan-clockify-june1.png)

Total tracked time: **12:53:34**

| Date | Task / Activity | Related Feature / Issue | Time |
|---|---|---|---:|
| Fri, May 29 | ER/UML diagram planning and design work | #11 ER Diagram, #12 UML Diagram | 03:13:34 |
| Sat, May 30 | Team meeting and design discussion | Design planning / architecture review | 01:30:00 |
| Sat, May 30 | ER/UML diagram refinement | #11 ER Diagram, #12 UML Diagram | 01:30:00 |
| Sun, May 31 | Diagram and architecture updates | #11 ER Diagram, #12 UML Diagram, design documentation | 05:00:00 |
| Mon, June 1 | Team meeting and design review | Design document review | 01:40:00 |
| Total |  |  | **12:53:34** |

---

### Current Tasks / Features Worked On

- #11: Create ER Diagram
  - Worked on the database design for the Exam Generation and Analysis System.
  - Refined the main entities, relationships, foreign keys, and cardinalities.
  - Updated the ERD to support reusable questions, question banks, exams, exam variants, shuffled answer options, result uploads, student results, and student question responses.

- #12: Create UML Diagrams
  - Worked on the UML class diagram documentation.
  - Updated UML classes, attributes, methods, and relationships to match the finalized ER diagram.
  - Removed older conflicting assumptions and synced the UML with the updated data model.

- Design artifact review
  - Reviewed how the ER diagram, UML diagram, DFDs, and use case diagram connect together.
  - Helped identify inconsistencies between the diagrams and written documentation.
  - Participated in design discussions around answer keys, result uploads, exam variants, and role-based user behaviour.

- Design video planning
  - Started planning how to explain the design work clearly for the upcoming design video.
  - Identified the ERD, UML workflow, and main system design decisions as parts that may need to be explained simply in the video.

---

### Progress Update Since Last Reporting Date

| Task / Issue | Status | Size | Notes |
|---|---|---|---|
| #11 Create ER Diagram | Complete / Final Review | L | Main ERD structure completed, revised, and reviewed with teammates. |
| #12 Create UML Diagrams | Complete / Final Review | L | UML text updated to match the finalized ERD. |
| DFD and Use Case Review | Complete / Reviewed | M | Reviewed for consistency with the ERD, UML, and system workflow. |
| Design Document Cleanup | In Progress | M | Mostly complete, but final changes may be needed after professor/TA feedback. |
| Design Video Planning | In Progress | M | Started planning what needs to be explained in the video. |
| Team Design Meetings | Complete | M | Participated in meetings and design review discussions. |

---

### Completed Since Last Reporting Date

- Completed the main ER diagram structure.
- Added and refined entities for User, Course, CourseOffering, QuestionBank, QuestionBankQuestion, Question, AnswerOption, Exam, ExamQuestion, ExamVariant, VariantQuestion, VariantAnswerOption, Student, ResultUpload, StudentExamResult, and StudentQuestionResponse.
- Updated the ERD so ResultUpload connects to Exam, while StudentExamResult stores the specific ExamVariant written by each student.
- Clarified how shuffled answer options work using VariantAnswerOption.
- Updated AnswerOption to use defaultLabel while keeping VariantAnswerOption.optionLabel for the actual label shown in a variant.
- Added clearer status fields for Question, Exam, ExamVariant, and ResultUpload.
- Updated the UML documentation so it better matches the latest ER diagram.
- Reviewed the DFD Level 0, DFD Level 1, and use case diagram for consistency with the ERD and UML.
- Reviewed feedback from teammates and made design changes based on that feedback.
- Participated in team meetings and design review discussions.

---

### In Progress

- Final cleanup of the design document after feedback.
- Deeper review of the use case model after meeting with the professor/TA.
- Planning the design video content and deciding how to explain the system design clearly.
- Preparing the next design-related updates for the repository.

---

### WIP Count

Current WIP: **3**

- Final design document cleanup
- Deeper use case model review
- Design video planning

---

### Cycle Goal Review / Reflection

This cycle, I mainly focused on detailed design work for the ERD and UML. The biggest goal was to make sure the system design actually supports the workflow we are building: instructors create courses and question banks, build exams, generate variants, export PDFs, upload marked results, and view analytics.

One thing that went well was that the ERD became much clearer after reviewing it step by step. The design now handles reusable questions, source tracking for past exam questions, variant-specific question order, shuffled answer option labels, multi-variant result uploads, and student-level response tracking. The team discussions were also useful because they helped catch issues that were not obvious at first, such as where variantId should be stored and how answer keys should be generated.

The UML and ER diagram are mostly complete now, and the DFD/use case review is also mostly done. However, we still plan to meet after the professor/TA review and look more deeply at the use case model before fully finalizing the design document. One challenge was keeping every design artifact synced. As the ERD changed, the UML and written explanations also had to change. This showed me that small data model decisions can affect multiple diagrams and sections of the design document.

---

### Next Cycle Goals

- Meet after the professor/TA review and make any required final changes to the design document.
- Review the use case model more deeply and make sure it clearly covers the main user workflows.
- Finalize the design document for submission.
- Start working on the design video due on June 5, 2026.
- Help prepare a simple explanation of the system workflow for the video.
- Keep Clockify updated and make sure future logs connect time entries directly to GitHub issues and project board tasks.

---
## Friday Cycle: May 27 - May 29, 2026

### Timesheet

Clockify report:

![Clockify report](ishaan-clockify-may29.png)

Total tracked time: **2:25:01**

| Activity | Time |
|---|---:|
| Designing UML and ER diagram work | 1:25:00 |
| Project planning video/script work | 0:35:00 |
| Project planning video/script work | 0:25:00 |
| Unassigned / no description | 0:00:01 |

---

### Current Tasks

- #12: Create UML Diagrams
  - Worked on initial UML planning for the MCQ exam management system.
  - Identified possible users, system actions, and major design areas.

- #11: Create ER Diagram
  - Worked on ER diagram planning.
  - Started identifying main entities such as users, courses/classes, question banks, questions, exams, exam variants, answer keys, and results.

- Project planning video / requirements presentation
  - Helped prepare content explaining the project purpose, users, requirements, and planned system direction.

- Reviewed course workflow expectations.
  - Reviewed expectations for individual logs, time tracking, dashboards, pull requests, and project board usage.

---

### Progress Update Since Last Reporting Date

| Task / Issue | Status | Size |
|---|---|---|
| #12 Create UML Diagrams | In Progress | M |
| #11 Create ER Diagram | In Progress | M |
| Project planning video / requirements presentation work | Complete / Reviewed | M |
| Reviewed workflow, logs, PR, and dashboard expectations | Complete | S |
| Clockify time tracking setup and reporting | Complete | XS |

---

### Completed

- Tracked project work using Clockify.
- Contributed to project planning video / requirements discussion.
- Began UML diagram planning for the system.
- Began ER diagram planning for the system.
- Reviewed required individual log and team reporting expectations.

### In Progress

- #12 Create UML Diagrams.
- #11 Create ER Diagram.
- Connecting design tasks to GitHub project board tasks and issues.
- Preparing clearer documentation for design decisions.

### WIP Count

Current WIP: **2**

- #12 Create UML Diagrams
- #11 Create ER Diagram

---

### Cycle Goal Review / Reflection

This cycle, I mainly focused on planning and design work instead of implementation. The project planning video helped clarify what the system is supposed to offer and what requirements we need to explain clearly. I also started working through the UML and ER side of the project by thinking about the major system objects, users, and relationships. One thing I need to improve is connecting my work more directly to GitHub issues so the progress is easier for the team and teaching staff to track.

---

### Next Cycle Goals

- Continue work on #12 Create UML Diagrams.
- Continue work on #11 Create ER Diagram.
- Add clearer notes for database entities and relationships.
- Review teammates’ PRs and provide useful feedback.
- Keep Clockify updated daily instead of adding time later.
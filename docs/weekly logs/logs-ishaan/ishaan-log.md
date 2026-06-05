# Individual Log - Ishaan Singh Yadav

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
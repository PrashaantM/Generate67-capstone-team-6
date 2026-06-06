# Weekly Team Log

**Project:** 499-capstone-team6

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
# Project Proposal

**Team Number:** Team 06

**Team Members:** 
1. **Ishaan Singh Yadav**  
   **Student Number:** 92298769  


2. **Thanmay Gopal**  
   **Student Number:** 40631657  


3. **Kohei Sawabe**  
   **Student Number:** 54743190  
  

4. **Gabriel Sofekun**  
   **Student Number:** 30503395  
 

5. **Prashaant Mudgala**  
   **Student Number:** 52030210  
 

6. **Khushi Lakshmi Kishan**  
   **Student Number:** 76552520  


---

## Overview

This project is an open-source educational technology platform for managing optically marked multiple-choice exams. The system will help instructors create MCQ exams, manage reusable question banks, generate multiple exam variants, upload externally marked result files, and view exam performance analytics. The project focuses on reducing repetitive exam preparation work and making exam analysis easier through one centralized web application.

### Project Purpose (UVP)

The purpose of this software is to make it easier for instructors to generate, format, manage, and analyze optically marked MCQ exams on one centralized platform

The system solves the problem of instructors having to use separate tools for question banks, exam formatting, variant creation, answer keys, result files, and performance analysis. 

It reduces repetitive manual work by allowing instructors to create reusable questions, generate different versions of the same exam, and connect uploaded result files to analytics dashboards.

The unique value proposition of this project is that it combines MCQ exam creation, reusable question banks, variant generation, answer key generation, result import, and year-over-year performance analysis in one open-source system. Instead of depending on disconnected platforms or spreadsheets, instructors can manage the full MCQ exam workflow from one place.

This solution is better than many existing alternatives because it is open source, has no licensing cost, and can be customized by institutions for their own educational needs. 

Compared to spreadsheet-based workflows, it provides better structure, clearer permissions, reusable exam data, and easier analytics.

### High Level Project Description and Boundaries

The MVP will be a desktop-focused web application with instructor and administrator accounts. Instructors will be able to create courses, manage question banks, create MCQ exams, generate exam variants, export printable exams and answer keys, upload externally marked result files, and view basic exam analytics. Administrators will be able to manage instructor accounts and system access.

The system boundary is that it supports the management and analysis of optically marked exams, but it does not perform optical scanning or automatic marking itself. Completed answer sheets will be marked using external tools, and the resulting structured files, such as CSV files, will be uploaded into the platform.

### Measurable project objectives and related success criteria

#### Success Criteria

- Instructors can create a course, create an exam, add questions, and save the exam successfully.
- Instructors can create, edit, search, and reuse questions from a question bank.
- The system can generate at least two variants of the same exam by reordering questions and/or answer choices.
- Each generated exam variant has a matching answer key.
- Instructors can preview and export exam variants in a printable format.
- Instructors can upload a valid CSV result file and link it to the correct course, exam, and variant.
- The system can detect invalid uploaded files and show clear error messages.
- The analytics dashboard displays the class average, median, highest, and lowest scores, score distribution, question-level performance, and student results.
- Instructors can compare performance between different offerings of the same course or exam when historical data exists.
- Instructors can export exam results in CSV format.
- Admin and instructor accounts have different permissions.
- Instructors cannot access courses, exams, question banks, or student results they are not authorized to manage.
- A first-time instructor can complete the basic exam creation workflow without needing complex training.

#### In Scope

- User authentication and role-based access control
- Instructor dashboard
- Administrator dashboard
- Course and class offering management
- Question bank management
- MCQ exam creation workflow
- Exam variant generation
- Answer key generation
- Printable exam export
- CSV result upload
- Result validation
- Exam analytics dashboard
- Year-over-year comparison where historical data exists
- CSV result export
- Desktop web interface 
- The web app API should support 10 concurrent primary users.

#### Out of Scope 

- Automatic optical scanning or marking of completed answer sheets
- Direct grading from scanned images
- Student-facing dashboard or student login
- Mobile-first interface
- AI-based exam performance analysis
- Canvas/LMS integration
- Advanced custom grading schemes
- Real-time exam writing or online quiz delivery

## Users, Usage Scenarios, and High-Level Requirements

### User Groups

#### Instructors (primary users) 

- Create courses, build reusable question banks, generate MCQ exams, produce multiple exam variants, upload marked exam results, and analyze student performance. 
- Reduce repetitive manual work and get useful exam insights more quickly.

#### Administrators

- Maintain the platform. 
- Manage instructor accounts, control permissions, and help ensure that the system remains reliable, secure, and organized. 
- The main goal is to protect data integrity and make sure users only access the information they are authorized to use.

### Proto-Personas 

| User Group | Goals | Pain Points |
|---|---|---|
| Instructor | Create exams quickly, reuse questions, generate variants, analyze results | Manual formatting, repetitive exam creation, spreadsheet work, hard-to-compare past results |
| Administrator | Manage users, permissions, and platform access | Preventing unauthorized access, keeping data organized, supporting instructors |
| Student | Receive fair and accurate exam grading | Student-facing access is out of scope for the MVP |

### Envisioned Usage

#### Instructor workflow

1. An instructor logs into the platform and creates a course offering, such as COSC 101 for a specific term. 
2. The instructor adds MCQ questions to a question bank, including the question prompt, answer choices, correct answer, topic, and difficulty. 
3. When preparing an exam, the instructor selects questions from the bank, arranges them, enters exam details, and generates two or more variants.
4. The system creates printable versions of the exam and separate answer keys for each variant. 
5. After the physical exams are marked externally, the instructor uploads a structured CSV result file. 
6. The system validates the file, links the results to the correct course, exam, and variant, and displays analytics such as class average, score distribution, and question-level performance. 
7. The instructor can then export the results for reporting or grading records.

#### Administrative workflow

1. An administrator logs into the platform to manage instructor accounts and system access. 
2. The administrator can create, edit, deactivate, or manage instructor accounts. 
3. The administrator also helps maintain data integrity by ensuring users have the correct permissions and that unauthorized users cannot access student result data or course information.

## Requirements

### Functional Requirements

#### User, Admin, and Authentication System

- Instructors and administrators should log in securely.
- Instructors and administrators should have role-based access control.
- Administrators should be able to create, edit, deactivate, and manage instructor accounts.
- Instructors should only be able to access their own courses, exams, question banks, and results unless additional access is granted.

#### Course and Class Management System

- Instructors should be able to create and manage courses.
- Instructors should be able to create and manage class sections or course offerings.
- Exams, questions, variants, and results should be linked to the correct course and class offering.
- Instructors should be able to view previous course offerings for comparison.

#### Question Bank Management System

- Instructors should be able to create MCQ questions.
- Each question should include a prompt, answer options, and one correct answer.
- Instructors should be able to edit, archive, or delete questions.
- Questions should be categorized by course, topic, difficulty, and learning outcome.
- Instructors should be able to search and filter questions in the question bank.
- Questions used in past exams should be archived instead of permanently deleted to prevent accidental data loss.
- Instructors should be able to import questions from structured files such as CSV.

#### Exam Creation and Management System

- Instructors should be able to create exams linked to a specific course or class.
- Instructors should be able to select questions from the question bank and add them to an exam.
- Instructors should be able to reorder, remove, or replace questions before finalizing the exam.
- Exams should store details such as title, course, date, term, total marks, and version.
- Instructors should be able to save exams as drafts before finalizing them.
- Instructors should be able to duplicate an existing exam as a starting point for a new exam.

#### Exam Variant Generation System

- The system should generate multiple variants of the same exam.
- The system should randomize question order across variants.
- The system should randomize answer option order where appropriate.
- The system should generate a matching answer key for each exam variant.
- Each exam variant should be clearly labeled, such as Version A, Version B, or Version C.
- Instructors should be able to preview each variant before exporting.

#### Exam Export System

- Instructors should be able to export generated exams in a printable format.
- Exported exams should include the course name, exam title, version, instructions, questions, and answer options.
- The system should export answer keys separately from student-facing exam copies.
- Exported exams should support layouts compatible with optically marked answer sheets.
- The system should support exporting exams as PDF files.

#### Result Import and Validation System

- Instructors should be able to upload marked exam results.
- The system should support importing results through structured files such as CSV.
- Uploaded results should be linked to the correct course, exam, and variant.
- The system should validate imported files and report errors such as missing student IDs, invalid scores, or incorrect variant labels.
- The system should store student scores and question-level responses where available.
- Instructors should be able to review imported results before confirming them.

#### Analytics and Visualization System

- The system should calculate total scores for each student.
- The system should display the class average, median, highest score, lowest score, and score distribution.
- The system should show question-level performance, such as the percentage of correct responses per question.
- The system should identify potentially problematic questions based on low success rates.
- The system should provide visualizations such as bar charts, histograms, or summary cards.
- The system should allow comparison across exam variants.
- The system should allow year-over-year comparison for the same course or exam type.
- Instructors should be able to filter analytics by course, exam, section, term, or year.

#### Results Export and Reporting System

- Instructors should be able to download exam results as CSV files.
- Instructors should be able to export summary statistics.
- Instructors should be able to export question-level analysis.
- Instructors should be able to export charts or report summaries.
- Previous exam result records should remain available for later review.

### Non Functional Requirements

- The system should provide a clear and simple interface suitable for first-time instructors.
- The main instructor workflow should require as few steps as reasonably possible.
- A basic exam creation workflow should be possible without complex training.
- The dashboard should present high-level results clearly without requiring instructors to interpret raw data manually.
- Error messages should be clear and explain what the user needs to fix.
- The system should load dashboard pages within a reasonable time for normal course-sized datasets.
- The system should handle large student result files without failing.
- Common actions such as saving questions, creating exams, and loading dashboards should complete within 1–3 seconds under normal use.
- The system must protect student result data from unauthorized access.
- The system must use secure authentication and role-based permissions.
- Passwords must not be stored in plain text.
- Uploaded files must be validated before processing.
- Instructors should only access data for courses and exams they are authorized to manage.
- The system should preserve saved exams, questions, and uploaded results accurately.
- The system should prevent accidental data loss during normal use.
- The system should provide validation before accepting important uploaded data.
- The codebase should be organized into separate modules for authentication, question banks, exams, results, and analytics.
- The database structure should support future expansion, such as additional analytics or import formats.

### User Requirements

- Instructors need to create exams quickly without repetitive work.
- Instructors need to reuse questions across exams.
- Instructors need a simple and intuitive workflow.
- Instructors need to generate exam variants easily.
- Instructors need quick insight into exam performance.
- Instructors need to identify weak questions or areas.
- Instructors need to upload and process results easily.
- Instructors need to export results for grading or reporting.
- Instructors need access to past exam data.
- Instructors need confidence that results and answer keys are correct.
- Instructors need the system to reduce workload, not increase it.
- Administrators need to manage instructor accounts.
- Administrators need to control user permissions.
- Administrators need to maintain system data.
- Administrators need the system to be reliable and manageable.
- Student data must be securely stored.
- Student results must be accurately linked to exams.
- Student data must only be accessible to authorized users.

### Technical Requirements

- The system should be a web-based application.
- The system should be optimized for desktop use.
- The system should separate frontend and backend components.
- The system should provide interfaces for instructors and administrators.
- The system should support 10 concurrent primary users.
- The system should include forms for exams, questions, and uploads.
- The system should display analytics using simple visualizations.
- The system should provide user feedback for actions and errors.
- The system should handle authentication and authorization securely.
- The system should manage users, courses, exams, questions, and results.
- The system should validate all incoming data.
- The system should process exam results and compute analytics.
- The system should store users, courses, exams, questions, and results.
- The system should maintain relationships between these entities.
- The system should retain historical exam data.
- The system should handle large volumes of student result data
- The system should require authentication for access.
- The system should enforce role-based access control.
- The system should securely store passwords.
- The system should restrict access to student data.
- The system should support CSV import for exam results.
- The system should validate uploaded files.
- The system should support exporting exam results.
- The system should calculate student scores.
- The system should compute class-level statistics.
- The system should compute basic question-level metrics.
- The system should be containerized so the frontend, backend, and database can run consistently across team members’ machines.

## Tech Stack 

| Layer | Technology | Justification |
|---|---|---|
| User Platform | Desktop web browser | Instructors and administrators will mainly use the system from laptops or desktop computers, so a browser-based system is the best fit. |
| Frontend | React | React is widely used for building modern interactive web interfaces and reusable UI components, making it suitable for dashboards, forms, and exam workflows. |
| Styling | Tailwind CSS | Tailwind CSS allows fast and consistent styling using utility classes, which helps keep the interface clean and maintainable. |
| Backend | FastAPI | FastAPI is a modern Python web framework suitable for API-driven applications, validation, authentication, and database integration. |
| Programming Language | Python | Python works well with FastAPI and is also useful for processing CSV result files and computing exam analytics. |
| Database | PostgreSQL | PostgreSQL is a reliable relational database that can store structured relationships between users, courses, exams, questions, variants, and results. |
| Authentication | JWT authentication | JWT authentication allows users to log in securely and make authenticated requests while supporting role-based access control. |
| Deployment | Docker | Docker allows the React frontend, FastAPI backend, and PostgreSQL database to run in separate containers, improving consistency across development and deployment environments. |
| Testing framework | Pytest | Industry-standard Python testing framework with concise syntax and native FastAPI TestClient support. |
| UI Testing | React Testing Library + Vitest | RTL is the Industry standard for component testing. Vitest will be the test runner using vite. |

## High level Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Data breach | Student grades and identifying information could be exposed. | Use secure authentication, password hashing, role-based permissions, and restricted backend routes. |
| Privacy violation | Instructors or users may access student data they are not authorized to view. | Enforce ownership checks for courses, exams, results, and question banks. |
| Data ingestion failures | Uploaded CSV files may be corrupted, misaligned, or in an unexpected format. | Validate files before processing and show clear error messages for missing or invalid fields. |
| Incorrect analytics | Bad data or processing errors could produce misleading exam statistics. | Add validation, preview uploaded data, and test analytics with sample datasets. |
| Variant and answer key mismatch | An incorrect answer key could make generated exams unreliable. | Generate answer keys from the same stored exam/variant data and test each generated variant. |
| Feature creep | The team may attempt too many advanced grading or analytics features. | Separate MVP features from stretch goals and focus first on core workflows. |
| Scoping overload | The project may become too large for the course timeline. | Prioritize authentication, question bank, exam generation, result upload, and basic analytics before advanced features. |
| Integration issues | The frontend, backend, and database may not connect smoothly. | Define API contracts early, use Docker, and test integration regularly. |
| Timeline pressure | The team may run out of time before completing all features. | Use milestones, weekly task planning, and early testing to avoid last-minute integration problems. |

## Assumptions

1. The system will be used mainly by instructors and administrators, not students.
2. Instructors will primarily access the system from desktop or laptop computers.
3. The system will support optically marked MCQ exams, but it will not perform optical scanning or marking itself.
4. Marked exam results will be available in a structured file format, such as CSV, for upload into the system.
5. The sponsor or instructors will provide guidance on the expected result file format before implementation.
6. Instructors will create and manage their own courses, question banks, exams, and results.
7. Administrators will be responsible for creating and managing instructor accounts.
8. Historical comparison will only be possible when previous exam data has been uploaded into the system.
9. The first version of the system will focus on core exam generation, result upload, and analysis rather than advanced analytics.
10. The system will store student result data only for authorized academic use.

## Constraints  

1. The project must be completed within the COSC 499 course timeline.
2. The scope must remain feasible for a six-person student team.
3. Automatic optical marking/scanning is out of scope.
4. Student-facing access is out of scope.
5. Mobile-first support is out of scope.
6. AI-based exam performance analysis is out of scope.
7. LMS integration, such as Canvas integration, is out of scope for the first version.
8. The system must protect student data and restrict access to authorized users only.
9. The system must be simple enough for instructors to use without extensive training.
10. The system must support large student result datasets, even though the number of instructor/admin users will likely be small.
11. The system design must remain maintainable so future teams or developers can extend it.

## Summary milestone schedule

| Milestone | Deliverable |
|---|---|
| May 25th | Project Plan Submission |
| June 1st | System Design & UI Mockups |
| June 4th | Design Presentation Video |
| June 11th | Feature Plan Summary |
| July 6th | MVP Features Demo (Feature Set 1) |
| July 13th | Peer-Tested Features & Feedback |
| July 27th | Full System Testing Results |
| August 6th/10th | Final Project Presentation |
| August 10th | Final System Submission (Feature Set 2) |

## Teamwork Planning

- Project includes planning, requirements definition, system design, frontend/backend development, database design, analytics, testing, documentation, and presentation
- Work divided based on team members’ strengths (frontend, backend, database, etc.) while maintaining shared ownership
- Modular development approach to allow parallel work and easier integration
- Use GitHub for version control:
  - Feature branches and pull requests
  - No major feature merged without at least one code review
- Regular team meetings (1–2 per week) to track progress and resolve blockers
- Use GitHub Issues / project board to:
  - Break down tasks
  - Assign responsibilities
  - Track progress
- Maintain clear communication through group chat and shared documentation

## Anticipated Hurdles

- Keeping project scope realistic and avoiding feature creep
- Agreeing on a consistent and valid result file (CSV) format
- Implementing and correctly testing exam variant generation logic
- Ensuring student data security and proper access control
- Integrating frontend and backend components smoothly
- Handling invalid or inconsistent input data during uploads
- Coordinating work across multiple team members with different schedules

## Team Strengths and Learning Goals

| Category | Ishaan | Thanmay | Kohei | Gabriel | Prashaant | Khushi |
|---|---|---|---|---|---|---|
| Experience | Backend logic, API support, data handling, GitHub workflow, project planning, backend support | Backend support, GitHub workflow, documentation, planning | Backend logic, API, Data handling, Database management | Manual and automated testing, debugging, Docker, API design. | Backend, Frontend, data handling, GitHub workflow, API handling, Docker | Backend Development, Databases, GitHub workflow, Docker, Testing |
| Good At | Backend development, exam logic, Planning, writing, coordination , problem solving | Project coordination, API design, backend support, GitHub workflow | Backend development, API design, data pipelines | Workflow testing, backend support, database, and workflow management | Backend, frontend, API handling, data handling | Security Assurance, Backend Development, Quality Assurance, Documentation |
| Expect to Learn | Deeper backend architecture and exam generation testing, system design, and production-style teamwork | Large-team integration, role-based access, and system design | Advanced database design for analytics, TDD-based backend development, cross-team API coordination | Automated  and regression testing, backend architecture  in a larger project | Better CI testing, better project deployment, Database management | Get better at Frontend Development, Integration workflow, improving automated testing and system reliability |

## Anticipated Work Distribution

| Category of Work / Features | Ishaan | Thanmay | Kohei | Gabriel | Prashaant | Khushi |
|---|---|---|---|---|---|---|
| Project Management: Kanban Board Maintenance | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Requirements and Project Plan | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| System Architecture Design | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Use Case and DFD Diagrams | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| ER Diagram and Database Design | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| User Interface Design and Mockups | ✓ |  |  |  | ✓ | ✓ |
| Frontend Development | ✓ |  |  |  | ✓ | ✓ |
| Backend API Development |  | ✓ | ✓ | ✓ | ✓ | ✓ |
| Authentication and Role-Based Access | ✓ | ✓ | ✓ |  |  | ✓ |
| Course and Question Bank Features | ✓ | ✓ |  |  |  | ✓ |
| Exam Creation and Variant Generation | ✓ |  | ✓ | ✓ | ✓ |  |
| CSV Import and Result Management |  |  |  | ✓ | ✓ | ✓ |
| Analytics Dashboard | ✓ | ✓ |  |  |  | ✓ |
| Testing and QA |  |  |  | ✓ | ✓ | ✓ |
| Documentation |  | ✓ |  |  | ✓ | ✓ |
| Presentation Preparation | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Video Editing | ✓ | ✓ |  |  |  |  |
| Final Team Report | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
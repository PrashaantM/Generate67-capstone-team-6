# Project Proposal for Project #2

**Team Number:** Team 06  

**Team Members:**  
- Ishaan Singh Yadav  
- Thanmay Gopal  
- Kohei Sawabe  
- Gabriel Sofekun  
- Prashaant Mudgala  
- Khushi Lakshmi Kishan  

---

## Overview

This project is an open-source educational technology platform for managing optically marked multiple-choice exams. The system helps instructors create MCQ exams, manage reusable question banks, generate exam variants, upload externally marked result files, and view performance analytics. The goal is to reduce repetitive exam preparation work and centralize exam analysis.

---

### Project purpose or justification (UVP)

The purpose of this software is to simplify the generation, management, and analysis of optically marked MCQ exams within a single platform.

The system solves the problem of instructors using multiple disconnected tools for:
- Question banks  
- Exam formatting  
- Variant creation  
- Answer keys  
- Result analysis  

It reduces manual effort by enabling:
- Reusable question banks  
- Automated exam variant generation  
- Integrated analytics dashboards  

**Unique Value Proposition:**
- All-in-one exam workflow system  
- Open-source and customizable  
- No licensing cost  
- Better structure and analytics compared to spreadsheets  

---

### High-level project description and boundaries

The MVP is a desktop-based web application with instructor and administrator roles.

**Instructors can:**
- Create courses and exams  
- Manage question banks  
- Generate exam variants  
- Export printable exams and answer keys  
- Upload result CSV files  
- View analytics  

**Administrators can:**
- Manage instructor accounts  
- Control system access  

**Boundary:**
- The system does NOT perform optical scanning or marking  
- It only processes externally marked results  

---

### Measurable project objectives and related success criteria (scope of project)

#### Success Criteria
- Create and manage courses and exams successfully  
- Reuse and manage question banks  
- Generate multiple exam variants  
- Produce correct answer keys  
- Export printable exams  
- Upload and validate CSV results  
- Display analytics (average, median, distribution, etc.)  
- Compare historical performance  
- Enforce role-based access  

#### In Scope
- Authentication and role-based access  
- Instructor and admin dashboards  
- Course and question bank management  
- Exam creation and variant generation  
- CSV upload and validation  
- Analytics dashboard  
- Desktop web interface  

#### Out of Scope
- Optical scanning/marking  
- Student-facing interface  
- Mobile-first UI  
- AI analytics  
- LMS integration  
- Real-time online exams  

---

## Users, Usage Scenarios and High Level Requirements

### Users Groups

**Instructors (Primary Users):**
- Create exams and question banks  
- Generate variants  
- Upload results and analyze performance  

**Administrators:**
- Manage accounts and permissions  
- Maintain system security and integrity  

---

### Envisioned Usage

#### Instructor Workflow
1. Login and create course  
2. Add questions to question bank  
3. Create exam and generate variants  
4. Export exam and answer keys  
5. Upload CSV result file  
6. View analytics  
7. Export results  

#### Administrative Workflow
1. Login as admin  
2. Manage instructor accounts  
3. Ensure proper permissions and security  

---

### Requirements

#### Functional Requirements

- User authentication and role-based access  
- Course and class management  
- Question bank system  
- Exam creation and editing  
- Exam variant generation  
- Exam export (PDF)  
- Result upload and validation  
- Analytics and visualization  
- Results export  

---

#### Non-functional Requirements

- Simple and intuitive UI  
- Fast response time (1–3 seconds)  
- Secure authentication and data protection  
- Scalable for large datasets  
- Clear error messages  
- Modular and maintainable codebase  

---

#### User Requirements

- Easy exam creation  
- Question reuse  
- Simple workflow  
- Quick analytics insights  
- Secure and accurate data handling  

---

#### Technical Requirements

- Web-based system  
- Desktop optimized  
- Frontend-backend separation  
- Secure authentication (JWT)  
- CSV import/export  
- Analytics computation  
- Containerized deployment  

---

## Tech Stack

| Layer | Technology | Justification |
|------|-----------|--------------|
| User Platform | Desktop Browser | Best suited for instructors |
| Frontend | React | Modern UI and reusable components |
| Styling | Tailwind CSS | Fast and consistent styling |
| Backend | FastAPI | Efficient API development |
| Language | Python | Good for analytics and CSV processing |
| Database | PostgreSQL | Reliable relational database |
| Auth | JWT | Secure authentication |
| Deployment | Docker | Consistent environments |
| Testing | Pytest | Backend testing |
| UI Testing | React Testing Library + Vitest | Component testing |

---

## High-level risks

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Data breach | Exposure of student data | Secure auth, hashing, RBAC |
| Privacy violation | Unauthorized access | Ownership checks |
| Data ingestion failure | Invalid CSV files | Validation + error messages |
| Incorrect analytics | Misleading results | Data validation |
| Variant mismatch | Wrong answer keys | Testing generation logic |
| Feature creep | Over-scoping | Focus on MVP |
| Integration issues | System failure | Early API contracts |
| Timeline pressure | Incomplete features | Milestones + planning |

---

## Assumptions and constraints

### Assumptions
- Used by instructors/admins only  
- Desktop usage  
- CSV result format available  
- Focus on core features first  

### Constraints
- Must fit course timeline  
- No optical scanning  
- No student UI  
- No mobile-first design  
- Must ensure data security  

---

## Summary milestone schedule

| Milestone | Deliverable |
|----------|------------|
| May 25 | Project Plan |
| June 1 | Design + UI Mockups |
| June 4 | Design Video |
| June 11 | Feature Plan |
| July 6 | MVP Demo |
| July 13 | Peer Testing |
| July 27 | Full Testing |
| Aug 6/10 | Final Presentation |
| Aug 10 | Final Submission |

---

## Teamwork Planning and Anticipated Hurdles

### Teamwork Planning
- Modular development  
- GitHub workflow with PR reviews  
- Weekly meetings  
- Task tracking via GitHub Issues  

### Anticipated Hurdles
- Scope control  
- CSV format consistency  
- Variant generation complexity  
- Data security  
- Integration challenges  

---

## Team Strengths and Learning Goals

| Category | Ishaan | Thanmay | Kohei | Gabriel | Prashaant | Khushi |
|----------|--------|---------|-------|---------|-----------|--------|
| Experience | Backend, API | Backend support | Backend, DB | Testing, Docker | Full stack | Backend, DB |
| Good At | Backend, planning | Coordination | APIs, data | Testing | Full stack | Security, QA |
| Expect to Learn | Architecture | Integration | Advanced DB | Automation | Deployment | Frontend + testing |

---

## Anticipated Work Distribution

| Work | Ishaan | Thanmay | Kohei | Gabriel | Prashaant | Khushi |
|------|--------|---------|-------|---------|-----------|--------|
| Project Management | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Architecture | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| UI Design | ✓ | ✓ | | | | |
| Frontend | ✓ | ✓ | ✓ | | | |
| Backend | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Auth System | ✓ | ✓ | ✓ | ✓ | | |
| Database | | | ✓ | ✓ | | |
| Analytics | | | ✓ | | ✓ | |
| Testing | | | ✓ | ✓ | | ✓ |
| Documentation | ✓ | | | | | ✓ |
| Final Report | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
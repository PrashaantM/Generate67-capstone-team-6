# Teaching Assistant Permission Matrix

TA access is assigned per course offering. Creating or inviting a TA account does not grant access by itself. An instructor must open the course Collaborators panel, expand **Offering access** beside the TA, select the permitted read-only workflow areas, and save.

| Workflow | Instructor / co-instructor | TA with permission | TA without permission |
| --- | --- | --- | --- |
| View assigned offering | Allowed | Allowed when at least one permission is selected | 404 |
| View exams | Allowed | Allowed with **Exams** | 404 |
| View roster | Allowed | Allowed with **Roster** | 404 |
| View result-upload history | Allowed | Allowed with **Results** | 404 |
| View analytics | Allowed | Allowed with **Analytics** | 404 |
| Create or edit courses/offerings/exams | Allowed | Denied | Denied |
| Add, edit, import, or remove roster students | Allowed | Denied | Denied |
| Upload results | Allowed | Denied | Denied |
| Question banks | Allowed | Denied | Denied |
| Export exam files | Allowed | Denied | Denied |
| Administration and collaborator management | Course owner/authorized instructor | Denied | Denied |

Unassigned or permission-denied offering, exam, roster, result, and analytics resources return `404` to prevent resource discovery. Mutation endpoints independently require the instructor role and do not rely on frontend visibility.

Removing all permissions for an offering deletes that assignment. Removing the TA from the course deletes all offering assignments immediately. Assignment changes and administrator TA lifecycle changes are recorded in the audit log.

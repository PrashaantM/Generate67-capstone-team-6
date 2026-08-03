# MCQ Exam Management Platform — UI Redesign & Feature Specification

## 1. Authentication & Login Screen Enhancements
* **Remember Me / Save Session:** Add a "Remember me" checkbox on the login screen to persist user sessions/refresh tokens so instructors do not need to re-authenticate frequently.
* **Password Visibility Toggle:** Add an eye/eye-off icon toggle inside the password input field to allow users to view or mask their typed password.

## 2. Global Header & Navigation Redesign
* **Remove Old Top Nav Bar:** Strip out the existing multi-link top navigation bar completely.
* **New Single-Line Global Header:**
  * **Left Side:** Application Project Logo.
  * **Right Side (Left-to-Right order):**
    1. `Courses` (Direct link/reset to Home Dashboard).
    2. `Profile` (User profile settings).
    3. `Hamburger Menu Icon` (`☰`).
    4. `Logout` button/icon (red styling).
* **Hamburger Menu Contents:** Clicking the menu opens a dropdown/drawer containing direct navigation to existing standalone pages:
  * `Exams` (Navigates to current top-bar "Exams" page).
  * `Question Banks` (Navigates to current top-bar "Question Banks" page).
  * `Exports` (Navigates to current top-bar "Exports" page).
  * `Help & Onboarding` (Replays the onboarding walkthrough guide).

## 3. Home Page as "Courses Dashboard" Layout (2-Column Split)
* **Default Route:** The main home page `/` after login is now the **Courses Dashboard**.
* **Column 1: Left Vertical Sidebar (25%–30% Screen Width)**
  * **Line 1 (Header Row):** Left-aligned title `"Courses"`; Right-aligned link/button `"Create Course"`.
  * **Line 2 (Search Bar):** Full-width text input with placeholder text `"Search Courses"`.
  * **Line 3 (Filter Toggle):** Segmented toggle control for `"Active"` and `"Archived"`. Clicking switches the list between active and archived course offerings.
  * **Line 4+ (Course Card List):** A vertical stack of clickable course cards:
    * **Main Text:** Course ID (e.g., `COSC 111`, `MATH 200`).
    * **Subtext:** Course Name and Offering term (e.g., `Introduction to Programming - Fall 2026`).
    * **Selection State:** The currently selected card must display an accent border and distinct background color.

## 4. Column 2: Right Workspace Layout (70%–75% Screen Width)
The right side of the screen is divided vertically into two stacked sections:

### Section 1: Top "Course Details" & Action Bar (Compact Height)
* **Line 1 (Header & Navigation Tabs):**
  * **Left:** Title `"Course Details"` with an Info Icon (`ⓘ`) next to it. Hovering over the icon displays a tooltip: `"Select a course to view details"`.
  * **Right:** Three navigation view buttons: `[Student Roster]`, `[Student Reports]`, and `[Analytics]`.
* **Line 2 (Collaborators Row - Single Line):**
  * Displays the existing Collaborators UI (Co-instructors / TAs) compacted into a single horizontal row with an `"Add Collaborator"` button.
* **Line 3+ (Collaborator Overflow Handling):**
  * Added users' avatars/names appear here.
  * If the list overflows the horizontal line, truncate with a clickable small text link `"read more..."`.
  * Clicking `"read more..."` expands the row vertically to line 4+ to show all collaborators; displays `"show less"` to minimize back to one line.

### Section 2: Main Content Workspace (Fills Remaining Height)
This container sits directly below Section 1, spans 70%–75% width, and matches the bottom edge of the left vertical sidebar. Its content changes dynamically based on the active view:

* **Default View (When Course Selected): Exams List Cards**
  * Renders the existing course exams list in card format (Title, Date, Question/Variant count, Avg Score, Status badge).
  * **Custom Status Overrides:** Instructors can mark an exam as `"Ongoing"` (which pins/sorts the card to the very top of the list) or mark as `"Graded"` (displays a visual `"Graded"` badge without altering underlying workflow permissions).
  * **Navigation:** Clicking an exam card opens the existing **Exam Details Page** in a new route/view. Clicking browser Back or a breadcrumb returns the user to this exact course dashboard state.
* **"Student Roster" View (When Student Roster button clicked in Section 1):**
  * Renders the existing Student Roster management table directly inside Section 2.
  * **UI Simplification:** Remove the current `+` modal trigger button; render the "Add Student", "Import CSV", and "Export" action buttons directly visible at the top of the Section 2 workspace.
* **"Student Reports" View (When Student Reports button clicked in Section 1):**
  * Embeds the already-implemented **Student Reports & Export** page exactly as-is inside Section 2.
* **"Analytics" View (When Analytics button clicked in Section 1):**
  * **Placeholder Banner:** Displays text: *"Not Implemented Feature. Will show collective analytics of exams in the course i.e. the trends on all quizzes, midterms, and final."*
  * **Below Banner:** Shows the existing list of course exams that currently have analytics available.

## 5. Question Authoring Enhancements (A–E Conventional Format)
* **Standardize to 5 Options:** When creating or editing an MCQ question, always render exactly 5 answer option slots labeled **A, B, C, D, and E** to match conventional bubble sheet formats.
* **Allow Blank Distractors:** Instructors can leave options (e.g., D and E) blank without triggering form validation errors and without being forced to click a "Delete Option" trash button. Blank options are ignored during exam generation/grading while preserving the A–E layout.

## 6. Canvas LMS Integration (Student & Course Data Sync)
* **Canvas Connection Option:** Provide a "Connect with Canvas" integration workflow in the course creation/roster area.
* **Data Ingestion:** Allow instructors to authenticate via Canvas API token/OAuth to automatically pull and import:
  * Course offerings / names.
  * Student roster data (Student Name, Student Number/ID, Email).

## 7. First-Time User Onboarding Guide
* **Interactive Walkthrough:** An overlay/popover step-by-step tour that triggers on first login after account creation.
* **Tour Stops:**
  1. Left Sidebar (Course switching & search).
  2. Top Header (Hamburger navigation to standalone pages).
  3. Course Details & Collaborators row.
  4. Workspace Action Buttons (Roster, Reports, Analytics).
* **Controls:** `[Skip]`, `[Next]`, `[Back]`, `[Done]`.
* **Replayability:** Can be relaunched anytime via `Hamburger Menu -> Help & Onboarding`.
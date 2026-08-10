# **Weekly Team Log**

# 4th August, 2026 (Tuesday) - 9th August, 2026 (Sunday)

### Timesheet

![alt text](Khushi(4thAugust-9thAugust).png)

**Total Time:** **35:25:28**

### Current Tasks

* [UBCO-COSC499-S2026/capstone-team-6#633](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/633)

  * Improve the Course Offering creation workflow:

    * Automatically generate course offering section numbers instead of requiring instructors to manually enter them.
    * Generate sequential three-digit section numbers such as `001`, `002`, and `003`.
    * Generate sections independently for each course, term, and year combination.
    * Keep the backend as the source of truth for section assignment.
    * Prevent concurrent offering creation requests from receiving the same section number.
    * Preserve previously used section identifiers, including archived offerings.
    * Display the expected automatically generated section in the frontend before creation.
    * Make the generated section read-only when creating an offering.
    * Preserve manual section editing for existing offerings.
    * Add backend and frontend tests for the automatic section workflow.
    * Rework the implementation after the original Pull Request #636 became difficult to safely rebase onto the latest `dev`.

* [UBCO-COSC499-S2026/capstone-team-6#624](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/624)

  * Improve the instructor Analysis and Visualization workflow:

    * Allow instructors to open an exam's analysis directly from the Course Analytics workspace.
    * Preserve navigation back through `Course Details → Analytics → Exam Analysis`.
    * Redesign the Exam Analysis page into a more compact dashboard.
    * Display all major analytics visualizations together instead of requiring separate analysis tabs.
    * Add a compact generated-variant filter beside the analysis title.
    * Display summary statistics as dashboard metric cards.
    * Add a `Questions to Review` summary metric.
    * Integrate Student Reports directly into the exam analysis workflow.
    * Display Score Distribution, Question Analysis, Variant Performance, Question Similarity, and Course Performance Trend in the redesigned dashboard.
    * Update PDF analysis export for the new dashboard layout.
    * Preserve loading, empty, error, filtering, and asynchronous request handling.
    * Update frontend tests for the redesigned analysis workflow.

* Participate in final project stabilization:

  * Review teammate pull requests against the latest `dev` branch.
  * Re-review pull requests after requested changes were addressed.
  * Check for blocking integration, testing, and regression issues before approval.
  * Run frontend regression tests after the final analytics changes.
  * Verify that final workflows remain compatible with the redesigned instructor workspace.
  * Assist with final application testing and cleanup before submission.

* Prepare final project deliverables:

  * Continue refining the final project presentation.
  * Prepare for the final project presentation and demonstration.
  * Review the completed application against the project's User Requirements and Functional Requirements.
  * Work on the Final Design and Analysis Report.
  * Review the final system architecture, DFDs, requirements, and implemented workflows against the completed application.
  * Update documentation so that it reflects the final system rather than earlier design assumptions.

### Progress Update

| **TASK/ISSUE #**                                                                                                                                          | **STATUS**  | **SIZE** |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------- |
| [UBCO-COSC499-S2026/capstone-team-6#633](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/633) – Automatic Course Offering Sections           | Completed   | S        |
| [UBCO-COSC499-S2026/capstone-team-6#624](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/624) – Analysis Workflow and Dashboard Improvements | Completed   | L        |
| Final Project Presentation and Demonstration                                                                                                              | Completed | L        |
| Final Design and Analysis Report                                                                                                                          | Completed | L        |
| Final Regression Testing and PR Reviews                                                                                                                   | Completed | M        |

### Cycle Goal Review (Retrospective)

* **What went well:**

  * I completed the remaining improvements to the Course Offering creation workflow through Pull Request **#664**, replacing manually entered sections with automatically generated sequential section numbers.
  * The final implementation keeps section generation controlled by the backend and includes concurrency protection so simultaneous offering creation requests cannot accidentally receive the same section.
  * The frontend now previews the expected generated section while creating an offering and prevents instructors from modifying the automatically assigned value.
  * I completed Pull Request **#667**, which substantially improved the instructor Analysis workflow and made course-level and exam-level analytics feel like one connected workflow.
  * Course Analytics now takes instructors directly to an exam's Analysis page rather than requiring them to navigate through the Exam Details page and select another Analysis action.
  * The redesigned Exam Analysis page presents the major analytics information together in a compact dashboard, reducing unnecessary navigation between separate analysis sections.
  * Student Reports were successfully integrated into the exam analysis workflow so instructors can switch between aggregate analysis and student-level reporting without leaving the exam context.
  * The final analytics implementation retained important behaviour from the previous implementation, including variant filtering, PDF export, asynchronous request protection, empty states, and course-performance analysis.
  * Frontend regression testing for Pull Request #667 completed successfully with **76 test files and 1,316 tests passing**.
  * I continued reviewing teammate pull requests against the latest `dev` branch rather than only checking whether individual requested changes had been resolved, which helped identify integration concerns before final merges.
  * The project was moving from feature development into final stabilization, documentation, presentation, and submission preparation, with the major functionality required for my assigned areas completed.

* **What was done:**

  * Initially worked on Pull Request **#636** for Issue **#633** to automate Course Offering section assignment.

  * Implemented backend logic for determining the next sequential section number for a specific course, term, and year.

  * Designed generated section numbers using a consistent three-digit format such as `001`, `002`, and `003`.

  * Included archived offerings when calculating the next section so historical section identifiers are not reused.

  * Added handling for legacy non-numeric section values so they do not interfere with automatic numeric section generation.

  * Added a backend endpoint that allows the frontend to retrieve the expected next section before an offering is submitted.

  * Added transaction-scoped PostgreSQL advisory locking so concurrent creation requests for the same course, term, and year cannot calculate the same section.

  * Updated Course Offering creation so the backend calculates the section within the same transaction used to create the offering.

  * Updated duplicate-offering validation and numeric section ordering to support the new workflow.

  * Updated backend schemas so newly created offerings no longer require the client to submit a section.

  * Updated the Course Offering modal to request and display the automatically generated section.

  * Made the generated section field read-only during creation while preserving section editing for existing offerings.

  * Added protection against stale asynchronous section requests when instructors rapidly change the selected term or year.

  * Updated backend Course Offering tests, Course Offering modal tests, and Course Dashboard workflow tests for automatic section generation.

  * Closed Pull Request **#636** after rebasing against the rapidly changing `dev` branch caused the branch to become unsuitable for a clean merge.

  * Reworked and reapplied the required Course Offering changes on top of the latest `dev` branch as Pull Request **#664**, avoiding the problematic branch history and ensuring compatibility with newer Course Offering changes.

  * Addressed integration and review concerns on Pull Request #664 and successfully merged the final implementation.

  * Completed Pull Request **#667** for Issue **#624**, redesigning and integrating the Analysis workflow.

  * Updated Course Analytics so exams with available analytics navigate directly to `/exams/{exam_id}/analysis`.

  * Added support for restoring the Course Analytics workspace through the `view=analytics` query parameter.

  * Updated Analysis breadcrumbs to follow the workflow:

    * Course Details.
    * Analytics.
    * Current Exam Analysis.

  * Updated Delete Analysis behaviour so instructors return directly to the Course Analytics workspace.

  * Redesigned the Exam Analysis page from separate analysis-section tabs into a dashboard-style overview.

  * Added top-level `Overview` and `Student Report` workspaces.

  * Embedded Student Reports directly within the exam-specific Analysis page.

  * Added a compact generated-variant selector beside the Analysis page title.

  * Redesigned the analysis summary into seven metric cards:

    * Students.
    * Average.
    * Median.
    * Standard Deviation.
    * Lowest.
    * Highest.
    * Questions to Review.

  * Added `Questions to Review` calculation using weak point-biserial or discrimination values to highlight potentially problematic questions.

  * Redesigned the analytics content into dashboard sections for:

    * Score Distribution.
    * Question Analysis.
    * Variant Performance.
    * Question Similarity.
    * Course Performance Trend.

  * Kept visualizations fixed within dashboard sections while allowing larger detail tables to scroll independently.

  * Preserved filtering of exams without valid processed result data from Course Performance Trend calculations so missing results are not represented as genuine zero-percent performance.

  * Updated chart sizing, typography, responsive behaviour, accessibility semantics, and supporting CSS for the new dashboard.

  * Updated PDF export so the complete dashboard can be captured directly rather than programmatically switching between individual analysis tabs.

  * Updated Student Reports components so they can operate inside a fixed exam context without overriding the parent Analysis page metadata or displaying redundant exam-selection controls.

  * Updated the layout metadata hook to support embedded pages without allowing child pages to overwrite parent workspace information.

  * Updated frontend analysis, chart, course dashboard, exam analysis, student reporting, and export tests to reflect the redesigned workflow.

  * Performed manual testing of navigation, variant filtering, Student Report switching, analytics quadrants, PDF export, Delete Analysis behaviour, responsive layouts, and Course Analytics restoration.

  * Ran the complete frontend test suite with **76/76 test files and 1,316/1,316 tests passing**.

  * Continued reviewing teammate pull requests during final project stabilization.

  * Compared changes against the latest `dev` branch when reviewing PRs because the application was changing rapidly during the final integration period.

  * Re-reviewed pull requests after requested changes were addressed to ensure that the PR as a whole remained safe to merge.

  * Checked implementation scope, branch dependencies, regression risk, automated tests, and remaining blocking issues during reviews.

  * Continued final presentation preparation and application review.

  * Began consolidating the completed implementation into the Final Design and Analysis Report, including reviewing the final architecture, requirements, workflows, and design diagrams against the implemented system.

* **What didn't go well:**

  * Pull Request **#636** could not be cleanly completed because the `dev` branch changed significantly while the Course Offering work was being developed.
  * Rebasing #636 introduced integration problems and made it increasingly difficult to distinguish the intended Course Offering changes from newer changes already introduced into `dev`.
  * Instead of continuing to repair an increasingly problematic branch, I had to close #636 and recreate the required implementation from the latest `dev` state as Pull Request **#664**. This duplicated some integration effort but produced a much cleaner and safer final PR.
  * The final stage of development involved frequent changes to shared frontend components and instructor workflows, increasing the risk of regressions and requiring repeated comparison against the newest `dev` state.
  * Redesigning the Analysis page affected several connected areas at once, including Course Analytics navigation, Exam Analysis, Student Reports, charts, layout metadata, PDF export, responsive styling, and frontend tests.
  * Embedding Student Reports required additional work to ensure child pages did not overwrite the parent Analysis workspace metadata or expose redundant exam-selection controls.
  * The redesigned analytics dashboard required substantial test updates because the previous tests assumed users navigated between individual analysis tabs rather than viewing all analysis sections simultaneously.
  * Balancing final feature work, PR reviews, regression testing, presentation preparation, and the Final Design and Analysis Report made this cycle particularly time-sensitive.
  * Because the application changed considerably throughout the project, parts of the original design documentation no longer exactly represented the final implementation and therefore required careful review and revision before submission.

* **Process Retrospective:**

  * When a feature branch becomes significantly outdated relative to a rapidly changing shared branch, rebuilding the focused changes from the latest `dev` state can be safer and more efficient than repeatedly resolving increasingly complex rebase conflicts.
  * Pull Request #636 reinforced the importance of keeping final-cycle branches short-lived because shared components were changing frequently as multiple team members completed last-minute requirement gaps.
  * Backend-controlled section generation is more reliable than allowing the frontend to determine section identifiers because the backend can enforce uniqueness and handle concurrent requests transactionally.
  * Previewing automatically generated values in the frontend still improves usability even when the backend remains the authoritative source of truth.
  * Analytics navigation should follow the instructor's actual task. If an instructor selects an exam from an Analytics workspace, taking them directly to that exam's analytics is clearer than routing them through an intermediate Exam Details page.
  * Embedding related functionality such as Student Reports within the Analysis workflow reduces unnecessary context switching while still allowing the underlying components to remain reusable.
  * Complex dashboard redesigns require regression testing beyond the changed component because navigation, responsive behaviour, export functionality, embedded components, and accessibility can all be affected.
  * During the final integration period, PR reviews need to compare the entire change against the latest `dev` branch rather than only verifying that previously requested changes were addressed.
  * The successful **1,316-test frontend regression suite** provided strong confidence that the Analysis redesign did not introduce regressions across the existing frontend.
  * Final documentation should be verified against the implemented application rather than relying entirely on early design artifacts because architecture, workflows, schemas, and UI decisions naturally evolved throughout development.
  * Completing the final report and presentation alongside regression testing helped expose inconsistencies between the original design and the completed system that could then be corrected before submission.

### Next Cycle Goals (Personal plan for next week)

* Complete the Final Design and Analysis Report and ensure that the documented architecture, requirements, workflows, DFDs, and design decisions accurately represent the final implementation.
* Finalize and rehearse the final project presentation and demonstration.
* Complete the final COSC 499 project presentation with the team.
* Perform final regression and workflow testing against the latest `dev` branch before submission.
* Review any remaining teammate pull requests and verify that no blocking integration or regression issues remain.
* Confirm that all assigned User Requirements and Functional Requirements are implemented, tested, and correctly represented in the final documentation.
* Verify the final Course Management, Course Offering, Results, Analysis, Student Reporting, and instructor navigation workflows.
* Assist with final repository cleanup, documentation updates, testing reports, and submission preparation.
* Ensure the final project deliverables accurately communicate the completed system, the team's design decisions, technical challenges, lessons learned, and project outcomes.

---

# 31st July, 2026 (Friday) - 3rd August, 2026 (Monday)

### Timesheet

![alt text](Khushi(31stJuly-3rdAugust).png)

**Total Time:** **06:23:49**

### Current Tasks

* Prepare the final project presentation:
    * Plan the presentation structure and divide content among team members.
    * Refine slides to clearly communicate the project problem, solution, and value proposition.
    * Prepare slides explaining the implemented system and instructor workflow.
    * Document technical challenges, lessons learned, and project outcomes.
    * Review slide content for consistency, readability, and presentation timing.
    * Coordinate with team members to reduce repeated content and ensure all major features are represented.

* Continue the Analysis and Visualization functionality:
    * Integrate course-level performance analysis into the frontend.
    * Display exam performance across different offerings, terms, sections, and years.
    * Connect the existing course-performance backend endpoint to the instructor-facing interface.
    * Present historical exam statistics in a clear trend visualization.
    * Handle exams without processed result data so they are not represented as genuine zero-percent scores.
    * Add appropriate loading, empty, and error states.
    * Add or update frontend tests for the historical performance analysis workflow.

* Participate in final project coordination:
    * Attend team meetings to coordinate the final presentation and remaining development work.
    * Review the current state of the application and identify unfinished functionality.
    * Discuss responsibilities for final testing, documentation, and presentation preparation.

### Progress Update

| **TASK/ISSUE #** | **STATUS** | **SIZE** |
|------------------|------------|----------|
| Final Project Presentation | In Progress | L |
| [UBCO-COSC499-S2026/capstone-team-6#513](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/513) – Historical Performance Analysis | In Progress | S |

### Cycle Goal Review (Retrospective)

* **What went well:**
    * I made substantial progress on the final project presentation by helping organize the slide structure and clearly communicate the problem, implemented solution, major functionality, technical challenges, and lessons learned.
    * The presentation work helped consolidate the project into a clear narrative and identify the most important features and outcomes to demonstrate.
    * I reviewed the existing Analysis and Visualization implementation and began working on the remaining historical performance analysis functionality endpoint.
    * The backend course-performance endpoint and supporting frontend components already provide a useful foundation for comparing exam performance across different years and course offerings.
    * Team coordination helped clarify the remaining work required for the presentation, application stabilization, and final submission.

* **What was done:**
    * Worked on the final presentation structure and slide content.
    * Prepared and refined slides covering:
        * The project introduction and problem statement.
        * The unique value proposition and implemented solution.
        * The instructor workflow and major application features.
        * Technical challenges encountered during development.
        * Lessons learned from communication, pull-request reviews, planning, and integration.
        * The overall project outcome and final reflection.
    * Reviewed slide formatting and wording to keep the presentation concise and suitable for oral delivery.
    * Coordinated presentation responsibilities with team members and discussed how individual sections would connect.
    * Continued working on the Analysis Tools functionality for comparing exam performance across different offerings and years.
    * Reviewed the existing course-performance API integration and the historical performance visualization components.
    * Worked on connecting historical performance data to the appropriate instructor workflow.
    * Investigated handling for exams without processed results so missing data is not incorrectly displayed as a zero-percent performance result.
    * Participated in a team meeting to discuss final presentation preparation and remaining project responsibilities.

* **What didn't go well:**
    * The historical performance analysis was not completed during this period.
    * Although the backend endpoint and parts of the frontend implementation already existed, additional integration work was required to make the feature accessible from the intended instructor workflow.
    * The implementation also required careful handling of exams with no processed student results because displaying these exams as zero-percent scores would create a misleading performance trend.
    * Most of the available time was required for final presentation preparation, leaving less development time for completing and testing the historical analysis feature.
    * Coordinating presentation content across multiple contributors required several revisions to avoid repetition and maintain a consistent narrative.

* **Process Retrospective:**
    * Preparing the presentation before all remaining functionality was finalized helped identify gaps that still needed development or clearer explanation.
    * Presentation responsibilities should be divided early, but the complete deck should still be reviewed as one narrative to prevent repeated information and inconsistent terminology.
    * Reusing the existing backend course-performance endpoint and frontend visualization components is more efficient than developing a separate historical-analysis workflow.
    * Missing result data must be distinguished from genuine zero-percent performance data to ensure analytics remain accurate and meaningful.
    * Balancing presentation preparation with unfinished development work requires explicit prioritization so that essential functionality is completed without reducing presentation quality.

### Next Cycle Goals (Personal plan for next week)

* Complete the historical performance analysis interface for comparing exams across offerings and years.
* Connect the course-performance data and trend visualization to the instructor workflow.
* Add loading, error, empty, and zero-result handling for historical performance data.
* Add or update frontend tests for the completed performance-analysis workflow.
* Finalize presentation slides, rehearse the assigned sections, and adjust content based on timing and team feedback.
* Assist with final regression testing, documentation updates, and project submission preparation.

---

## 24th July, 2026 (Friday) - 30th July, 2026 (Thursday)

### Timesheet
[View Clockify Time Report Summary for 24th July - 30th July, 2026 as PDF](Clockify_Time_Report_Summary_07_24_2026-07_30_2026.pdf)

![alt text](Khushi(24thJuly-30thJuly).png)

**Total Time:** **30:32:47**

### Current Tasks

* [UBCO-COSC499-S2026/capstone-team-6#513](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/513)
    * Complete the frontend Analysis and Visualization dashboard:
        * Integrate backend analytics endpoints into the instructor workflow.
        * Display overall exam statistics and summary cards.
        * Display score distribution visualizations.
        * Display question-level item analysis.
        * Display generated variant performance summaries.
        * Display cross-variant similarity analysis.
        * Support filtering analysis by generated variant.
        * Export the complete analysis dashboard as a PDF.
        * Add loading, error, and empty states.
        * Add frontend tests for analysis workflows.

* Address review feedback for frontend implementation:
    * Fix issues identified during pull request reviews.
    * Improve analysis page behaviour and error handling.
    * Resolve merge conflicts from earlier frontend branches.
    * Validate compatibility with the redesigned exam workflow.
    * Ensure frontend tests continue passing after integration.

* Review teammate pull requests:
    * Verify implementation correctness and requirement coverage.
    * Review CI results and automated tests.
    * Identify blocking issues and required follow-up changes.
    * Participate in review discussions and merge coordination.

* Participate in final project stabilization:
    * Perform regression testing across analysis and results workflows.
    * Coordinate frontend integration with recent redesign changes.
    * Assist teammates with merge conflicts and implementation reviews.

### Progress Update

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td><a href="https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/513">UBCO-COSC499-S2026/capstone-team-6#513</a></td>
        <td>Completed</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:**
    * I completed the frontend implementation for the Analysis and Visualization feature, connecting the analytics backend completed in the previous cycle to a complete instructor-facing dashboard.
    * The dashboard now provides a single location for instructors to view exam statistics, score distributions, question analysis, variant performance, similarity analysis, and exportable reports.
    * I successfully integrated PDF export so instructors can download the analysis dashboard as a formatted report.
    * Despite significant merge conflicts caused by earlier frontend branches, I was able to recover the work by creating a new integration branch and preserving all completed functionality.
    * I continued reviewing teammate pull requests throughout the cycle to help identify blocking issues before merging into the development branch.

* **What was done:**
    * Completed Pull Request **#562** implementing the frontend Analysis and Visualization dashboard for Issue **#513**.
    * Connected the frontend to the backend analysis endpoints implemented in Pull Request #515.
    * Added analysis overview cards displaying:
        * Student count.
        * Mean percentage.
        * Median percentage.
        * Minimum percentage.
        * Maximum percentage.
    * Added interactive visualizations for:
        * Score distribution.
        * Question difficulty and discrimination.
        * Variant performance.
        * Cross-variant similarity.
    * Added question-level analysis tables displaying item statistics returned by the backend.
    * Implemented generated variant filtering so instructors can analyze either all variants together or an individual generated variant.
    * Implemented complete PDF export functionality for the analysis dashboard, including rendering multiple dashboard sections into a downloadable report.
    * Added loading, empty, success, and error states throughout the analysis workflow.
    * Updated frontend tests to validate the new analysis interface and integration with backend responses.
    * Performed regression testing after integrating with the redesigned exam workflow.
    * Reviewed teammate pull requests, verified CI status, discussed requested changes, and participated in merge-review discussions.

* **What didn't go well:**
    * Frontend integration was considerably more difficult than expected because the analysis dashboard had to be integrated after major workflow redesigns that occurred in parallel.
    * Implementing PDF export required multiple iterations to correctly capture charts, tables, and dynamically rendered dashboard sections while maintaining acceptable formatting.
    * I initially developed the frontend across Pull Requests **#549** and **#558**, but both had to be closed due to branch dependency and integration issues.
    * Pull Request **#558** had been created from **#549**, and repeated rebases continually reintroduced merge conflicts even after they had been resolved locally. To avoid losing completed work, I migrated the implementation into a new branch which became Pull Request **#562**.
    * Additional review feedback after implementation required several frontend refinements to improve behaviour, edge-case handling, and integration with the latest application changes.

* **Process Retrospective:**
    * Developing the backend analytics before implementing the frontend dashboard made frontend integration much easier because the API contract had already stabilized.
    * Large frontend redesigns occurring in parallel increased the likelihood of merge conflicts. Creating a clean integration branch ultimately proved more reliable than repeatedly attempting to rebase dependent branches.
    * Implementing and testing complex UI features such as PDF export should be done incrementally, as browser rendering behaviour can differ significantly between components.
    * Continuous pull request reviews and regression testing helped identify integration issues early and improved overall stability before merging.

### Next Cycle Goals

* Assist with final regression testing across analysis, results upload, and exam workflows.
* Continue reviewing teammate pull requests and help resolve any remaining integration or merge issues.
* Support final project stabilization, documentation updates, and preparation for project submission.

--- 

# 17th July, 2026 (Friday) - 23rd July, 2026 (Thursday)

## 21st July, 2026 (Tuesday) - 23rd July, 2026 (Thursday)

### Timesheet
[View Clockify Time Report Summary for 17th July - 23rd July, 2026 as PDF](Clockify_Time_Report_Summary_07_17_2026-07_23_2026.pdf)

![alt text](Khushi(21stJuly-23rdJuly).png)

### Current Tasks

* [UBCO-COSC499-S2026/capstone-team-6#513](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/513)
    * Implement backend Analysis and Visualization functionality:
        * Compute overall exam performance metrics:
            * Student count.
            * Mean percentage.
            * Median percentage.
            * Minimum percentage.
            * Maximum percentage.
        * Generate score-distribution data for histogram visualizations.
        * Compute item-level question statistics:
            * Question difficulty.
            * Correct rate.
            * Point-biserial correlation.
            * Discrimination index.
        * Add per-variant performance summaries.
        * Support filtering exam analysis by generated variant.
        * Validate that the selected variant belongs to the requested exam.
        * Expand per-question similarity analysis across generated variants.
        * Compare performance across exams, offerings, sections, terms, and years.
        * Support course-performance filters for:
            * Section.
            * Term.
            * Year.
            * Exam title.
        * Enforce instructor ownership for exam and course analysis.
        * Return stable empty responses when no result data is available.
        * Add unit, route, and real-database integration tests.

* [UBCO-COSC499-S2026/capstone-team-6#488](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/488)
    * Review and close the duplicate Variant Export Controls implementation:
        * Compare the independently developed implementations.
        * Confirm that another team member was completing the same assigned issue.
        * Close the duplicate pull request to avoid conflicting implementations.
        * Preserve relevant implementation findings for integration and review.

* Review teammate pull requests:
    * Review implementation correctness and requirement coverage.
    * Verify automated tests and CI results.
    * Identify blocking issues, missing edge cases, and follow-up work.
    * Participate in review meetings to coordinate approvals and merges.

* Participate in project planning and coordination:
    * Discuss remaining Feature Set 2 requirements.
    * Confirm issue ownership to prevent additional duplicate work.
    * Coordinate final integration and regression-testing activities.
    * Help prepare the project for final testing and submission.

### Progress Update

<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td><a href="https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/513">UBCO-COSC499-S2026/capstone-team-6#513</a></td>
        <td>In Progress</td>
        <td>L</td>
    </tr>
    <tr>
        <td><a href="https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/488">UBCO-COSC499-S2026/capstone-team-6#488</a></td>
        <td>In Progress</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:**
    * I completed the backend Analysis and Visualization functionality, substantially expanding the original similarity-analysis feature into a complete analytics backend.
    * The implementation now provides overall performance metrics, item-level statistics, score distributions, per-variant summaries, variant filtering, and cross-exam performance comparisons.
    * The analytics calculations were separated into reusable service helpers, making the statistical logic easier to test, maintain, and reuse.
    * The course-performance comparison endpoint supports filtering by section, term, year, and exam title, enabling comparisons across different offerings of the same course.
    * Comprehensive route, unit, and real-database integration tests were added to verify both statistical correctness and complete workflow integration.
    * Empty analysis workflows now return stable successful responses rather than failing when an exam or course has no uploaded results.
    * I continued reviewing teammate pull requests and participating in review meetings, helping verify requirement coverage and maintain stability as the team completed Feature Set 2.

* **What was done:**
    * Completed Pull Request #515 for Issue #513.
    * Expanded the exam-summary analysis endpoint with:
        * Student count.
        * Mean percentage.
        * Median percentage.
        * Minimum percentage.
        * Maximum percentage.
    * Added score-distribution buckets that can be used by the frontend to render exam-score histograms.
    * Added item-level statistics for every analyzed question:
        * Difficulty.
        * Correct rate.
        * Point-biserial correlation.
        * Discrimination index.
    * Added per-variant performance summaries and optional filtering by `variant_id`.
    * Added validation to reject a selected variant when it does not belong to the requested exam.
    * Expanded per-question similarity analysis across generated exam variants.
    * Updated similarity calculations to use original exam-question identifiers so shuffled question positions and answer labels do not affect comparisons.
    * Added overall similarity scoring across analyzed questions.
    * Added a course-level performance comparison endpoint for comparing exams across offerings, terms, sections, and years.
    * Added course-performance filtering by section, term, year, and exam title.
    * Added instructor ownership validation for both exam-level and course-level analysis endpoints.
    * Added stable zero-value and empty-collection responses for exams and courses without uploaded result data.
    * Expanded the analysis response schemas to provide strongly typed responses for summaries, distributions, item statistics, variant statistics, similarity results, and course comparisons.
    * Added reusable analytics helpers for:
        * Percentage normalization.
        * Mean and median calculations.
        * Minimum and maximum calculations.
        * Score-distribution generation.
        * Question difficulty.
        * Point-biserial correlation.
        * Discrimination index.
        * Rounding and insufficient-data handling.
    * Added and expanded backend tests in:
        * `backend/tests/test_analysis.py`.
        * `backend/tests/test_exam_analytics.py`.
        * `backend/tests/integration/test_backend_requirements_workflow.py`.
        * `backend/tests/integration/test_empty_workflow_states.py`.
    * Verified analysis using results persisted through the complete workflow connecting courses, offerings, exams, variants, result uploads, student results, and question responses.
    * Reviewed teammate pull requests, checked CI results, discussed blocking concerns, and participated in review meetings throughout the cycle.
    * Haulted working on Variant Export Controls pull request which addresses Issue #488 in order to shift focus to completing Feature Set 2 issues before the second peer testing event.


* **What didn't go well:**
    * Since last week, there were duplicate implementations which was reported in the first half of this week's cycle which was due to lack of clear communication between members.
    * The original Issue #513 included both backend statistics and frontend visualizations, but Pull Request #515 focused on the backend calculations, filtering, response data, and integration coverage. The frontend dashboard still depends on consuming the newly added analytics responses.
    * Some statistical calculations required careful handling for small datasets, zero variance, missing responses, and empty workflows to avoid misleading values or runtime errors.
    * Cross-exam comparison required queries across courses, offerings, exams, variants, and uploaded results, which increased the complexity of both implementation and integration testing.
    * A significant amount of time was also required for pull request reviews and coordination meetings during the final implementation period. This is because after peer testing event 1, we had to completely redesign the frontend for exam generation worflow which resulted in huge PRs with numerous changes requested.

* **Process Retrospective:**
    * Issue ownership should be explicitly confirmed before implementation begins, particularly when several team members are selecting work from the same backlog.
    * Separating statistical calculations into a dedicated analytics service made the implementation easier to reason about and allowed the calculations to be tested independently from route and database behavior.
    * Combining route tests, service unit tests, and real-database integration tests provided stronger confidence than relying on only one testing approach.
    * Testing analysis through the full persisted-results workflow helped confirm that the feature is connected to actual application data rather than only mocked calculations.
    * Regular pull request review meetings helped identify integration risks, but clearer issue assignment would reduce duplicated effort and improve development efficiency.

### Next Cycle Goals (Personal plan for next week)

* Complete frontend integration of the new analysis endpoints and visualization-ready datasets.
* Address changes requested for Pull Request #515 until it is merged into dev.
* Perform final regression testing of exam analysis, filtering, similarity, results upload, and cross-exam comparison workflows.
* Continue reviewing teammate pull requests and help resolve any blocking integration or CI issues.
* Support members and finalize the application to work well for Peer Testing event 2 on tuesday.

---

## 17th July, 2026 (Friday) - 20th July, 2026 (Monday)

### Timesheet
[View Clockify Time Report Summary for 17th July - 23rd July, 2026](Clockify_Time_Report_Summary_07_17_2026-07_23_2026.pdf)
![alt text](Khushi(17thJuly-20thJuly).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#488](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/488)
    * Implement the complete variant export workflow:
        * Add export actions for individual generated variants.
        * Add a **Download All Variants** action for generated variant sets.
        * Clearly identify the currently selected variant generation.
        * Support exporting:
            * Questions only.
            * Questions with answer key.
            * Answer key only.
        * Separate export actions from variant generation actions in the UI.
        * Add loading indicators during export operations.
        * Display clear and actionable error messages when exports fail.
        * Display explanations for unavailable export states.
        * Generate meaningful filenames for downloaded files.
        * Preserve compatibility with existing export endpoints.
        * Add frontend tests covering individual, bulk, and answer-key export workflows.

* Review teammate pull requests:
    * Verify implementation correctness and requirement coverage.
    * Check automated test results and CI status.
    * Provide review feedback and approve completed work.

* Participate in project planning and coordination meetings:
    * Prioritize remaining Feature Set 2 work.
    * Divide the remaining usability and workflow issues across the team.
    * Coordinate implementation plans to reduce overlap and merge conflicts.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td><a href="https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/488">UBCO-COSC499-S2026/capstone-team-6#488</a></td>
        <td>In Progress</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:**
    * I made good progress on the Variant Export Controls feature by planning and implementing the export workflow around generated exam variants rather than treating exporting as a separate page. This helped keep the workflow consistent with how instructors generate and manage variants.
    * I continued reviewing teammate pull requests throughout the cycle, helping verify implementation quality and supporting integration as Feature Set 2 work began.
    * The team used this cycle to reorganize the remaining work after peer testing by discussing priorities, assigning ownership, and planning implementation for the remaining usability improvements.

* **What was done:**
    * Began implementing Issue 488 by integrating export functionality directly into the generated variants interface.
    * Added support for exporting individual variants as well as providing a workflow for downloading an entire generated variant set.
    * Worked on exposing multiple export formats, including questions only, questions with answer keys, and answer-key-only exports.
    * Continued refining the export workflow to clearly distinguish export actions from variant generation actions and improve the overall user experience.
    * Worked on handling loading states, unavailable export states, descriptive filenames, and error handling so export behaviour is clearer for instructors.
    * Reviewed teammate pull requests, verified CI status, and participated in code review discussions to help maintain code quality while multiple usability fixes were being merged.
    * Participated in team meetings to plan the remaining Feature Set 2 implementation work and divide ownership of the remaining backlog created after peer testing.

* **What didn't go well:**
    * A communication issue resulted in another team member and me unknowingly implementing the same GitHub issue in parallel. Although both implementations progressed independently, only one could be merged, so I had to close my pull request after discovering the duplicate work.
    * Because much of the team's effort after peer testing was focused on high-priority usability fixes, progress on several planned Feature Set 2 items started later than originally expected.
    * The duplicate implementation highlighted the importance of confirming issue ownership before beginning development, particularly as the number of parallel bug-fix tasks increased.

* **Process Retrospective:**
    * This cycle reinforced the importance of regularly communicating issue ownership and implementation status before starting new work. A quick team check-in would have prevented duplicate development effort and reduced wasted implementation time.
    * The planning meetings held after peer testing were valuable because they helped reorganize the remaining backlog into clearly assigned tasks, allowing the team to transition back toward Feature Set 2 development while continuing to address critical usability improvements.
    * Continuing to review pull requests alongside implementation work helped keep the development branch stable and reduced integration problems as multiple features were merged simultaneously.

### Next Cycle Goals (Personal plan for next week)
* Complete and merge the Variant Export Controls feature with frontend tests and final review feedback addressed.
* Continue implementing remaining Feature Set 2 usability improvements assigned during the planning meetings.
* Continue reviewing teammate pull requests and assist with final integration, regression testing, and project stabilization before the final submission.

---

# 10th July, 2026 (Friday) - 16th July, 2026 (Thursday)

## 14th July, 2026 (Tuesday) - 16th July, 2026 (Thursday)

### Timesheet
![alt text](Khushi(14thJuly-16thJuly).png)


### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#442](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/442)
    * Add workflow breadcrumbs across instructor pages:
        * Display Course > Offering > Feature navigation.
        * Dynamically resolve course, offering, question bank, and exam names.
        * Move breadcrumbs into the page header.
        * Keep the current page as a non-clickable breadcrumb.
        * Add automated tests for breadcrumb generation.

* [UBCO-COSC499-S2026/capstone-team-6#453](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/453)
    * Improve the exam auto-generation workflow:
        * Replace technical backend errors with actionable guidance.
        * Detect missing exam construction configuration.
        * Prevent preview and auto-generation until configuration exists.
        * Add a direct action to open Exam Parameters.
        * Update backend and frontend tests.

* Participate in peer usability testing:
    * Observe participants using the application.
    * Collect survey responses and observer feedback.
    * Consolidate usability findings into actionable issues.
    * Help create and prioritize follow-up bug-fix issues.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#442](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/442)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#453](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/453)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:**
    * The peer usability testing session provided valuable feedback from real users, helping the team identify navigation and workflow issues that were not obvious during development.
    * Workflow breadcrumbs significantly improved navigation by giving instructors better context about where they were within the application.
    * The exam auto-generation workflow became much more user-friendly by replacing confusing backend errors with clear guidance on configuring exam parameters.
    * Automated frontend tests and production builds continued to pass after both usability improvements.

* **What was done:**
    * Implemented dynamic workflow breadcrumbs across instructor pages, resolving course, offering, question bank, and exam names automatically.
    * Moved breadcrumb navigation from the sidebar into the page header and updated the layout styling.
    * Added comprehensive unit tests covering breadcrumb generation for multiple workflow routes.
    * Improved the exam auto-generation workflow by detecting missing construction configuration before generation begins.
    * Added a dedicated configuration notice with a direct action to open the Exam Parameters panel.
    * Updated backend messaging to replace technical exceptions with user-friendly guidance.
    * Participated in the peer testing event, reviewed participant feedback, and helped summarize findings.
    * Worked with the team to convert usability observations into a prioritized list of 51 independent bug-fix issues that can be completed in parallel.

* **What didn't go well:**
    * Several usability issues discovered during peer testing required changes across multiple parts of the application rather than isolated fixes.
    * Some workflow improvements depended on existing frontend architecture, requiring updates to shared layout components and tests.
    * The team needed additional time after the testing event to consolidate duplicate feedback and organize the resulting issues into a manageable backlog.

* **Process Retrospective:**
    * Watching users interact with the application revealed usability problems that were not apparent during development and internal testing.
    * Converting peer testing feedback into small, independent GitHub issues should allow multiple team members to work simultaneously with fewer merge conflicts.
    * Maintaining automated test coverage while making usability improvements helped ensure existing functionality remained stable.

### Next Cycle Goals (Personal plan for next week)
* Continue working through the prioritized usability bug-fix backlog.
* Pick up additional unassigned issues as they become available using the team's rolling assignment process.
* Review teammate pull requests and assist with integration testing before the final project submission.

---

## 10th July, 2026 (Friday) - 13th July, 2026 (Monday)

### Timesheet
![alt text](Khushi(10thJuly-13thJuly).png)


### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#333](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/333)
    * Strengthen backend validation across the application:
        * Prevent duplicate course codes, course offerings, exam titles, and question bank names.
        * Improve schema validation and input normalization.
        * Improve CSV result upload validation.
        * Prevent partial database imports using transactions.
        * Add backend regression tests.

    * Complete frontend integration for backend validation:
        * Surface exact backend validation messages.
        * Create a shared backend error helper.
        * Update Course Management, Course Offerings, Exams, Question Banks, Results Upload, and Student Roster pages.
        * Add frontend tests verifying validation messages.

* Address review feedback and prepare stacked pull requests for merge.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#333](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/333)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:**
    * I completed the remaining backend validation improvements and finished integrating the frontend so users now receive clear backend validation messages instead of generic errors.
    * Validation is now consistent across multiple workflows including Courses, Course Offerings, Exams, Question Banks, Results Upload, and Student Roster.
    * The work was split into stacked pull requests, making each review smaller and easier to manage.

* **What was done:**
    * Added duplicate validation for course codes, course offerings, exam titles, and question bank names.
    * Improved schema validation through whitespace cleanup, null-field validation, input normalization, and stricter request validation.
    * Improved CSV result upload validation by rejecting invalid UTF-8 files, empty uploads, invalid student data, blank required values, and wrapping imports inside database transactions.
    * Added backend regression tests covering duplicate validation, update validation, schema validation, and CSV upload scenarios.
    * Implemented a shared frontend helper for extracting backend validation messages.
    * Updated Course Management, Course Offerings, Exams, Question Banks, Results Upload, and Student Roster pages to display backend validation messages exactly as returned.
    * Added frontend tests verifying validation messages across all updated workflows.
    * Addressed review feedback and finalized the stacked validation pull requests for merging.

* **What didn't go well:**
    * Since the validation work touched many unrelated features, several frontend tests required updates after backend validation responses changed.
    * Managing dependencies between stacked pull requests required careful merge sequencing to avoid conflicts and ensure frontend changes matched the finalized backend behavior.
    * CSV validation changes required several iterations before all edge cases and regression tests passed.

* **Process Retrospective:**
    * Completing backend validation before frontend integration avoided duplicating validation logic on the client.
    * Splitting the work into multiple dependent pull requests made reviews more manageable while reducing the likelihood of large merge conflicts.
    * Comprehensive automated testing made it easier to confidently strengthen validation without introducing regressions into existing workflows.

### Next Cycle Goals (Personal plan for next week)
* Participate in the scheduled peer usability testing event.
* Help summarize participant feedback and convert findings into actionable GitHub issues.
* Begin implementing high-priority usability improvements identified during testing.

---

# 3rd July, 2026 (Friday) - 9th July, 2026 (Thursday)

## 7th July, 2026 (Tuesday) - 9th July, 2026 (Thursday)

### Timesheet
![alt text](Khushi(7thJuly-9thJuly).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#333](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/333)
    * Strengthen backend validation across the application:
        * Prevent duplicate active course codes for the same instructor.
        * Prevent duplicate course offering details.
        * Prevent duplicate exam titles within the same course offering.
        * Prevent duplicate question bank names within the same course.
        * Add stricter schema validation for courses, exams, question banks, roster input, authentication, and admin management.
        * Improve CSV result upload validation.
        * Wrap result imports in database transactions.
        * Add backend regression tests for all validation scenarios.

    * Implement frontend support for backend validation:
        * Surface exact backend validation messages instead of generic errors.
        * Add shared frontend validation message helper.
        * Update Course Management, Course Offerings, Exams, Question Banks, Results Upload, and Student Roster pages.
        * Add frontend tests verifying backend validation messages are displayed correctly.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#333](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/333)</td>
        <td>In Progress</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:**
    * I successfully completed the backend and frontend validation improvements as a series of stacked pull requests, making the implementation easier to review and merge.
    * Backend validation now consistently prevents duplicate records and invalid input before data reaches the database.
    * The frontend now displays the exact validation messages returned by the backend, giving users clear feedback instead of generic error messages.
    * Comprehensive backend and frontend tests were added to verify validation behavior across multiple features.

* **What was done:**
    * Implemented backend validation improvements across Course Management, Course Offerings, Exam Management, Question Banks, Results Upload, Authentication, Admin Management, and Student Roster functionality.
    * Added duplicate validation for course codes, course offering details, exam titles, and question bank names.
    * Added stricter schema validation, whitespace cleanup, null-field validation, and input normalization across multiple backend schemas.
    * Improved CSV result upload validation by rejecting invalid UTF-8 files, empty uploads, blank required fields, invalid student emails, blank selected answers, and preventing partial imports using database transactions.
    * Added backend regression tests covering duplicate validation, invalid input handling, update validation, and CSV upload validation.
    * Implemented frontend support for backend validation messages by introducing a shared backend error helper.
    * Updated Course Management, Course Offerings, Exams, Question Banks, Results Upload, and Student Roster pages to display backend validation messages exactly as returned.
    * Added frontend component tests verifying backend validation messages across all updated workflows.
    * Completed three pull requests (#334, #351, and #335) delivering the backend validation improvements, additional backend validation fixes, and frontend validation integration.

* **What didn't go well:**
    * Some backend validation tests initially failed because expected error messages no longer matched the updated validation format after improving CSV validation.
    * The result upload validation required several iterations after changing variant labels from alphabetic values to numeric values.
    * Since the work was spread across multiple dependent pull requests, merge order had to be carefully managed to avoid conflicts and ensure frontend changes matched the finalized backend responses.

* **Process Retrospective:**
    * Splitting the work into smaller stacked pull requests made review easier while keeping each change focused on a specific part of the validation improvements.
    * Strengthening backend validation before updating the frontend ensured the frontend could simply display backend messages instead of duplicating validation logic.
    * Adding comprehensive automated tests alongside every validation change made it easier to confidently refactor validation behavior without introducing regressions.

### Next Cycle Goals (Personal plan for next week)
* Continue reviewing teammate pull requests and help resolve integration issues after validation changes are merged.
* Verify that backend validation behavior remains consistent after all Feature Set 1 work is integrated into the development branch.
* Assist with final bug fixes, documentation updates, and milestone cleanup before project delivery.

---

## 3rd July, 2026 (Friday) - 6th July, 2026 (Monday)

### Timesheet
![alt text](Khushi(3rdJuly-6thJuly).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#147](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/147)
    * Implement frontend Course Management:
        * Create course listing page.
        * Add create, edit, archive, and unarchive course actions.
        * Display active and archived courses separately.
        * Add course detail page navigation.
        * Connect frontend to backend course endpoints.

* [UBCO-COSC499-S2026/capstone-team-6#148](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/148)
    * Implement frontend Course Offering Management:
        * Create course offering list.
        * Add create, edit, archive, and unarchive offering actions.
        * Add reusable course offering components.
        * Support multi-term selection.
        * Connect course offerings to the course detail workspace.

* [UBCO-COSC499-S2026/capstone-team-6#149](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/149)
    * Add course offering workspace navigation:
        * Create individual course offering detail page.
        * Add navigation cards for Student Roster, Question Banks, Exams, Analytics, and Results.
        * Add back-navigation to parent course and course offering workspace.
        * Make course offering cards clickable while preserving edit/archive buttons.

* [UBCO-COSC499-S2026/capstone-team-6#150](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/150)
    * Add course archive cascade behavior:
        * Ensure archiving a course also archives all associated course offerings.
        * Add backend regression test for cascading archive behavior.

* [UBCO-COSC499-S2026/capstone-team-6#206](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/206)
    * Implement frontend Analysis base page:
        * Add frontend API helper for exam similarity.
        * Add exam analysis route.
        * Add loading, error, empty, and success states.
    * Implement CSV result upload:
        * Add backend result upload endpoint.
        * Validate CSV files and required columns.
        * Store student records, exam results, and question responses.
        * Return analysis URL after successful upload.
    * Implement Results Upload and Analysis frontend:
        * Add CSV upload page.
        * Add upload success summary.
        * Add Analyze Results action.
        * Improve exam similarity analysis UI with summary cards and question-level table.

* [UBCO-COSC499-S2026/capstone-team-6#285](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/285)
    * Implement AIKEN question import support:
        * Add AIKEN parser.
        * Support `.txt` and `.aiken` imports.
        * Preserve correct answer mappings.
        * Update frontend import UI to support CSV and AIKEN.
        * Add backend and frontend tests.

* [UBCO-COSC499-S2026/capstone-team-6#290](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/290)
    * Implement exam construction configuration frontend:
        * Add configuration panel in Exam Builder.
        * Support number of versions, questions per exam, shuffling, and difficulty distribution.
        * Load and save construction configuration.
        * Use saved configuration defaults in variant generation.
        * Add validation and frontend tests.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#147](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/147)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#148](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/148)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#149](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/149)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#150](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/150)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#206](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/206)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#285](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/285)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#290](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/290)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:** 
    * I was able to complete a large amount of frontend integration work for Course Management and Course Offering Management.
    * The Course Offering workspace was successfully added, which gives future features a clear navigation structure.
    * The results upload and analysis flow was connected from backend to frontend, allowing instructors to upload CSV results and navigate to similarity analysis.
    * Backend and frontend testing helped catch issues early, especially around navigation, CSV validation, numeric variant labels, and route behavior.
    * AIKEN import and exam construction configuration support were added successfully with full test coverage.

* **What was done:** 
    * Implemented the Course Management frontend, including course listing, creation, editing, archiving, unarchiving, and navigation to course details.
    * Implemented the Course Offering Management frontend with reusable offering card, list, and modal components.
    * Added the Course Offering Detail workspace with navigation to Student Roster, Question Banks, Exams, Analytics, and Results.
    * Updated related pages so users can navigate back to the correct course offering workspace.
    * Added backend cascade behavior so archiving a course also archives its associated offerings.
    * Added the base frontend analysis page and API helper for exam similarity.
    * Implemented CSV result upload backend support with validation, score calculation, student/result storage, and analysis URL response.
    * Added the Results Upload frontend page and improved the Exam Analysis page with summary cards and question-level similarity tables.
    * Added AIKEN import support for question banks, including backend parser support and frontend import UI updates.
    * Added exam construction configuration support in the Exam Builder and connected saved configuration to variant generation defaults.
    * Added and updated backend and frontend tests across course management, offerings, analysis, results upload, question import, and exam configuration.

* **What didn't go well:** 
    * Some work had to be split into stacked PRs because Feature 14 had multiple dependent parts, including backend analysis, results upload, frontend upload, and frontend analysis display.
    * There were routing and navigation issues while making course offering cards clickable, especially ensuring edit/archive buttons did not trigger navigation.
    * The result upload flow needed adjustments after deciding that uploaded CSV variant labels should be numeric instead of alphabetic.
    * Some frontend tests needed repeated updates because existing components changed as the workspace navigation became more complete.

* **Process Retrospective:** 
    * Breaking larger features into smaller PRs made the work easier to review and reduced the risk of mixing unrelated changes.
    * Writing tests alongside each feature helped verify that previous course and offering workflows were not broken by the new navigation structure.
    * Keeping PR descriptions detailed made it easier to track which files changed, what each PR implemented, and which issues were closed.
    * The Course Offering workspace should make future feature integration easier because Student Roster, Question Banks, Exams, Results, and Analytics now have a shared navigation entry point.

### Next Cycle Goals (Personal plan for next week)
* Continue reviewing team PRs and help resolve merge conflicts or integration issues.
* Verify that the completed Course Management, Course Offering, Results Upload, Analysis, AIKEN Import, and Exam Configuration workflows work correctly after merging into dev.
* Support any final Feature Set 1 cleanup, bug fixes, and documentation updates before the milestone deadline.

---

# 26th June, 2026 (Friday) - 2nd July, 2026 (Thursday)

## 26th June, 2026 (Friday) - 29th June, 2026 (Monday)

### Timesheet
![alt text](Khushi(26thJune-29thJune).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#206](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/206)
    * Implement Exam Variant Similarity Analysis:
        * Create backend analysis schemas.
        * Create analysis router.
        * Add exam similarity endpoint.
        * Add instructor-only route protection.
        * Validate exam ownership before returning analysis.
        * Calculate question-level correctness rates by variant.
        * Calculate similarity scores across variants.
        * Return overall exam similarity.
        * Handle edge cases such as no variant data, zero responses, and single-variant exams.

    * Add backend tests:
        * Empty result when exam has no variant data.
        * 404 when exam is not owned by instructor.
        * Admin user rejection.
        * Identical variant correctness rates return full similarity.
        * Different variant correctness rates return lower similarity.
        * Multiple question analysis.
        * Zero-response handling.
        * Single-variant similarity behavior.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#206](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/206)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:** 
    * I successfully implemented the first backend Analysis Tools feature for exam variant similarity.
    * The endpoint calculates similarity dynamically from stored variant and student response data.
    * The implementation uses correctness rates instead of answer labels, which makes the calculation compatible with shuffled answer options.
    * Tests covered normal cases and important edge cases, including zero responses and single-variant exams.

* **What was done:** 
    * Created `VariantQuestionStat`, `QuestionSimilarityStat`, and `ExamSimilarityResponse` schemas.
    * Added the `/analysis/exams/{exam_id}/similarity` endpoint.
    * Added instructor-only authorization and exam ownership validation.
    * Added helper logic to calculate similarity scores between variant correctness rates.
    * Aggregated question-level statistics across generated variants.
    * Added overall exam similarity calculation.
    * Registered the Analysis router in the backend application.
    * Added backend tests for access control, ownership checks, similarity calculations, multi-question analysis, and edge cases.
    * Verified the tests using Docker with `docker compose exec backend pytest tests/test_analysis.py -v`.

* **What didn't go well:** 
    * This feature depended on exam variant and student response data being available, so the implementation had to use mocked/stubbed database behavior in tests.
    * Some edge cases required careful handling to avoid misleading similarity results or divide-by-zero errors.
    * Since this PR focused only on UR2.12, it did not include frontend visualizations or result upload functionality yet.

* **Process Retrospective:** 
    * Keeping the first Analysis Tools PR focused on similarity calculations made the feature easier to test and review.
    * Using correctness rates instead of answer labels was a useful design decision because it supports shuffled answer options.
    * Writing edge-case tests helped clarify expected behavior for incomplete or limited result data.

### Next Cycle Goals (Personal plan for next week)
* Implement the frontend integration for Course Management and Course Offering Management.
* Begin connecting results upload and analysis workflows to support the full Feature 14 user flow.
* Continue adding tests for all new frontend and backend functionality.

---

# 19th June, 2026 (Friday) - 25th June, 2026 (Thursday)

## 23rd June, 2026 (Tuesday) - 25th June, 2026 (Thursday)

### Timesheet
![alt text](Khushi(23rdJune-25thJune).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#148](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/148)
    * Implement Course Offering Management backend:
        * Create course offering creation endpoint.
        * Create course offering listing endpoint.
        * Create single course offering retrieval endpoint.
        * Create course offering update endpoint.
        * Associate offerings with parent courses.
        * Add validation for section, term, year, and date ranges.
        * Support partial updates for course offerings.

* [UBCO-COSC499-S2026/capstone-team-6#149](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/149)
    * Add offering ownership and parent-course validation:
        * Ensure instructors can only access offerings under their own courses.
        * Reject wrong parent course IDs.
        * Validate path and body course ID consistency.

* [UBCO-COSC499-S2026/capstone-team-6#150](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/150)
    * Add course offering status support:
        * Add active and archived status values.
        * Prevent updates to archived offerings.
        * Preserve historical course offering records.

* [UBCO-COSC499-S2026/capstone-team-6#151](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/151)
    * Continue enforcing course ownership checks for offering operations.

* [UBCO-COSC499-S2026/capstone-team-6#153](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/153)
    * Preserve course offering history for future analytics and reporting.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#148](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/148)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#149](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/149)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#150](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/150)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#151](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/151)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#153](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/153)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:** 
    * Course Offering Management was successfully added on top of the completed Course Management backend.
    * Ownership checks were reused and extended so instructors can only manage offerings belonging to their own courses.
    * Validation for course offering dates, year values, course ID mismatches, and empty updates was added successfully.
    * Tests confirmed offering creation, listing, viewing, updating, ownership restrictions, and validation behavior.

* **What was done:** 
    * Added `CourseOfferingCreate`, `CourseOfferingUpdate`, and `CourseOfferingResponse` schemas.
    * Added validation for section, term, year, and start/end date ordering.
    * Added create, list, view, and update endpoints for course offerings.
    * Added helper function for offering ownership validation.
    * Added helper function to block updates to archived offerings.
    * Added validation to ensure path course IDs and body course IDs match.
    * Added validation for date updates when only one date field is supplied.
    * Updated the database schema to include a status field for `course_offering`.
    * Added constraints for active and archived course offering statuses.
    * Added route-level backend tests using a stubbed database dependency.
    * Verified all course tests with `docker compose exec backend pytest tests/test_courses.py -v`.

* **What didn't go well:** 
    * Date validation was more complex than expected because updates can include only one of the start or end date fields.
    * The route had to carefully validate both the parent course and the offering itself to avoid mismatched course/offering access.
    * Some fake database behavior in tests needed updates to match the new course offering endpoints.

* **Process Retrospective:** 
    * Building Course Offering Management immediately after Course Management helped because the ownership and route patterns were already established.
    * Adding focused tests for mismatched IDs and invalid dates helped prevent subtle authorization and validation issues.
    * This work made the backend ready for future frontend course offering workflows and future features such as rosters, question banks, exams, and results.

### Next Cycle Goals (Personal plan for next week)
* Begin implementing Analysis Tools backend work for exam variant similarity.
* Add tests for similarity calculations and authorization behavior.
* Continue reviewing related PRs and coordinating with teammates on Feature Set 1 dependencies.

---

## 19th June, 2026 (Friday) - 22nd June, 2026 (Monday)

### Timesheet
![alt text](Khushi(19thJune-22ndJune).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#147](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/147)
    * Implement Course Management backend:
        * Create course creation endpoint.
        * Create course listing endpoint.
        * Create single course retrieval endpoint.
        * Create course update endpoint.
        * Create course archive endpoint.
        * Preserve historical records through archival instead of deletion.

* [UBCO-COSC499-S2026/capstone-team-6#151](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/151)
    * Implement course authorization:
        * Ensure instructors can only access their own courses.
        * Add course-scoped ownership checks.
        * Add tests for unauthorized access.

* [UBCO-COSC499-S2026/capstone-team-6#152](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/152)
    * Implement historical course data protections:
        * Keep archived courses retrievable.
        * Keep archived courses visible in course listings.
        * Prevent archived courses from being updated.
        * Prevent already archived courses from being archived again.

* [UBCO-COSC499-S2026/capstone-team-6#153](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/153)
    * Support future historical course analytics and reporting by preserving archived records.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#147](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/147)</td>
        <td>Completed</td>
        <td>L</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#151](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/151)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#152](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/152)</td>
        <td>Completed</td>
        <td>M</td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#153](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/153)</td>
        <td>In Progress</td>
        <td>M</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:** 
    * I successfully implemented the backend foundation for Course Management.
    * Course creation, retrieval, updating, listing, and archival behavior were added and tested.
    * Instructor ownership checks were added so users can only access their own courses.
    * Archived courses remain accessible for historical records, analytics, and future reporting.
    * Backend route tests passed using a stubbed database dependency.

* **What was done:** 
    * Added course request and response schemas in `backend/app/schemas/courses.py`.
    * Added validation to reject blank course names and course codes.
    * Added whitespace normalization for course fields.
    * Added course status support for active and archived courses.
    * Added Course Management endpoints in `backend/app/routers/courses.py`.
    * Registered the Course Management router in `backend/app/main.py`.
    * Updated the database schema to include course status constraints.
    * Added instructor ownership helper functions.
    * Added archive behavior instead of hard deletion.
    * Added `ensure_course_is_active()` to prevent modifying archived courses.
    * Added tests for course creation, listing, retrieval, updating, archiving, invalid data, admin restrictions, ownership restrictions, null update values, and archived course behavior.
    * Verified the backend tests with `docker compose exec backend pytest tests/test_courses.py -v`.

* **What didn't go well:** 
    * Some authorization and validation cases required follow-up improvements after review.
    * Archived course behavior needed additional tests to confirm archived courses remain retrievable but cannot be modified.
    * Null field handling and role restrictions required extra regression tests.

* **Process Retrospective:** 
    * Splitting Course Management into a foundation PR and then an authorization/historical data PR made the work easier to review.
    * Route-level tests using a fake database helped validate API behavior without needing a live PostgreSQL instance for every case.
    * Review feedback improved the implementation by strengthening instructor-only access, ownership checks, null validation, and archived course protections.

### Next Cycle Goals (Personal plan for next week)
* Implement Course Offering Management backend.
* Add course offering schemas, routes, validation, ownership checks, and tests.
* Continue preserving historical course and offering records for future analytics and reporting.

---

# 12th June, 2026 (Friday) - 18th June, 2026 (Thursday)

## 16th June, 2026 (Tuesday) - 18th June, 2026 (Thursday)

### Timesheet
![alt text](Khushi(16thJune-18thJune).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#100](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/100)
    * Plan Feature Set 1 work:
        * Divide features across two milestones.
        * Clarify personal ownership for Course Management and Analysis Tools.
        * Discuss dependencies between course, exam, results, and analysis features.
        * Create and organize sub-issues for upcoming implementation.

    * Review teammate pull requests:
        * Review implementation details.
        * Check testing coverage.
        * Check requirement alignment.
        * Provide feedback on code quality and missing cases.

    * Prepare for upcoming Course Management implementation:
        * Review backend structure.
        * Review schema expectations.
        * Review route patterns and authorization requirements.
        * Plan course ownership and archive behavior.

### Progress Update
<table>
    <tr>
        <td><strong>TASK/ISSUE #</strong></td>
        <td><strong>STATUS</strong></td>
        <td><strong>SIZE</strong></td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#100](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/100)</td>
        <td>In Progress</td>
        <td>L</td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:** 
    * The team was able to divide work across milestones and clarify ownership for Feature Set 1.
    * I was able to participate in planning discussions and understand the dependencies between course management, offerings, results, and analysis.
    * Reviewing PRs helped me stay familiar with the overall codebase before beginning my own implementation work.

* **What was done:** 
    * Attended team meetings where Feature Set 1 work was divided among team members.
    * Discussed conflicts and adjusted responsibilities so that each team member had at least one milestone 1 task and one milestone 2 task.
    * Took responsibility for Course Management and Analysis Tools work.
    * Reviewed teammates’ PRs and checked for requirement coverage, testing, implementation quality, and possible missing edge cases.
    * Planned the Course Management backend implementation, including course CRUD, ownership checks, archival behavior, and historical data preservation.

* **What didn't go well:** 
    * Most of this cycle was focused on planning and reviews rather than implementation.
    * Some dependencies between features were still being clarified, especially how Course Management would connect to course offerings, exams, results, and analytics.
    * I had to balance PR review work with preparing to start my own feature implementation.

* **Process Retrospective:** 
    * The planning meeting was useful because it helped distribute work more fairly across the team.
    * Reviewing PRs before implementation helped me understand shared patterns in the backend and testing setup.
    * Clarifying issue ownership early should make it easier to complete Course Management and Analysis Tools in the next cycles.

### Next Cycle Goals (Personal plan for next week)
* Start implementing Course Management backend.
* Add course schemas, routes, database status support, ownership checks, and backend tests.
* Continue reviewing teammate PRs as needed.

## 12th June, 2026 (Friday) - 15th June, 2026 (Monday)

### Timesheet
![alt text](Khushi(12thJune-15thJune).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#100](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/100)
    * Implement course management backend:
        * Create course creation endpoint
        * Create course listing endpoint
        * Create course update endpoint
        * Create course archive/removal endpoint
        * Restrict course access to authorized instructors

    * Implement course offering management:
        * Create course offering creation endpoint
        * Create course offering listing endpoint
        * Create course offering update endpoint
        * Associate offerings with courses, terms, and sections

    * Implement course authorization checks:
        * Ensure instructors only access their own courses
        * Validate ownership before update or archive operations
        * Protect course routes using authentication utilities

    * Implement course and offering data relationships:
        * Link course offerings to parent courses
        * Support future linking of exams, question banks, rosters, and results
        * Store historical course offering information for future comparisons

    * Create request and response schemas:
        * CourseCreate
        * CourseUpdate
        * CourseResponse
        * CourseOfferingCreate
        * CourseOfferingUpdate
        * CourseOfferingResponse

    * Add integration tests:
        * Create course
        * View courses
        * Update course
        * Archive course
        * Create course offering
        * View course offerings
        * Unauthorized access rejection
        * Ownership validation

    * Validate complete course management workflow:
        * Instructor authentication
        * Course ownership checks
        * Course CRUD operations
        * Course offering management
        * Historical course offering retrieval
        * Database relationship validation


### Progress Update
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
        <td>[UBCO-COSC499-S2026/capstone-team-6#100](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/100)
        </td>
        <td>To Do
        </td>
        <td>L
        </td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:** 
    * The team was able to successfully divide Feature Set 1 into two milestones, ensuring that every team member is responsible for at least one feature in each milestone. This resulted in a balanced workload and ensured that everyone contributes to at least two features overall.
    * The feature planning discussions helped clarify ownership, dependencies, and expected deliverables for each team member, making it easier for everyone to understand their responsibilities and upcoming work.

* **What was done:** 
    * Participated in team planning meetings to divide Feature Set 1 into milestones, features, and individual assignments.
    * Helped review and discuss feature requirements, implementation plans, and dependencies between team members.
    * Reviewed pull requests submitted by other team members and provided feedback on implementation details, testing, code quality, and requirement coverage.
    * Verified that completed work aligned with the project architecture, design documents, and agreed feature requirements.

* **What didn't go well:** 
    * I was unable to begin implementation of my assigned feature during this cycle because I was preparing for the COSC 499 Knowledge Assessment scheduled for June 16.
    * As a result, most of my contribution during this cycle was focused on planning, coordination, and code review activities rather than development work.

* **Process Retrospective:** 
    * The feature planning session was helpful because it allowed the team to identify dependencies early and distribute work fairly among all members.
    * Reviewing teammates' pull requests helped me stay familiar with the overall project progress and implementation decisions while preparing for my upcoming development tasks.
    * Having clear milestones, feature ownership, and deadlines should help improve coordination and reduce confusion during the implementation phase.

### Next Cycle Goals (Personal plan for next week)
* Start implementing the feature as planned. 
* Complete adding sub-issues in Kanban board, and work on each sub-issue at a time and deliver the feature by 19th - 21st June.

---


# 5th June, 2026 (Friday) - 11th June, 2026 (Thursday)

## 9th June, 2026 (Tuesday) - 11th June, 2026 (Thursday)

### Timesheet
![alt text](Khushi(9thJune-11thJune).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#90](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/90)
    * Implement backend JWT authentication:
        * Create POST /auth/login endpoint
        * Authenticate users against the shared user table
        * Validate account status and password credentials
        * Generate JWT access tokens using shared authentication utilities
        * Return authenticated user information and role details

    * Create authentication schemas:
        * LoginRequest
        * LoginUserResponse
        * LoginResponse

    * Implement password security helpers:
        * Password hash verification using bcrypt
        * Password hashing utility for future account creation

    * Implement database access layer:
        * Add PostgreSQL database connection helper
        * Configure environment-based database connection settings
        * Refactor database access to use asyncpg connection pooling
        * Initialize and close the connection pool during application startup and shutdown

    * Add authentication integration tests:
        * Successful admin login
        * Successful instructor login
        * Unknown email rejection
        * Incorrect password rejection
        * Inactive account rejection
        * Invalid email validation
        * Missing required field validation

    * Validate complete authentication workflow:
        * Database connectivity
        * Seeded user authentication
        * Password verification
        * JWT generation and decoding
        * Request validation and error handling

### Progress Update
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
        <td>[UBCO-COSC499-S2026/capstone-team-6#90](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/90)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)

* **What went well:** 
    * Successfully implemented the complete backend login workflow from database authentication to JWT token generation.
    * Integration tests were added and passed successfully against the Dockerized PostgreSQL environment.
    * Authentication components were integrated with shared team utilities such as JWT helpers and route protection infrastructure.
    * Code review feedback was addressed, including improving database connection management using asyncpg connection pooling.

* **What was done:** 
    * Created the POST /auth/login endpoint.
    * Added authentication request and response schemas.
    * Implemented password hashing and verification helpers using bcrypt.
    * Added PostgreSQL database access helpers and connection pool support.
    * Added integration tests covering successful logins, failed logins, inactive accounts, and request validation.
    * Verified JWT generation, token contents, database connectivity, and seeded user authentication.

* **What didn't go well:** 
    * Initial testing encountered environment configuration issues related to database credentials and Docker setup.
    * Refactoring from individual database connections to a shared connection pool introduced test failures that required additional debugging.
    * Some implementation work depended on coordinating with authentication utilities and seeded database accounts created by other team members.

* **Process Retrospective:** 
    * Frequent testing inside Docker helped identify integration issues early.
    * Addressing pull request review comments improved the overall quality and scalability of the implementation.
    * Working incrementally and validating functionality after each change reduced debugging complexity.
    * Better synchronization of environment configuration across team members would help reduce setup-related issues in future milestones.

### Next Cycle Goals (Personal plan for next week)
* Divide work into 2 features amongst 2 milestones to deliver for Feature Set #1 per member of the team.

---

## 5th June, 2026 (Friday) - 8th June, 2026 (Monday)

### Timesheet
![alt text](Khushi(5thJune-8thJune).png)

### Current Tasks
* [UBCO-COSC499-S2026/capstone-team-6#54](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/54)
    * Create the following tables:
        * Exam
        * ExamQuestion
        * ExamVariant
        * VariantQuestion
        * VariantAnswerOption
        * Student
        * ResultUpload
        * StudentExamResult
        * StudentQuestionResponse

* [UBCO-COSC499-S2026/capstone-team-6#55](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/55)
    * Create the following schemas with validation:
        * ExamCreate
        * ExamResponse

* [UBCO-COSC499-S2026/capstone-team-6#56](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/56)
    * Create basic exam endpoints with tests:
        * GET /exams
        * POST /exams

### Progress Update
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
        <td>[UBCO-COSC499-S2026/capstone-team-6#54](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/54)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#55](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/55)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#56](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/56)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)
* **What went well:** 
    * The group was able to divide tasks almost equally among all members by dividing the next set of works in phases and pairs of members responsible for each major task with subtask divisions. That made it easy and gave everyone a clear idea on how to proceed. 
    * I was able to complete the tasks given to me by the internal deadline set up by the team.
* **What was done:** 
    * Created the Phase 1 backend database schema for the exams and results components based on the approved ER diagram.
    * Implemented the exam, exam_question, exam_variant, variant_question, variant_answer_option, student, result_upload, student_exam_result, and student_question_response tables with the required relationships and constraints.
    * Fixed an ER diagram mismatch by updating the variant_question table so that exam_question_id correctly references the exam_question table instead of the question table.
    * Created ExamCreate and ExamResponse schemas using Pydantic and added validation rules for exam creation requests and responses.
    * Implemented the GET /api/v1/exams endpoint to retrieve exams created by the current user and the POST /api/v1/exams endpoint to create new exams with a default draft status.
    * Added temporary user handling so the endpoints can function until the authentication system developed by Pair 1 is merged.
    * Created and executed automated tests for the exam endpoints using FastAPI's TestClient and a mocked database connection.
    * Successfully ran all exam endpoint tests locally and inside Docker, with all tests passing.
* **What didn't go well:** 
    * Some integration testing could not be completed because the database connection pool and authentication functionality are being developed by other members. As a result, the endpoints could not be tested against the full application stack yet.
    * I spent some additional time debugging environment and Docker issues related to module imports and running tests inside containers.
* **Process Retrospective:** 
    * Overall, the implementation phase went smoothly because the ER diagram, UML diagram, and backend plan had already been finalized during the design phase. This made it easier to work on the code.
    * One of the main issues I faced was working on a part that depends on functionality being implemented by 2 other members. Due to this, I had to use a temporary user handling and mocked database objects so that development and testing could continue independently.

### Next Cycle Goals (Personal plan for next week)
* Review any error with the team and start planning and working on Phase 2 set of tasks planned by the team.

---

# 30th May, 2026 (Satuday) - 4th June, 2026 (Thursday)

## 2nd June, 2026 (Tuesday) - 4th June, 2026 (Thursday)

### Timesheet
![alt text](Khushi(2ndJune-4thJune).png)

### Current Tasks
 * [UBCO-COSC499-S2026/capstone-team-6#46](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/46)
    * Setting up the schemas according to the ER diagram once the Docker PRs have been cleaned up.

### Progress Update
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
        <td>[UBCO-COSC499-S2026/capstone-team-6#46](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/46)
        </td>
        <td>To Do
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)
* **What went well:** 
    * Since the previous update this week, I was supposed to work on the video explaining the system architecture which I completed and it went well. I was able to keep my video concise and easy to understand.
    * I was in charge of the meeting notes and the team log this week which was fine, I got a lot of help from Prashaant for this week's note taking which was nice.
    * The dashboard seemed to be nice and well done as per the TA and we got good feedback regarding what to do next week onwards. 
    * I spent a lot of time finalizing the markdown document for our design submission which was hectic but was overall really thorough and good.
* **What was done:** 
    * The video recording was completed wherein I recorded my video explaining the system architecture and the introduction. 
    * The design document markdown file, and the dashboard for this week's progress for our team's meeting with the TA. 
* **What didn't go well:** 
    * I think the dashboard was a little delayed from my end. Even though, I was able to complete it before the meeting with the TA, I believe my teammates did not get enough time to review it beforehand because of the last minute completion. 
* **Process Retrospective:** 
    * As mentioned earlier, there wasn't much to log during the latter part of the week aside from recording the video explaining our contributions and preparing the dashboard.
    * I believe I should have completed the dashboard on time and will aim to do that for our next meeting with the professor so that my teammates can get some time to review and give me feedback on the dashboard. I also think I wasn't being consistent with taking meeting notes which is why I got Prashaant's help but I will be working on it next week and try to keep myself on track with that as well. But when it comes to everything else, I was able to complete my work on design patterns on time and contribute well during meetings with my team members.

### Next Cycle Goals (Personal plan for next week)
* Finish up the schema set up by 3:30 pm on 7th June, 2026.
* Discuss and divide features to start coding work on for the first phase during the next meeting on the 7th June, 2026.


## 30th May, 2026 (Saturday) - 1st June, 2026 (Monday)

### Timesheet
![alt text](Khushi(30thMay-1stJune).png)

### Current Tasks
  * [UBCO-COSC499-S2026/capstone-team-6#11](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/11)
    * Create ER Diagram for Exam Generation and Analysis System.
  * [UBCO-COSC499-S2026/capstone-team-6#12](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/12)
    * Create UML Diagrams for Exam Generation and Analysis System.
  * [UBCO-COSC499-S2026/capstone-team-6#13](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/13)
    * Plan and create System Architecture for Exam Generation and Analysis System.

### Progress Update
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
        <td>[UBCO-COSC499-S2026/capstone-team-6#11](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/11)
        </td>
        <td>Completed
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#12](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/12)
        </td>
        <td>Completed
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#13](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/13)
        </td>
        <td>Completed
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)
* **What went well:** 
    * The work was divided well among the team and none of the team members seemed to have taken more load than others. It felt like it was fairly distributed.
    * The drafting phase went smoothly as well as the design decision making phase.
    * The feedback phase seemed to have gone well too as there were some good suggestions made by my peers on the things that I worked on.
    * Collaborated with Ishan for ER and UML planning phase, participated in design discussions during the meeting to contribute to the final design decisions.
    * Although the Clockify setup presented challenges last week, the team adapted quickly and is now comfortable using it for time tracking.
    * Everyone followed the internal deadlines that we had agreed on for the first draft and there was very specific communication from team members if they needed any more time to complete their work or feedback.
* **What was done:** 
    * The ER diagram planning, UML diagram planning, System Architecture planning along with the ER diagram, UML diagram and the System Architecture diagram was completed which closes issues #11, #12 and #13.
    * Feedback was given after reviewing others' first drafts. Furthermore, changes were made by the respective members based on the feedback given by their peers and therefore final drafts were mostly ready for review by professor during the Tuesday's meeting.
* **What didn't go well:** 
    * I don't think there was anything in particular since last week that didn't go well, but I believe there wasn't much feedback from my end on first drafts of everyone's works except for a few comments here and there. Maybe henceforth, I will try to focus and work on my reviewing and feedback skills.
* **Process Retrospective:** 
    * This week's process mainly revolved around design decision making. Ishan and I collaborated on the work where we debated, questioned and discussed several aspects in detail which gave us a better idea and clarity of our system.
    * After the feedback and respective changes were made, the group met again and everyone presented their work and explained most of their work in depth. It led to some detailed conversations or rather discussions which was very insightful for the other members who didn't work on that particular design pattern. The final draft review meeting helped team members better understand how the various design artifacts connected together, while also providing insight into the rationale behind key design decisions and revisions.


### Next Cycle Goals (Personal plan for next week)
* Finalize the final draft after meeting with the professor and the TA on 2nd June, 2026. 
* Start planning, working and creating the design video that is due on 5th June, 2026.

---

## 24th May, 2026 (Sunday) - 29th May, 2026 (Friday)

### Timesheet
![alt text](Khushi(24thMay-29thMay).png)

### Current Tasks
  * [UBCO-COSC499-S2026/capstone-team-6#11](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/11)
    * Create ER Diagram for Exam Generation and Analysis System.
  * [UBCO-COSC499-S2026/capstone-team-6#12](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/12)
    * Create UML Diagrams for Exam Generation and Analysis System.
  * [UBCO-COSC499-S2026/capstone-team-6#13](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/13)
    * Plan and create System Architecture for Exam Generation and Analysis System.

### Progress Update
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
        <td>[UBCO-COSC499-S2026/capstone-team-6#11](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/11)
        </td>
        <td>In Progress
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#12](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/12)
        </td>
        <td>In Progress
        </td>
        <td>L
        </td>
    </tr>
    <tr>
        <td>[UBCO-COSC499-S2026/capstone-team-6#13](https://github.com/UBCO-COSC499-S2026/capstone-team-6/issues/13)
        </td>
        <td>In Progress
        </td>
        <td>M
        </td>
    </tr>
</table>

### Cycle Goal Review (Retrospective)
* **What went well:** 
    * Team meetings went well where we all established each others' strenghts which allowed us to divide work well.
    * Team meeting for project planning was productive and had everyone's contribution.
    * The team was able to complete the project planning video and submit it successfully.

* **What was done:** 
    * Project Planning document was completed with everyone's contribution which touched on the following aspects of the project:
        * Project purpose and UVP
        * High Level Risks
        * Requirements (technical requirements, user requirements, functional requirements, non-functional requirements)
        * Assumptions and Constraints 
        * Scope
        * User Groups, Proto-Personas and Envisioned Workflow
        * Tech Stack
        * Summary Milestone Schedule
        * Anticipated hurdles, work distribution, team strengths and learning goals
    * I was able to work on the slides for project planning video and record my part of the submission which focused on User Groups and Envisioned workflow for the primary user.
    * Create individual branches.
    * I also took care of documentation and formatting for the Project Planning document along with the markdown file for its submission.

* **What didn't go well:** 
    * Clockify sent me an email saying they deleted my account with no reasoning which led to loss of my logs. This is probably due to clockify's limit of having only 5 people at max in a team for a free account. Hence, we all had to test out multiple other softwares before we decided to use Clockify but track it individually instead of tracking it as a team and grouping up our individual logs later at the end of the week for the team log. 
* **Process Retrospective:** 
    * Regular meetings and detailed logs of those meetings made it easy for everyone to reflect on this week's progress. 
    * Meetings with the professor and the TA helped us clarify a lot of doubts that was setting us back which was helpful.


### Next Cycle Goals (Personal plan for next week)
* Complete the draft and final version of the ER Diagrams with my teammate Ishan. 
* Complete the draft and final version of the UML Diagrams with my teammate Ishan. 
* Complete the draft and final version of the System Architecture with my teammate Ishan. 
* Review my other teammates' draft on their works (DFD L0, DFD L1, Mockup UIs, Use Case Diagrams) and give further feedback for the final version.

# Individual Project Log

# Cycle Date Range: July 17, 2026 - July 23, 2026

![Clockify report](gabriel_clockify_july17_23.png)

* **Total Hours this Cycle:** 34:45:00

## Cycle Summary

This cycle focused on exam-variant workflow improvements, teammate branch reviews, CI stabilization, and preserving edited content when creating draft copies from finalized variants. Work included rebasing branches onto current `dev`, reviewing question-bank import and exam-completion workflows, moving draft-copy actions into both variant views, cloning edited questions and answer options into draft-owned records, and validating backend and frontend behavior.

## Daily Logs

### July 17 — 04:45:00

| Task | Time | Status |
| :--- | :--- | :--- |
| Rebased exam workflow branches and reviewed current `dev` behavior | 02:00:00 | Completed |
| Reviewed variant preview and answer-key editing requirements | 01:30:00 | Completed |
| Planned draft-copy persistence and regression coverage | 01:15:00 | Completed |

### July 18 — 05:30:00

| Task | Time | Status |
| :--- | :--- | :--- |
| Reviewed teammate CSV and variant-label changes | 02:00:00 | Completed |
| Verified import, answer-key, and generated-variant integration points | 02:00:00 | Completed |
| Prepared follow-up implementation notes | 01:30:00 | Completed |

### July 19 — 03:15:00

| Task | Time | Status |
| :--- | :--- | :--- |
| Rebased and revalidated variant-label import work | 01:15:00 | Completed |
| Reviewed teammate branches and release coordination | 01:15:00 | Completed |
| Preserved unfinished local workflow changes | 00:45:00 | Completed |

### July 20 — 02:30:00

| Task | Time | Status |
| :--- | :--- | :--- |
| Improved Generate Variants preview and answer-key editing | 01:15:00 | Completed |
| Added undo and close controls with focused UI checks | 00:45:00 | Completed |
| Prepared local commits and PR documentation | 00:30:00 | Completed |

### July 21 — 05:00:00

| Task | Time | Status |
| :--- | :--- | :--- |
| Fixed excluded-question placement in the exam builder | 02:00:00 | Completed |
| Repaired finalization totals and exclusion filtering | 01:45:00 | Completed |
| Ran regression verification and committed corrections | 01:15:00 | Completed |

### July 22 — 06:15:00

| Task | Time | Status |
| :--- | :--- | :--- |
| Reviewed teammate question-bank import branch | 02:15:00 | Completed |
| Rebased and validated exam workflow branches | 02:00:00 | Completed |
| Tested variant availability, exclusions, and finalization guidance | 02:00:00 | Completed |

### July 23 — 07:30:00

| Task | Time | Status |
| :--- | :--- | :--- |
| Implemented draft-copy content cloning and variant validation | 04:00:00 | Completed |
| Added draft-copy feedback and reset behavior | 01:30:00 | Completed |
| Re-ran CI-focused tests and pushed the branch update | 02:00:00 | Completed |

## Cycle Goal Review

* **What went well:** Finalized exams remain unchanged while edited draft copies receive their own question content.
* **What was completed:** Variant preview editing, Answer Key parity, draft-copy feedback, content cloning, CI repair, branch rebasing, teammate review, and PR preparation.
* **What did not go well:** Existing frontend tests initially assumed read-only option text and needed compatibility updates after editable controls were introduced.
* **Process retrospective:** Keeping finalized records immutable and testing the duplicate path separately reduced the risk of edits leaking into existing variants.

## Next Cycle Goals

* Complete end-to-end review of generated draft variants.
* Address remaining CI or UI feedback on variant editing.
* Continue reviewing teammate import and exam-management branches.

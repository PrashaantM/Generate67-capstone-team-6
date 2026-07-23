# Description

Adds variant availability awareness and safer question handling to the exam workflow. Manage Exams now receives the generated variant count, keeps **Exam Complete** available, and explains when variants must be generated first with a direct shortcut back to the exam builder. Stale completion requests continue to surface backend validation errors.

Excluded questions are now persisted, moved into the available question pool for easy re-inclusion, omitted from draft finalization previews and totals, and excluded from generated variants and answer-key/preview queries. The builder also supports selecting all attached questions as mandatory and requires instructors to choose a question bank instead of selecting one automatically.

No new dependencies are introduced by this PR.

Closes # (issue number)

## Type of change

- [x] Bug fix (non-breaking change)
- [x] New feature (non-breaking change)
- [ ] Breaking change (fix or feature that causes existing functionality to change)
- [ ] This change requires a documentation update

# How Has This Been Tested?

- [x] Ran `python -m pytest backend/tests/test_exam_questions.py backend/tests/test_exams.py -q` - 120 tests passed
- [x] Ran `python -m pytest backend/tests/test_variants.py backend/tests/test_exams.py -q` - 81 tests passed
- [x] Ran the focused Manage Exams Vitest suite - 54 tests passed
- [x] Ran Python compilation checks
- [x] Ran `git diff --check`
- [ ] Complete frontend suite (existing builder tests still assume automatic bank selection, which this PR intentionally removes)

# Checklist:

- [x] I have performed a self-review of my own code
- [x] I have commented my code where needed
- [ ] I have made corresponding changes to the documentation
- [x] My changes generate no new warnings
- [x] I have added tests that prove my fix is effective or that my feature works
- [x] New and existing targeted tests pass locally with my changes
- [ ] Any dependent changes have been merged and published in downstream modules
- [ ] Any UI changes have been checked to work on desktop, tablet, and mobile

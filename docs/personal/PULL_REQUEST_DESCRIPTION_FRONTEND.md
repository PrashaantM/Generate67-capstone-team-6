# Description

Implements **Issue #4, Sub-task 4.4** — frontend UI for exam variant generation on finalized exams — and simplifies the workflow based on review and manual testing.

### Summary
- Adds variant management to the exam detail page via `ExamVariantPanel`
- Instructors can generate multiple shuffled variants, preview them, and view answer keys
- Each generation **adds** new variants (previous variants are preserved)
- UI uses a single sequential label scheme: **V1** = original exam, **V2+** = generated variants in order

### Motivation
Variant generation should be straightforward for instructors: choose how many variants to create, then review and export. Complex configuration (difficulty mix, topics, question pools) belongs in the exam builder, not this panel.

### Frontend changes
| File | Change |
|------|--------|
| `frontend/src/components/exams/ExamVariantPanel.jsx` | Simplified variant panel: generate modal (count only), variant table, preview/answer-key modals |
| `frontend/src/components/exams/ExamVariantPanel.module.css` | Panel, table, modal, and alert styles |
| `frontend/src/api/variants.js` | API helpers for list, generate, preview, and answer key |

### Backend dependency (included in this branch)
This branch includes the backend/API work required for the UI to function, including:
- Variant generation with optimal shuffle (questions + answers)
- Generation history preservation (variants are not deleted on regenerate)
- `GET /exams/{id}/variants` returns all variants across generations

Depends on backend branch: `fix/exam-variant-generation`

Closes #4 (Sub-task 4.4)

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [x] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update

# How Has This Been Tested?

### Manual testing
1. Start the app with Docker Compose (`docker-compose up -d --build`)
2. Log in as an instructor and open a **finalized** exam with questions
3. Navigate to the exam detail page → **Exam Variants** section
4. Verify **V1** shows as the original exam row
5. Click **Generate Variants**, enter a count (e.g. 2), and submit
6. Confirm new rows appear as **V2, V3, …** with generated timestamps
7. Generate again and confirm variants accumulate (not replaced)
8. Open **Preview** and **Answer Key** for a generated variant
9. Confirm draft exams show the finalize hint and hide the generate button

### Automated tests
- Existing `ExamVariantPanel` tests in `frontend/src/tests/ExamVariantPanel.test.jsx` (some assertions may need updating for the simplified UI)
- Backend integration tests for variant generation pass with the included API changes

- [x] Manual variant generation workflow on port 5173
- [x] Preview and answer key modals load correctly
- [ ] Updated frontend unit tests for simplified UI

# Checklist:

- [x] I have performed a self-review of my own code
- [ ] I have commented my code where needed
- [ ] I have made corresponding changes to the documentation
- [ ] My changes generate no new warnings
- [ ] I have added tests that prove my fix is effective or that my feature works
- [ ] New and existing unit tests pass locally with my changes
- [x] Any dependent changes have been merged and published in downstream modules
- [ ] Any UI changes have been checked to work on desktop, tablet, and mobile

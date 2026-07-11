# Description

Lean frontend for **simplified variant generation UI** — V1/V2/V3 labels, count-only generate, no history management.

**Branch:** `fix/exam-variant-generation-frontend-lean` → `dev`  
**Pairs with:** `fix/exam-variant-generation-lean` (backend)  
**Replaces:** `fix/exam-variant-generation_frontend` (23 files / 2.6k lines)

### Summary
- Simplified `ExamVariantPanel`: count-only generate modal, no strategy picker, no regenerate
- V1 row for original exam; generated variants labeled V2, V3, … sequentially
- Generate always enabled (each run appends a new version batch)
- Preview and answer key modals unchanged

### What was removed from the old branch
- All backend files (schema, services, history API, 600+ lines of backend tests)
- Generation history UI styles (~150 lines CSS)
- `fetchGenerationHistory`, `activateGeneration`, `deleteGeneration` API helpers
- Migration docs, `.gitignore` personal-docs entry
- Regenerate flow, strategy radio buttons, construction-config prefill

### Changes (5 files, ~93 insertions / 366 deletions)

| File | Change |
|------|--------|
| `frontend/src/components/exams/ExamVariantPanel.jsx` | Simplified panel with V1/V2/V3 display |
| `frontend/src/components/exams/ExamVariantPanel.module.css` | Minor button/table hover tweaks only |
| `frontend/src/api/variants.js` | Optional `generationId` filter on fetch |
| `frontend/src/tests/ExamVariantPanel.test.jsx` | Tests for simplified UI |
| `frontend/src/tests/variants.test.js` | Updated fetchVariants mock expectation |

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [x] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update

# How Has This Been Tested?

### Automated tests
- [x] `npm test -- --run src/tests/ExamVariantPanel.test.jsx src/tests/variants.test.js` — 16 passed

### Manual verification
1. Open a finalized exam → Variants panel shows V1 (original exam)
2. Generate 2 variants → table shows V2, V3 with preview/answer-key buttons
3. Generate again → new variants append (V4, V5, …)
4. No strategy or regenerate UI visible

### Depends on
- Backend PR `fix/exam-variant-generation-lean` for version persistence and count-only API

# Checklist:

- [x] I have performed a self-review of my own code
- [x] I have commented my code where needed
- [ ] I have made corresponding changes to the documentation
- [x] My changes generate no new warnings
- [x] I have added tests that prove my fix is effective or that my feature works
- [x] New and existing unit tests pass locally with my changes
- [ ] Any dependent changes have been merged and published in downstream modules
- [x] Any UI changes have been checked to work on desktop, tablet, and mobile

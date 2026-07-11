# Description

Implements **Issue #5, Sub-task 5.3** — REST API endpoints for parametric exam auto-generation.

**Branch:** `fix/parametric-exam-5.3` → `dev`  
**Depends on:** #5.1 + #5.2 (`fix/parametric-exam-5.1-5.2`) — open this PR after that merges, or rebase onto `dev` once merged so the diff shows only API changes.

### Summary
- Exposes the `exam_auto_generation` service (5.2) via three instructor-facing endpoints
- Adds request/response schemas and API-level validation, error handling, and audit logging
- Draft exams only; respects mandatory questions and optional `clear_existing_non_mandatory` flag

### Motivation
The auto-generation service exists but is not callable from the frontend. These endpoints let the Exam Builder (5.4) inspect pool availability, preview a selection, and attach questions in one action.

### Changes (3 files)

| File | Change |
|------|--------|
| `backend/app/routers/exam_questions.py` | Three new routes under `/exams/{exam_id}/` |
| `backend/app/schemas/exam_questions.py` | Request/response schemas for auto-generation |
| `backend/tests/test_exam_auto_generation_api.py` | API endpoint tests |

### New endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/exams/{exam_id}/pool-availability` | Linked banks, difficulty counts, validation warnings/errors |
| `POST` | `/exams/{exam_id}/preview-selection` | Dry-run selection without attaching questions |
| `POST` | `/exams/{exam_id}/auto-generate` | Select from pools and attach to draft exam (201) |

**Request body** (`ExamAutoGenerateRequest`, all optional):
- `randomization_seed` — reproducible selection
- `marks_by_difficulty` — override default easy=1, medium=2, hard=3
- `clear_existing_non_mandatory` — replace non-mandatory questions before generating

Closes #5 (Sub-task 5.3)

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [x] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update

# How Has This Been Tested?

### Automated tests
- [x] `pytest tests/test_exam_auto_generation_api.py` — 7 API tests
  - Pool availability response shape and validation
  - Preview selection (dry-run)
  - Auto-generate attaches questions
  - Seed reproducibility via API
  - Insufficient-questions → 400
  - Non-draft exam → 400
  - Ownership / auth → 404 / 403

### Manual verification
```bash
cd backend
pytest tests/test_exam_auto_generation_api.py -v
```

Example flow (with auth token and draft exam):
```bash
# Check pools can satisfy UR2.9 distribution
GET  /api/v1/exams/{id}/pool-availability

# Preview without committing
POST /api/v1/exams/{id}/preview-selection
     {"randomization_seed": 42}

# Attach selected questions
POST /api/v1/exams/{id}/auto-generate
     {"randomization_seed": 42, "clear_existing_non_mandatory": true}
```

### Not in this PR (follow-up)
- [ ] Exam Builder auto-generate UI (5.4)
- [ ] Exam templates (UR2.21)

# Checklist:

- [x] I have performed a self-review of my own code
- [x] I have commented my code where needed
- [ ] I have made corresponding changes to the documentation
- [x] My changes generate no new warnings
- [x] I have added tests that prove my fix is effective or that my feature works
- [x] New and existing unit tests pass locally with my changes
- [ ] Any dependent changes have been merged and published in downstream modules
- [ ] Any UI changes have been checked to work on desktop, tablet, and mobile

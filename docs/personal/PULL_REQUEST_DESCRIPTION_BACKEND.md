# Description

Implements **Issue #5, Sub-tasks 5.1 and 5.2** — parametric exam generation schema and automatic question selection service.

**Branch:** `fix/parametric-exam-5.1-5.2` → `dev`

> **Note:** API endpoints (5.3) are in a separate PR — see `PULL_REQUEST_DESCRIPTION_5.3.md` on branch `fix/parametric-exam-5.3`.

### Summary
- Adds database enhancements for question usage tracking and pool availability queries (5.1)
- Implements `exam_auto_generation` service to select questions from linked banks using `exam_construction_config` (5.2)
- Supports difficulty distribution, mandatory questions, marks by difficulty, seed-based reproducibility, and usage tracking

### Motivation
UR2.9 requires configurable exam parameters (questions per exam, difficulty distribution). FR4.1 requires optional substitution from question pools. Today those values are stored but not used — instructors must manually pick every question. This PR builds the backend foundation for auto-generation before API endpoints (5.3) and Exam Builder UI (5.4).

### Changes (6 files)

| File | Change |
|------|--------|
| `infrastructure/database/init/12_parametric_exam_enhancements.sql` | `usage_count`, `last_used_in_exam_id` on `question`; indexes; `available_questions_by_pool` view |
| `backend/app/services/exam_auto_generation.py` | Core selection algorithm, validation, attach questions, update marks/usage |
| `backend/app/services/parametric_exam_construction.py` | Thin wrapper delegating to `exam_auto_generation` |
| `backend/tests/conftest.py` | Register new schema file |
| `backend/tests/test_exam_auto_generation.py` | Unit tests for distribution helpers and sampling |
| `backend/tests/integration/test_exam_auto_generation_integration.py` | Integration tests (Postgres) |

### Service API (5.2)

- `validate_question_pool(db, exam_id)` — checks linked pools vs UR2.9 distribution
- `select_questions_by_criteria(db, exam_id, seed=...)` — dry-run selection
- `auto_generate_exam_questions(db, exam_id, seed=...)` — attach selected questions to exam
- `clear_non_mandatory_questions(db, exam_id)` — reset non-mandatory rows before re-generation

**Source of truth:** `exam_construction_config` (`questions_per_exam`, `difficulty_distribution`)  
**Question sources:** all linked `exam_question_pool` rows (deduplicated across banks)  
**Defaults:** marks easy=1, medium=2, hard=3

Closes #5 (Sub-tasks 5.1, 5.2)

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [x] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update

# How Has This Been Tested?

### Automated tests
- [x] `pytest tests/test_exam_auto_generation.py` — 6 unit tests (distribution, sampling, seed determinism)
- [x] `pytest tests/integration/test_exam_auto_generation_integration.py` — 8 integration tests (Postgres)
  - Pool validation against UR2.9 distribution
  - Distribution matching (easy / medium / hard)
  - Seed reproducibility
  - Question attach + `usage_count` / `last_used_in_exam_id` updates
  - Mandatory question accounting
  - Insufficient-questions error handling

### Manual verification
```bash
cd backend
pytest tests/test_exam_auto_generation.py -v
pytest tests/integration/test_exam_auto_generation_integration.py -v  # with DB running
```

### Not in this PR (follow-up)
- [ ] REST API endpoints — pool availability, preview, auto-generate (5.3) → `fix/parametric-exam-5.3`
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

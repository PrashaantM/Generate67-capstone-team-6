# Description

Lean backend for **simplified variant generation** — persist each generate run as a versioned batch (V2, V3, …) without the full Issue #4 history management UI/API.

**Branch:** `fix/exam-variant-generation-lean` → `dev`  
**Replaces:** `fix/exam-variant-generation` (2.7k lines / 18 files)

### Summary
- Each generate call creates a new `variant_generation_session` and links variants via `generation_id` (versions persist, never overwritten)
- List variants returns `version_number` per generation batch (V1 = original exam, V2+ = generated sets)
- Count-only generate payload supported (`strategy` defaults to optimal `both` shuffle)
- Anti-cheat shuffle: avoids consecutive questions sharing the same correct answer label

### What was removed from the old branch
- Generation history API (`/variant-generations`, activate, delete)
- Archive/restore/delete service layer (~300 lines)
- `test_generation_history.py`, `test_variant_history.py` (~634 lines)
- Migration docs, testing guides, `VARIANT_HISTORY_CHANGES.md`

### Changes (9 files, ~320 lines)

| File | Change |
|------|--------|
| `infrastructure/database/init/11_variant_generation_versioning.sql` | Session table + `generation_id` FK + scoped unique labels |
| `backend/app/services/variant_generation.py` | Create session per generate; append variants |
| `backend/app/services/variant_shuffle.py` | Optimal shuffle + anti-cheat correct-label spacing |
| `backend/app/routers/exams.py` | Version numbering on list; count-only generate |
| `backend/app/schemas/variants.py` | Optional strategy default; `version_number` on response |
| `backend/tests/conftest.py` | Register schema file |
| `backend/tests/test_variants.py` | Updated mocks for version map |
| `backend/tests/test_variant_shuffle.py` | Anti-cheat shuffle test |
| `backend/tests/integration/test_variant_generation.py` | Second generate appends (not 409) |

Closes simplified variant generation backend scope.

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [x] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update

# How Has This Been Tested?

### Automated tests
- [x] `pytest tests/test_variants.py` — 21 API tests
- [x] `pytest tests/test_variant_shuffle.py` — 11 shuffle tests
- [x] `pytest tests/integration/test_variant_generation.py` — append-on-regenerate integration test

```bash
cd backend
pytest tests/test_variants.py tests/test_variant_shuffle.py -v
pytest tests/integration/test_variant_generation.py -v  # with DB
```

### Manual verification
1. Finalize an exam with questions
2. `POST /exams/{id}/generate-variants` with `{"count": 2}`
3. Generate again — list should show 4 variants with `version_number` on each batch
4. Frontend (`fix/exam-variant-generation_frontend`) displays V2, V3 labels

# Checklist:

- [x] I have performed a self-review of my own code
- [x] I have commented my code where needed
- [ ] I have made corresponding changes to the documentation
- [x] My changes generate no new warnings
- [x] I have added tests that prove my fix is effective or that my feature works
- [x] New and existing unit tests pass locally with my changes
- [ ] Any dependent changes have been merged and published in downstream modules
- [ ] Any UI changes have been checked to work on desktop, tablet, and mobile
